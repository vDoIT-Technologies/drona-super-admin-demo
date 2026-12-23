import { Router } from '../express.js';
import { all, get, run, tx, nextId, parseJson } from '../lib/db.js';
import { HttpError, notFound, requireFields, positiveNumber } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { APPS, TRANSFER_TYPES, TRANSFER_STATUS, WAREHOUSE } from '../lib/constants.js';
import { addFinishedGoods, changeRawStock } from '../lib/stock.js';

const r = Router();

const batchEvent = (batchId, status, note, userId) =>
  run('INSERT INTO batch_events (batch_id, status, note, user_id) VALUES (?, ?, ?, ?)', batchId, status, note ?? null, userId ?? null);

function loadTransfer(id) {
  const t = get(
    `SELECT t.*, b.plant, b.item_code, b.shade, b.product_kind, b.resin_material_id, m.name AS resin_name, i.name AS item_name, u.name AS created_by_name
     FROM transfers t JOIN batches b ON b.id = t.batch_id LEFT JOIN raw_materials m ON m.id = b.resin_material_id
     LEFT JOIN price_items i ON i.code = b.item_code LEFT JOIN users u ON u.id = t.created_by WHERE t.id = ?`, id,
  );
  if (!t) notFound('Transfer');
  t.packs = parseJson(t.packs, []);
  t.typeLabel = TRANSFER_TYPES[t.type];
  t.from = t.type === 'A2B' ? 'Plant A' : 'Plant B';
  t.to = t.type === 'A2B' ? 'Plant B' : WAREHOUSE;
  return t;
}

r.get('/meta', (_req, res) => res.json({ types: TRANSFER_TYPES, statuses: TRANSFER_STATUS }));

r.get('/', (req, res) => {
  const where = []; const params = [];
  if (req.query.status) { where.push('t.status = ?'); params.push(req.query.status); }
  if (req.query.type) { where.push('t.type = ?'); params.push(req.query.type); }
  const ids = all(`SELECT t.id FROM transfers t ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY t.created_at DESC LIMIT 300`, ...params);
  res.json(ids.map((x) => loadTransfer(x.id)));
});

r.get('/:id', (req, res) => res.json(loadTransfer(req.params.id)));

// Packs of a batch not yet on a transfer (open or done).
function packsLeft(batchId) {
  const packed = Object.fromEntries(all('SELECT pack_size, count FROM batch_packs WHERE batch_id = ?', batchId).map((p) => [p.pack_size, p.count]));
  for (const t of all("SELECT packs FROM transfers WHERE batch_id = ?", batchId)) {
    for (const p of parseJson(t.packs, [])) packed[p.packSize] = (packed[p.packSize] || 0) - p.count;
  }
  return packed;
}
const qtyLeft = (batch) => (batch.actual_output ?? 0) - all('SELECT qty FROM transfers WHERE batch_id = ?', batch.id).reduce((a, t) => a + t.qty, 0);

// Create transfer: Plant A staff select batch and quantity (resin) / Plant B initiates dispatch to warehouse (paint).
r.post('/', (req, res) => {
  requireFields(req.body, ['batchId']);
  const batch = get('SELECT * FROM batches WHERE id = ?', req.body.batchId);
  if (!batch) notFound('Batch');
  if (!['Completed', 'Packing', 'Transferred'].includes(batch.status)) throw new HttpError(409, 'Only QA-approved, packed batches can be transferred');
  const type = batch.plant === 'A' ? 'A2B' : 'B2W';
  let qty; let packs = [];
  if (type === 'B2W') {
    const left = packsLeft(batch.id);
    packs = (req.body.packs || []).map((p) => ({ packSize: p.packSize, count: Math.round(Number(p.count)) })).filter((p) => p.count > 0);
    if (!packs.length) throw new HttpError(400, 'Enter the packs to send');
    for (const p of packs) if (!(left[p.packSize] >= p.count)) throw new HttpError(409, `Only ${left[p.packSize] || 0} × ${p.packSize} left to send`);
    qty = packs.reduce((a, p) => a + p.count, 0);
  } else {
    qty = positiveNumber(req.body.qty, 'Quantity');
    if (qty > qtyLeft(batch) + 1e-9) throw new HttpError(409, `Only ${qtyLeft(batch)} kg of this batch is left to send`);
  }
  const id = tx(() => {
    const tId = nextId(`transfer${type}`, type === 'A2B' ? 'TR-A2B' : 'TR-B2W');
    run(`INSERT INTO transfers (id, type, batch_id, qty, unit, packs, status, created_by) VALUES (?, ?, ?, ?, ?, ?, 'Requested', ?)`,
      tId, type, batch.id, qty, type === 'A2B' ? 'kg' : 'packs', JSON.stringify(packs), req.user.id);
    batchEvent(batch.id, null, `Transfer ${tId} created`, req.user.id);
    audit(req.user, 'Transfer created', 'transfer', tId, { batch: batch.id, qty, packs }, APPS.PRODUCTION);
    return tId;
  });
  res.status(201).json(loadTransfer(id));
});

