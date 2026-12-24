import { Router } from '../express.js';
import { all, get, run, tx, nextId } from '../lib/db.js';
import { HttpError, notFound, requireFields, oneOf, toCsv } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { APPS, PACKAGING_BOX_SIZES, PLANTS, WAREHOUSE } from '../lib/constants.js';
import { checkBoxStock, checkRawStock } from '../lib/requirements.js';
import { addFinishedGoods, changeRawStock, logMovement, skuLabel } from '../lib/stock.js';

const r = Router();

// Finished goods by SKU (item code + shade + pack size), with batches.
function stockRows({ q, belowThreshold }) {
  const params = [];
  let where = '';
  if (q) { where = 'WHERE s.item_code LIKE ? OR s.shade LIKE ? OR i.name LIKE ? OR pr.brand LIKE ?'; params.push(...Array(4).fill(`%${q}%`)); }
  const rows = all(
    `SELECT s.item_code, s.shade, s.pack_size, i.name AS item_name, pr.brand, pr.title AS range_title,
       SUM(s.qty) AS qty, SUM(s.reserved) AS reserved, SUM(s.qty - s.reserved) AS available,
       t.reorder_level
     FROM fg_stock s JOIN price_items i ON i.code = s.item_code JOIN product_ranges pr ON pr.id = i.range_id
     LEFT JOIN fg_thresholds t ON t.item_code = s.item_code AND t.shade = s.shade AND t.pack_size = s.pack_size
     ${where}
     GROUP BY s.item_code, s.shade, s.pack_size ORDER BY s.item_code, s.shade, s.pack_size`, ...params,
  );
  // Thresholds set for SKUs with no stock at all should still show (they are at 0).
  const empty = all(
    `SELECT t.item_code, t.shade, t.pack_size, i.name AS item_name, pr.brand, pr.title AS range_title,
       0 AS qty, 0 AS reserved, 0 AS available, t.reorder_level
     FROM fg_thresholds t JOIN price_items i ON i.code = t.item_code JOIN product_ranges pr ON pr.id = i.range_id
     WHERE NOT EXISTS (SELECT 1 FROM fg_stock s WHERE s.item_code = t.item_code AND s.shade = t.shade AND s.pack_size = t.pack_size)`,
  );
  let out = [...rows, ...empty].map((x) => ({
    ...x,
    belowThreshold: x.reorder_level != null && x.available <= x.reorder_level,
    lots: all('SELECT id, batch_id, qty, reserved, received_at FROM fg_stock WHERE item_code = ? AND shade = ? AND pack_size = ? ORDER BY received_at', x.item_code, x.shade, x.pack_size),
    openRequirement: get("SELECT id, status FROM requirements WHERE item_code = ? AND shade = ? AND pack_size = ? AND status <> 'Fulfilled' ORDER BY created_at DESC", x.item_code, x.shade, x.pack_size) ?? null,
  }));
  if (belowThreshold) out = out.filter((x) => x.belowThreshold);
  return out;
}

r.get('/stock', (req, res) => {
  const rows = stockRows({ q: req.query.q, belowThreshold: req.query.belowThreshold === '1' });
  if (req.query.format === 'csv') {
    res.type('text/csv').attachment('finished-goods-stock.csv').send(toCsv(rows, [
      { label: 'Item code', key: 'item_code' }, { label: 'Brand', key: 'brand' }, { label: 'Range', key: 'range_title' },
      { label: 'Shade', key: 'shade' }, { label: 'Pack size', key: 'pack_size' }, { label: 'In stock', key: 'qty' },
      { label: 'Reserved', key: 'reserved' }, { label: 'Available', key: 'available' }, { label: 'Reorder level', key: 'reorder_level' },
    ]));
    return;
  }
  res.json({ location: WAREHOUSE, rows });
});

// Reorder levels are configurable (ERP deck, Inventory).
r.put('/thresholds', (req, res) => {
  requireFields(req.body, ['itemCode', 'packSize', 'reorderLevel']);
  const level = Math.round(Number(req.body.reorderLevel));
  if (!(level >= 0)) throw new HttpError(400, 'Reorder level must be 0 or more');
  if (!get('SELECT 1 FROM pack_prices WHERE item_code = ? AND size = ?', req.body.itemCode, req.body.packSize)) {
    throw new HttpError(400, 'This item is not sold in that pack size');
  }
  tx(() => {
    run(
      `INSERT INTO fg_thresholds (item_code, shade, pack_size, reorder_level) VALUES (?, ?, ?, ?)
       ON CONFLICT(item_code, shade, pack_size) DO UPDATE SET reorder_level = excluded.reorder_level`,
      req.body.itemCode, req.body.shade || '', req.body.packSize, level,
    );
    audit(req.user, 'Reorder level set', 'fg_threshold', skuLabel(req.body.itemCode, req.body.shade, req.body.packSize), { reorderLevel: level }, APPS.INVENTORY);
  });
  res.json({ ok: true });
});

