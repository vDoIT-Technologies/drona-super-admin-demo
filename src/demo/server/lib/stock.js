import { all, get, run } from './db.js';
import { HttpError } from './http.js';
import { checkRawStock } from './requirements.js';

// "4 L / 5 Kg" → "4L", "500 ml" → "500ml" (to match the dealer pack sizes and packaging boxes).
export function shortPackSize(size) {
  const m = String(size).match(/^\s*([\d.]+)\s*(ml|l|kg|g)\b/i);
  if (!m) return String(size);
  const unit = m[2].toLowerCase() === 'l' ? 'L' : m[2].toLowerCase() === 'kg' ? 'Kg' : m[2].toLowerCase();
  return `${m[1]}${unit}`;
}

// Litres in one pack ("4 L / 5 Kg" → 4, "500 ml" → 0.5). Null when the pack is sold by weight only.
export function packLitres(size) {
  const m = String(size).match(/^\s*([\d.]+)\s*(ml|l)\b/i);
  if (!m) return null;
  const n = Number(m[1]);
  return m[2].toLowerCase() === 'ml' ? n / 1000 : n;
}

export function logMovement({ kind, ref, item, location, qty, unit, note, userId }) {
  run(
    'INSERT INTO stock_movements (kind, ref, item, location, qty, unit, note, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    kind, ref ?? null, item, location, qty, unit ?? null, note ?? null, userId ?? null,
  );
}

export const skuLabel = (itemCode, shade, packSize) => `${itemCode}${shade ? ` · ${shade}` : ''} · ${packSize}`;

export function availableFor(itemCode, shade, packSize) {
  const row = get(
    'SELECT COALESCE(SUM(qty - reserved), 0) AS available FROM fg_stock WHERE item_code = ? AND shade = ? AND pack_size = ?',
    itemCode, shade || '', packSize,
  );
  return row.available;
}

// Reserve stock for one order line, oldest batch first. Returns how many were reserved.
export function reserveLine(line, userId) {
  const want = line.qty - line.reserved_qty;
  if (want <= 0) return 0;
  const lots = all(
    `SELECT * FROM fg_stock WHERE item_code = ? AND shade = ? AND pack_size = ? AND qty - reserved > 0
     ORDER BY received_at, id`, line.item_code, line.shade || '', line.pack_size,
  );
  let left = want;
  for (const lot of lots) {
    if (left <= 0) break;
    const take = Math.min(left, lot.qty - lot.reserved);
    run('UPDATE fg_stock SET reserved = reserved + ? WHERE id = ?', take, lot.id);
    run('INSERT INTO order_reservations (order_line_id, stock_id, qty) VALUES (?, ?, ?)', line.id, lot.id, take);
    left -= take;
  }
  const reserved = want - left;
  if (reserved > 0) {
    run('UPDATE order_lines SET reserved_qty = reserved_qty + ? WHERE id = ?', reserved, line.id);
    logMovement({ kind: 'Reserved', ref: line.order_id, item: skuLabel(line.item_code, line.shade, line.pack_size), location: 'Finished Goods Warehouse', qty: reserved, unit: 'packs', userId });
  }
  return reserved;
}

export function releaseOrderReservations(orderId, userId) {
  const rows = all(
    `SELECT r.*, l.item_code, l.shade, l.pack_size FROM order_reservations r
     JOIN order_lines l ON l.id = r.order_line_id WHERE l.order_id = ?`, orderId,
  );
  for (const r of rows) {
    run('UPDATE fg_stock SET reserved = reserved - ? WHERE id = ?', r.qty, r.stock_id);
    logMovement({ kind: 'Reservation released', ref: orderId, item: skuLabel(r.item_code, r.shade, r.pack_size), location: 'Finished Goods Warehouse', qty: r.qty, unit: 'packs', userId });
  }
  run('DELETE FROM order_reservations WHERE order_line_id IN (SELECT id FROM order_lines WHERE order_id = ?)', orderId);
  run('UPDATE order_lines SET reserved_qty = 0 WHERE order_id = ?', orderId);
}

// Dispatch: reserved stock leaves the warehouse.
export function issueReservedStock(orderId, userId) {
  const rows = all(
    `SELECT r.*, l.item_code, l.shade, l.pack_size FROM order_reservations r
     JOIN order_lines l ON l.id = r.order_line_id WHERE l.order_id = ?`, orderId,
  );
  for (const r of rows) {
    run('UPDATE fg_stock SET qty = qty - ?, reserved = reserved - ? WHERE id = ?', r.qty, r.qty, r.stock_id);
    logMovement({ kind: 'Dispatched', ref: orderId, item: skuLabel(r.item_code, r.shade, r.pack_size), location: 'Finished Goods Warehouse', qty: -r.qty, unit: 'packs', userId });
  }
  // The reservation has been used up; empty lots that nothing else points to can go.
  run('DELETE FROM order_reservations WHERE order_line_id IN (SELECT id FROM order_lines WHERE order_id = ?)', orderId);
  run('DELETE FROM fg_stock WHERE qty <= 0 AND reserved <= 0 AND id NOT IN (SELECT stock_id FROM order_reservations)');
}

export function addFinishedGoods({ itemCode, shade, packSize, batchId, qty, userId, ref, note }) {
  run(
    'INSERT INTO fg_stock (item_code, shade, pack_size, batch_id, qty) VALUES (?, ?, ?, ?, ?)',
    itemCode, shade || '', packSize, batchId ?? null, qty,
  );
  logMovement({ kind: 'Receipt', ref: ref ?? batchId, item: skuLabel(itemCode, shade, packSize), location: 'Finished Goods Warehouse', qty, unit: 'packs', note, userId });
}

export function rawQty(plant, materialId) {
  return get('SELECT qty FROM raw_stock WHERE plant = ? AND material_id = ?', plant, materialId)?.qty ?? 0;
}

export function changeRawStock(plant, materialId, delta, { kind, ref, note, userId }) {
  const current = rawQty(plant, materialId);
  if (current + delta < -1e-9) {
    const m = get('SELECT name, unit FROM raw_materials WHERE id = ?', materialId);
    throw new HttpError(409, `Not enough ${m?.name ?? 'material'} at Plant ${plant} (${current} ${m?.unit ?? 'kg'} available)`);
  }
  run(
    `INSERT INTO raw_stock (plant, material_id, qty) VALUES (?, ?, ?)
     ON CONFLICT(plant, material_id) DO UPDATE SET qty = qty + excluded.qty`, plant, materialId, delta,
  );
  const m = get('SELECT name, unit FROM raw_materials WHERE id = ?', materialId);
  logMovement({ kind, ref, item: m?.name ?? String(materialId), location: `Plant ${plant}`, qty: delta, unit: m?.unit, note, userId });
  if (delta < 0) checkRawStock(plant, materialId);
}