// Issue / dispatch: record vehicle and gate pass / e-way bill.
r.post('/:id/dispatch', (req, res) => {
  const t = loadTransfer(req.params.id);
  if (t.status !== 'Requested') throw new HttpError(409, `Transfer is ${t.status}`);
  requireFields(req.body, ['vehicle', 'docNo']);
  tx(() => {
    run("UPDATE transfers SET status = 'In Transit', vehicle = ?, doc_no = ?, dispatched_at = datetime('now') WHERE id = ?", req.body.vehicle, req.body.docNo, t.id);
    for (const p of t.packs) run('UPDATE batch_packs SET transferred = transferred + ? WHERE batch_id = ? AND pack_size = ?', p.count, t.batch_id, p.packSize);
    const batch = get('SELECT * FROM batches WHERE id = ?', t.batch_id);
    const nothingLeft = t.type === 'B2W'
      ? Object.values(packsLeft(batch.id)).every((n) => n <= 0) && batch.status === 'Completed'
      : qtyLeft(batch) <= 1e-9;
    batchEvent(t.batch_id, nothingLeft ? 'Transferred' : null, `${t.id} dispatched in ${req.body.vehicle} · ${req.body.docNo}`, req.user.id);
    if (nothingLeft) run("UPDATE batches SET status = 'Transferred' WHERE id = ?", t.batch_id);
    audit(req.user, 'Transfer dispatched', 'transfer', t.id, req.body, APPS.PRODUCTION);
  });
  res.json(loadTransfer(t.id));
});

// Receive at destination: verify quantity and exceptions (shortages or damage), then post receipt.
r.post('/:id/receive', (req, res) => {
  const t = loadTransfer(req.params.id);
  if (t.status !== 'In Transit') throw new HttpError(409, `Transfer is ${t.status}`);
  tx(() => {
    let received;
    if (t.type === 'B2W') {
      const got = Object.fromEntries((req.body.packs || t.packs).map((p) => [p.packSize, Math.round(Number(p.count))]));
      received = 0;
      for (const p of t.packs) {
        const n = got[p.packSize] ?? p.count;
        if (n < 0 || n > p.count) throw new HttpError(400, `Received count for ${p.packSize} must be between 0 and ${p.count}`);
        if (n > 0) addFinishedGoods({ itemCode: t.item_code, shade: t.shade, packSize: p.packSize, batchId: t.batch_id, qty: n, userId: req.user.id, ref: t.id, note: 'Warehouse receives finished paint from Plant B' });
        received += n;
      }
      // Requirement fulfilled once its batch reaches the warehouse.
      run("UPDATE requirements SET status = 'Fulfilled' WHERE batch_id = ? AND status = 'Batch Created'", t.batch_id);
    } else {
      received = req.body.receivedQty === undefined ? t.qty : Number(req.body.receivedQty);
      if (!(received >= 0) || received > t.qty) throw new HttpError(400, `Received quantity must be between 0 and ${t.qty}`);
      if (received > 0) changeRawStock('B', t.resin_material_id, received, { kind: 'Resin received from Plant A', ref: t.id, userId: req.user.id });
      run("UPDATE requirements SET status = 'Fulfilled' WHERE batch_id = ? AND status = 'Batch Created'", t.batch_id);
    }
    const short = received < t.qty;
    if (short && !req.body.discrepancyNote) throw new HttpError(400, 'Record the shortage or damage in the discrepancy note');
    run("UPDATE transfers SET status = 'Completed', received_qty = ?, discrepancy_note = ?, received_at = datetime('now') WHERE id = ?",
      received, req.body.discrepancyNote ?? null, t.id);
    batchEvent(t.batch_id, null, `${t.id} received at ${t.to}: ${received} ${t.unit}${short ? ` (sent ${t.qty})` : ''}`, req.user.id);
    audit(req.user, 'Transfer received', 'transfer', t.id, { received, note: req.body.discrepancyNote }, t.type === 'B2W' ? APPS.INVENTORY : APPS.PRODUCTION);
  });
  res.json(loadTransfer(t.id));
});

export default r;