// Stock adjustment (opening stock, count correction, damage) — always with a reason.
r.post('/adjust', (req, res) => {
  requireFields(req.body, ['itemCode', 'packSize', 'delta', 'reason']);
  const delta = Math.round(Number(req.body.delta));
  if (!delta) throw new HttpError(400, 'Enter a quantity to add (+) or remove (−)');
  if (!get('SELECT 1 FROM pack_prices WHERE item_code = ? AND size = ?', req.body.itemCode, req.body.packSize)) {
    throw new HttpError(400, 'This item is not sold in that pack size');
  }
  const shade = req.body.shade || '';
  tx(() => {
    if (delta > 0) {
      addFinishedGoods({ itemCode: req.body.itemCode, shade, packSize: req.body.packSize, batchId: req.body.batchId || null, qty: delta, userId: req.user.id, ref: 'Adjustment', note: req.body.reason });
    } else {
      let left = -delta;
      const lots = all('SELECT * FROM fg_stock WHERE item_code = ? AND shade = ? AND pack_size = ? AND qty - reserved > 0 ORDER BY received_at DESC', req.body.itemCode, shade, req.body.packSize);
      const free = lots.reduce((a, l) => a + l.qty - l.reserved, 0);
      if (free < left) throw new HttpError(409, `Only ${free} unreserved packs can be removed`);
      for (const lot of lots) {
        if (left <= 0) break;
        const take = Math.min(left, lot.qty - lot.reserved);
        run('UPDATE fg_stock SET qty = qty - ? WHERE id = ?', take, lot.id);
        left -= take;
      }
      run('DELETE FROM fg_stock WHERE qty <= 0 AND reserved <= 0 AND id NOT IN (SELECT stock_id FROM order_reservations)');
      logMovement({ kind: 'Adjustment', ref: 'Adjustment', item: skuLabel(req.body.itemCode, shade, req.body.packSize), location: WAREHOUSE, qty: delta, unit: 'packs', note: req.body.reason, userId: req.user.id });
    }
    audit(req.user, 'Finished goods adjusted', 'fg_stock', skuLabel(req.body.itemCode, shade, req.body.packSize), { delta, reason: req.body.reason }, APPS.INVENTORY);
  });
  res.json({ ok: true });
});

// Place replenishment order: request finished goods from Plant B.
r.post('/replenish', (req, res) => {
  requireFields(req.body, ['itemCode', 'packSize', 'qty']);
  const qty = Math.round(Number(req.body.qty));
  if (!(qty > 0)) throw new HttpError(400, 'Quantity must be at least 1');
  const id = tx(() => {
    const reqId = nextId('requirement', 'REQ');
    run(
      `INSERT INTO requirements (id, plant, product_kind, item_code, shade, pack_size, qty, unit, due_date, source, status)
       VALUES (?, 'B', 'paint', ?, ?, ?, ?, 'packs', ?, ?, 'New')`,
      reqId, req.body.itemCode, req.body.shade || '', req.body.packSize, qty, req.body.dueDate ?? null,
      req.body.source || 'Inventory App · low stock alert',
    );
    audit(req.user, 'Replenishment requested', 'requirement', reqId, req.body, APPS.INVENTORY);
    return reqId;
  });
  res.status(201).json(get('SELECT * FROM requirements WHERE id = ?', id));
});

r.get('/movements', (req, res) => {
  const where = req.query.location ? 'WHERE m.location = ?' : '';
  const params = req.query.location ? [req.query.location] : [];
  res.json(all(
    `SELECT m.*, u.name AS user_name FROM stock_movements m LEFT JOIN users u ON u.id = m.user_id ${where} ORDER BY m.id DESC LIMIT 300`, ...params,
  ));
});

// Packaging boxes for 200ml, 500ml, 1L, 2L, 4L and 20L containers.
r.get('/boxes', (_req, res) => {
  res.json(PACKAGING_BOX_SIZES.map((size) => {
    const row = get('SELECT * FROM packaging_boxes WHERE size = ?', size) || { size, qty: 0, reorder_level: null };
    return { ...row, low: row.reorder_level != null && row.qty <= row.reorder_level };
  }));
});

r.put('/boxes/:size', (req, res) => {
  const size = oneOf(req.params.size, PACKAGING_BOX_SIZES, 'Box size');
  const level = req.body.reorderLevel === '' || req.body.reorderLevel == null ? null : Math.round(Number(req.body.reorderLevel));
  tx(() => {
    run(
      `INSERT INTO packaging_boxes (size, qty, reorder_level) VALUES (?, 0, ?)
       ON CONFLICT(size) DO UPDATE SET reorder_level = excluded.reorder_level`, size, level,
    );
    checkBoxStock(size);
    audit(req.user, 'Box reorder level set', 'packaging_box', size, { reorderLevel: level }, APPS.INVENTORY);
  });
  res.json(get('SELECT * FROM packaging_boxes WHERE size = ?', size));
});

r.post('/boxes/:size/adjust', (req, res) => {
  const size = oneOf(req.params.size, PACKAGING_BOX_SIZES, 'Box size');
  requireFields(req.body, ['delta', 'reason']);
  const delta = Math.round(Number(req.body.delta));
  if (!delta) throw new HttpError(400, 'Enter a quantity');
  const current = get('SELECT qty FROM packaging_boxes WHERE size = ?', size)?.qty ?? 0;
  if (current + delta < 0) throw new HttpError(409, `Only ${current} boxes in stock`);
  tx(() => {
    run(`INSERT INTO packaging_boxes (size, qty) VALUES (?, ?) ON CONFLICT(size) DO UPDATE SET qty = qty + excluded.qty`, size, delta);
    logMovement({ kind: delta > 0 ? 'Boxes received' : 'Boxes used', item: `Packaging box ${size}`, location: WAREHOUSE, qty: delta, unit: 'boxes', note: req.body.reason, userId: req.user.id });
    if (delta < 0) checkBoxStock(size);
    audit(req.user, 'Packaging boxes adjusted', 'packaging_box', size, { delta, reason: req.body.reason }, APPS.INVENTORY);
  });
  res.json(get('SELECT * FROM packaging_boxes WHERE size = ?', size));
});

// Raw material stock at each plant.
r.get('/raw', (req, res) => {
  const plant = req.query.plant;
  if (plant) oneOf(plant, Object.keys(PLANTS), 'Plant');
  const q = `%${req.query.q || ''}%`;
  const rows = all(
    `SELECT m.id AS material_id, m.name, m.category, m.unit, s.plant, s.qty, s.reorder_level
     FROM raw_stock s JOIN raw_materials m ON m.id = s.material_id
     WHERE (? IS NULL OR s.plant = ?) AND m.name LIKE ? ORDER BY s.plant, m.category, m.name`,
    plant ?? null, plant ?? null, q,
  ).map((x) => ({ ...x, low: x.reorder_level != null && x.qty <= x.reorder_level }));
  res.json(rows);
});

r.put('/raw/threshold', (req, res) => {
  requireFields(req.body, ['plant', 'materialId']);
  oneOf(req.body.plant, Object.keys(PLANTS), 'Plant');
  const level = req.body.reorderLevel === '' || req.body.reorderLevel == null ? null : Number(req.body.reorderLevel);
  tx(() => {
    run(
      `INSERT INTO raw_stock (plant, material_id, qty, reorder_level) VALUES (?, ?, 0, ?)
       ON CONFLICT(plant, material_id) DO UPDATE SET reorder_level = excluded.reorder_level`,
      req.body.plant, Number(req.body.materialId), level,
    );
    checkRawStock(req.body.plant, Number(req.body.materialId));
    audit(req.user, 'Raw material reorder level set', 'raw_stock', `${req.body.plant}/${req.body.materialId}`, { reorderLevel: level });
  });
  res.json({ ok: true });
});

r.post('/raw/adjust', (req, res) => {
  requireFields(req.body, ['plant', 'materialId', 'delta', 'reason']);
  oneOf(req.body.plant, Object.keys(PLANTS), 'Plant');
  const delta = Number(req.body.delta);
  if (!delta) throw new HttpError(400, 'Enter a quantity');
  if (!get('SELECT 1 FROM raw_materials WHERE id = ?', Number(req.body.materialId))) notFound('Material');
  tx(() => {
    changeRawStock(req.body.plant, Number(req.body.materialId), delta, { kind: 'Adjustment', ref: 'Adjustment', note: req.body.reason, userId: req.user.id });
    audit(req.user, 'Raw material adjusted', 'raw_stock', `${req.body.plant}/${req.body.materialId}`, { delta, reason: req.body.reason });
  });
  res.json({ ok: true });
});

export default r;
