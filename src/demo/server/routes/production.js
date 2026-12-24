import { Router } from '../express.js';
import { all, get, run, tx, nextId, parseJson } from '../lib/db.js';
import { HttpError, notFound, requireFields, oneOf, positiveNumber } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import {
  APPS, PLANTS, BATCH_STATUS, BATCH_CARD_SECTIONS, BATCH_TIMINGS, QC_PARAMETERS_PAINT, QC_PARAMETERS_RESIN,
  QC_DECISIONS, REQUIREMENT_STATUS, REQUIREMENT_SOURCES,
} from '../lib/constants.js';
import { addRequestRequirements } from '../lib/requirements.js';
import { rawQty, changeRawStock, packLitres } from '../lib/stock.js';

const r = Router();
const PRODUCTION_ROLES = ['PLANT_MANAGER', 'PRODUCTION_MANAGER', 'OPERATOR', 'QUALITY_CONTROL'];

const batchEvent = (batchId, status, note, userId) =>
  run('INSERT INTO batch_events (batch_id, status, note, user_id) VALUES (?, ?, ?, ?)', batchId, status, note ?? null, userId ?? null);

function setBatchStatus(batch, status, note, userId) {
  run('UPDATE batches SET status = ? WHERE id = ?', status, batch.id);
  batchEvent(batch.id, status, note, userId);
}

function requireBatchStatus(batch, allowed, action) {
  if (!allowed.includes(batch.status)) throw new HttpError(409, `Cannot ${action}: batch is ${batch.status}`);
}

r.get('/meta', (_req, res) => {
  const operators = all(`SELECT id, name, emp_id, role, plants FROM users WHERE active = 1 AND role IN (${PRODUCTION_ROLES.map(() => '?').join(',')}) ORDER BY name`, ...PRODUCTION_ROLES)
    .map((u) => ({ ...u, plants: parseJson(u.plants, []) }));
  res.json({
    plants: Object.values(PLANTS), statuses: BATCH_STATUS, sections: BATCH_CARD_SECTIONS, timings: BATCH_TIMINGS,
    qcParameters: { paint: QC_PARAMETERS_PAINT, resin: QC_PARAMETERS_RESIN }, qcDecisions: QC_DECISIONS,
    requirementStatuses: REQUIREMENT_STATUS, requirementSources: REQUIREMENT_SOURCES, staff: operators,
  });
});

// ---------- Production requirements ----------
const REQ_SELECT = `SELECT q.*, i.name AS item_name, pr.brand, m.name AS resin_name
  FROM requirements q LEFT JOIN price_items i ON i.code = q.item_code LEFT JOIN product_ranges pr ON pr.id = i.range_id
  LEFT JOIN raw_materials m ON m.id = q.resin_material_id`;

r.get('/requirements', (req, res) => {
  const where = []; const params = [];
  if (req.query.status) { where.push('q.status = ?'); params.push(req.query.status); }
  if (req.query.plant) { where.push('q.plant = ?'); params.push(req.query.plant); }
  res.json(all(`${REQ_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY q.created_at DESC`, ...params));
});

r.post('/requirements', (req, res) => {
  requireFields(req.body, ['plant', 'qty', 'source']);
  const plant = oneOf(req.body.plant, Object.keys(PLANTS), 'Plant');
  oneOf(req.body.source, REQUIREMENT_SOURCES, 'Source');
  const qty = positiveNumber(req.body.qty, 'Quantity');
  const kind = plant === 'A' ? 'resin' : 'paint';
  if (kind === 'paint' && !get('SELECT 1 FROM price_items WHERE code = ?', req.body.itemCode)) throw new HttpError(400, 'Choose a product');
  if (kind === 'resin' && !get("SELECT 1 FROM raw_materials WHERE id = ? AND category = 'binder'", Number(req.body.resinMaterialId))) throw new HttpError(400, 'Choose a resin');
  const id = tx(() => {
    const reqId = nextId('requirement', 'REQ');
    run(
      `INSERT INTO requirements (id, plant, product_kind, item_code, shade, pack_size, resin_material_id, qty, unit, due_date, source, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'New')`,
      reqId, plant, kind, kind === 'paint' ? req.body.itemCode : null, req.body.shade || '', req.body.packSize || null,
      kind === 'resin' ? Number(req.body.resinMaterialId) : null, qty, req.body.unit || PLANTS[plant].unit, req.body.dueDate ?? null, req.body.source,
    );
    audit(req.user, 'Production requirement raised', 'requirement', reqId, req.body);
    return reqId;
  });
  res.status(201).json(get(`${REQ_SELECT} WHERE q.id = ?`, id));
});

r.post('/requirements/:id/review', (req, res) => {
  const q = get('SELECT * FROM requirements WHERE id = ?', req.params.id);
  if (!q) notFound('Requirement');
  if (q.status !== 'New') throw new HttpError(409, 'Only a New requirement can be reviewed');
  tx(() => {
    run("UPDATE requirements SET status = 'Under Review' WHERE id = ?", q.id);
    audit(req.user, 'Requirement reviewed', 'requirement', q.id, null, APPS.PRODUCTION);
  });
  res.json(get(`${REQ_SELECT} WHERE q.id = ?`, q.id));
});

// ---------- Batch cards ----------
function materialLines(batchId, plant) {
  return all(
    `SELECT bm.*, m.name, m.unit, m.category FROM batch_materials bm JOIN raw_materials m ON m.id = bm.material_id
     WHERE bm.batch_id = ? ORDER BY bm.stage DESC, bm.id`, batchId,
  ).map((l) => ({ ...l, in_stock: rawQty(plant, l.material_id) }));
}

// Shortage = what is still to be issued minus what is at the plant, summed per material.
function shortages(batch) {
  const need = {};
  for (const l of materialLines(batch.id, batch.plant)) {
    const still = Math.max(l.planned_qty - (l.actual_qty ?? 0), 0);
    need[l.material_id] = need[l.material_id] || { material_id: l.material_id, name: l.name, unit: l.unit, needed: 0, in_stock: l.in_stock };
    need[l.material_id].needed += still;
  }
  return Object.values(need).filter((n) => n.needed > n.in_stock + 1e-9).map((n) => ({ ...n, short: Math.round((n.needed - n.in_stock) * 1000) / 1000 }));
}

function loadBatch(id) {
  const b = get(
    `SELECT b.*, i.name AS item_name, pr.brand, pr.title AS range_title, m.name AS resin_name, u.name AS operator_name, c.name AS created_by_name
     FROM batches b LEFT JOIN price_items i ON i.code = b.item_code LEFT JOIN product_ranges pr ON pr.id = i.range_id
     LEFT JOIN raw_materials m ON m.id = b.resin_material_id LEFT JOIN users u ON u.id = b.operator_id LEFT JOIN users c ON c.id = b.created_by
     WHERE b.id = ?`, id,
  );
  if (!b) notFound('Batch');
  b.timings = parseJson(b.timings, {});
  b.materials = materialLines(b.id, b.plant);
  b.shortages = shortages(b);
  b.qcRounds = all(
    `SELECT q.*, u.name AS tested_by_name FROM qc_rounds q LEFT JOIN users u ON u.id = q.tested_by WHERE q.batch_id = ? ORDER BY q.round`, b.id,
  ).map((q) => ({ ...q, results: parseJson(q.results, {}) }));
  b.packs = all('SELECT * FROM batch_packs WHERE batch_id = ? ORDER BY pack_size', b.id);
  b.events = all('SELECT e.*, u.name AS user_name FROM batch_events e LEFT JOIN users u ON u.id = e.user_id WHERE e.batch_id = ? ORDER BY e.id', b.id);
  b.transfers = all('SELECT * FROM transfers WHERE batch_id = ? ORDER BY created_at', b.id).map((t) => ({ ...t, packs: parseJson(t.packs, []) }));
  b.materialRequests = all('SELECT * FROM material_requests WHERE batch_id = ? ORDER BY created_at', b.id);
  b.qcParameters = b.product_kind === 'resin' ? QC_PARAMETERS_RESIN : QC_PARAMETERS_PAINT;
  b.packOptions = b.product_kind === 'paint' ? all('SELECT size FROM pack_prices WHERE item_code = ? ORDER BY price DESC', b.item_code).map((p) => p.size) : [];
  return b;
}

r.get('/batches', (req, res) => {
  const where = []; const params = [];
  if (req.query.status) { where.push('b.status = ?'); params.push(req.query.status); }
  if (req.query.plant) { where.push('b.plant = ?'); params.push(req.query.plant); }
  if (req.query.q) { where.push('(b.id LIKE ? OR b.shade LIKE ? OR i.name LIKE ? OR m.name LIKE ?)'); params.push(...Array(4).fill(`%${req.query.q}%`)); }
  const rows = all(
    `SELECT b.id, b.plant, b.product_kind, b.item_code, b.shade, b.target_qty, b.unit, b.status, b.start_date, b.expected_date,
       b.actual_output, b.created_at, pr.brand, i.name AS item_name, m.name AS resin_name, u.name AS operator_name
     FROM batches b LEFT JOIN price_items i ON i.code = b.item_code LEFT JOIN product_ranges pr ON pr.id = i.range_id
     LEFT JOIN raw_materials m ON m.id = b.resin_material_id LEFT JOIN users u ON u.id = b.operator_id
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY b.created_at DESC LIMIT 300`, ...params,
  );
  const counts = Object.fromEntries(all('SELECT status, COUNT(*) AS n FROM batches GROUP BY status').map((x) => [x.status, x.n]));
  res.json({ rows, counts });
});

r.get('/batches/:id', (req, res) => res.json(loadBatch(req.params.id)));

function refreshAvailability(batch, userId) {
  const short = shortages(batch);
  const status = short.length ? 'Waiting for Materials' : 'Ready for Production';
  if (batch.status !== status) setBatchStatus(batch, status, short.length ? `Short: ${short.map((s) => `${s.name} ${s.short} ${s.unit}`).join(', ')}` : 'All materials available', userId);
  return short;
}

// Create batch card: product, quantity, operator, formula (charging and let-down).
r.post('/batches', (req, res) => {
  requireFields(req.body, ['plant', 'targetQty', 'operatorId', 'materials']);
  const plant = oneOf(req.body.plant, Object.keys(PLANTS), 'Plant');
  const kind = plant === 'A' ? 'resin' : 'paint';
  const targetQty = positiveNumber(req.body.targetQty, 'Batch quantity');
  if (kind === 'paint' && !get('SELECT 1 FROM price_items WHERE code = ?', req.body.itemCode)) throw new HttpError(400, 'Choose the product (item code)');
  if (kind === 'resin' && !get("SELECT 1 FROM raw_materials WHERE id = ? AND category = 'binder'", Number(req.body.resinMaterialId))) throw new HttpError(400, 'Choose the resin');
  const operator = get('SELECT * FROM users WHERE id = ? AND active = 1', Number(req.body.operatorId));
  if (!operator || operator.role !== 'OPERATOR') throw new HttpError(400, 'Assign a Production Operator');
  if (!parseJson(operator.plants, []).includes(plant)) throw new HttpError(400, `${operator.name} is not assigned to ${PLANTS[plant].short}`);
  if (req.body.startDate && req.body.expectedDate && req.body.expectedDate < req.body.startDate) throw new HttpError(400, 'Expected completion cannot be before the start date');
  if (!Array.isArray(req.body.materials) || !req.body.materials.length) throw new HttpError(400, 'Add the formula materials (charging and let-down)');
  let requirement = null;
  if (req.body.requirementId) {
    requirement = get('SELECT * FROM requirements WHERE id = ?', req.body.requirementId);
    if (!requirement) notFound('Requirement');
    if (requirement.plant !== plant) throw new HttpError(400, 'The requirement is for the other plant');
  }

  const id = tx(() => {
    const batchId = nextId(`batch${plant}`, `${plant}-BATCH`);
    run(
      `INSERT INTO batches (id, plant, product_kind, item_code, shade, resin_material_id, target_qty, unit, operator_id, requirement_id,
         status, start_date, expected_date, production_date, remarks, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Planned', ?, ?, ?, ?, ?)`,
      batchId, plant, kind, kind === 'paint' ? req.body.itemCode : null, req.body.shade || '', kind === 'resin' ? Number(req.body.resinMaterialId) : null,
      targetQty, PLANTS[plant].unit, operator.id, requirement?.id ?? null, req.body.startDate ?? null, req.body.expectedDate ?? null,
      req.body.productionDate ?? null, req.body.remarks ?? null, req.user.id,
    );
    for (const l of req.body.materials) {
      const stage = oneOf(l.stage, ['Charging', 'Let-down'], 'Stage');
      oneOf(l.section, stage === 'Charging' ? BATCH_CARD_SECTIONS.charging : BATCH_CARD_SECTIONS.letDown, `${stage} section`);
      if (!get('SELECT 1 FROM raw_materials WHERE id = ?', Number(l.materialId))) throw new HttpError(400, 'Unknown material in formula');
      run('INSERT INTO batch_materials (batch_id, stage, section, material_id, planned_qty) VALUES (?, ?, ?, ?, ?)',
        batchId, stage, l.section, Number(l.materialId), positiveNumber(l.plannedQty, 'Material quantity'));
    }
    batchEvent(batchId, 'Planned', `Batch card created · ${targetQty} ${PLANTS[plant].unit} assigned to ${operator.name}`, req.user.id);
    if (requirement) run("UPDATE requirements SET status = 'Batch Created', batch_id = ? WHERE id = ?", batchId, requirement.id);
    refreshAvailability(get('SELECT * FROM batches WHERE id = ?', batchId), req.user.id);
    audit(req.user, 'Batch card created', 'batch', batchId, { plant, targetQty }, APPS.PRODUCTION);
    return batchId;
  });
  res.status(201).json(loadBatch(id));
});

r.post('/batches/:id/check-materials', (req, res) => {
  const b = loadBatch(req.params.id);
  requireBatchStatus(b, ['Planned', 'Waiting for Materials', 'Ready for Production'], 'check materials');
  tx(() => refreshAvailability(b, req.user.id));
  res.json(loadBatch(b.id));
});

// Materials short? Notify Purchase App.
r.post('/batches/:id/request-materials', (req, res) => {
  const b = loadBatch(req.params.id);
  if (!b.shortages.length) throw new HttpError(409, 'No materials are short for this batch');
  const open = all("SELECT id FROM material_requests WHERE batch_id = ? AND status <> 'Received'", b.id);
  if (open.length) throw new HttpError(409, `Material request ${open[0].id} is already open for this batch`);
  const id = tx(() => {
    const mrId = nextId('mr', 'MR');
    run("INSERT INTO material_requests (id, plant, batch_id, status, created_by, history) VALUES (?, ?, ?, 'Sent to Purchase', ?, ?)",
      mrId, b.plant, b.id, req.user.id, JSON.stringify([{ at: new Date().toISOString(), status: 'Sent to Purchase', by: req.user.name }]));
    for (const s of b.shortages) run('INSERT INTO material_request_lines (request_id, material_id, qty) VALUES (?, ?, ?)', mrId, s.material_id, s.short);
    addRequestRequirements({ id: mrId, plant: b.plant, batch_id: b.id }, `${b.item_name || b.resin_name || 'Batch'} · Plant ${b.plant} · ${b.target_qty} ${b.unit}`, b.start_date);
    batchEvent(b.id, null, `${mrId} sent to ${APPS.PURCHASE}: ${b.shortages.map((s) => `${s.name} ${s.short} ${s.unit}`).join(', ')}`, req.user.id);
    audit(req.user, 'Material request sent to Purchase', 'material_request', mrId, b.shortages, APPS.PRODUCTION);
    return mrId;
  });
  res.status(201).json({ id, batch: loadBatch(b.id) });
});

r.post('/batches/:id/start', (req, res) => {
  const b = loadBatch(req.params.id);
  requireBatchStatus(b, ['Ready for Production'], 'start production');
  if (b.shortages.length) throw new HttpError(409, 'Materials are short. Production cannot start until they are available.');
  tx(() => {
    run("UPDATE batches SET start_date = COALESCE(start_date, date('now')) WHERE id = ?", b.id);
    setBatchStatus(b, 'In Production', 'Production started', req.user.id);
    audit(req.user, 'Production started', 'batch', b.id, null, APPS.PRODUCTION);
  });
  res.json(loadBatch(b.id));
});

// Operator logs actual materials used; plant raw stock is reduced by the difference.
r.post('/batches/:id/consumption', (req, res) => {
  const b = loadBatch(req.params.id);
  requireBatchStatus(b, ['In Production', 'Rework'], 'record consumption');
  if (!Array.isArray(req.body.lines)) throw new HttpError(400, 'lines required');
  tx(() => {
    for (const l of req.body.lines) {
      const line = b.materials.find((m) => m.id === Number(l.batchMaterialId));
      if (!line) throw new HttpError(400, 'Unknown batch material line');
      const actual = Number(l.actualQty);
      if (!(actual >= 0)) throw new HttpError(400, 'Enter valid quantities');
      const delta = actual - (line.actual_qty ?? 0);
      if (delta) changeRawStock(b.plant, line.material_id, -delta, { kind: 'Issued to batch', ref: b.id, userId: req.user.id });
      run('UPDATE batch_materials SET actual_qty = ? WHERE id = ?', actual, line.id);
    }
    batchEvent(b.id, null, 'Actual material consumption recorded', req.user.id);
    audit(req.user, 'Consumption recorded', 'batch', b.id, req.body.lines, APPS.PRODUCTION);
  });
  res.json(loadBatch(b.id));
});

// Complete manufacturing → quality testing.
r.post('/batches/:id/complete', (req, res) => {
  const b = loadBatch(req.params.id);
  requireBatchStatus(b, ['In Production'], 'complete manufacturing');
  const output = positiveNumber(req.body.actualOutput, 'Actual output');
  if (!b.materials.some((m) => m.actual_qty != null)) throw new HttpError(409, 'Record the actual material consumption first');
  const timings = { ...b.timings, ...(req.body.timings || {}) };
  tx(() => {
    run('UPDATE batches SET actual_output = ?, timings = ?, production_date = COALESCE(production_date, date(\'now\')) WHERE id = ?', output, JSON.stringify(timings), b.id);
    setBatchStatus(b, 'Quality Testing', `Manufacturing completed · ${output} ${b.unit} sent for quality testing`, req.user.id);
    audit(req.user, 'Manufacturing completed', 'batch', b.id, { output }, APPS.PRODUCTION);
  });
  res.json(loadBatch(b.id));
});

// QA records measured results: pass to packing; fail → hold and rework, or reject.
r.post('/batches/:id/qc', (req, res) => {
  const b = loadBatch(req.params.id);
  requireBatchStatus(b, ['Quality Testing'], 'record a quality test');
  const decision = oneOf(req.body.decision, QC_DECISIONS, 'Decision');
  if (decision !== 'Approved' && !req.body.note) throw new HttpError(400, 'Add a note explaining the decision');
  const results = Object.fromEntries(Object.entries(req.body.results || {}).filter(([k, v]) => b.qcParameters.includes(k) && v !== '' && v != null));
  if (!Object.keys(results).length) throw new HttpError(400, 'Enter at least one test result');
  tx(() => {
    run('INSERT INTO qc_rounds (batch_id, round, results, decision, note, tested_by) VALUES (?, ?, ?, ?, ?, ?)',
      b.id, b.qcRounds.length + 1, JSON.stringify(results), decision, req.body.note ?? null, req.user.id);
    setBatchStatus(b, decision, `Quality round ${b.qcRounds.length + 1}: ${decision}${req.body.note ? ` · ${req.body.note}` : ''}`, req.user.id);
    audit(req.user, `QC ${decision}`, 'batch', b.id, results, APPS.PRODUCTION);
  });
  res.json(loadBatch(b.id));
});

r.post('/batches/:id/rework', (req, res) => {
  const b = loadBatch(req.params.id);
  requireBatchStatus(b, ['Rework'], 'record rework');
  requireFields(req.body, ['note']);
  tx(() => {
    setBatchStatus(b, 'Quality Testing', `Rework done: ${req.body.note}. Sent for re-test`, req.user.id);
    audit(req.user, 'Rework done', 'batch', b.id, req.body.note, APPS.PRODUCTION);
  });
  res.json(loadBatch(b.id));
});

// Pack and label: record approved SKU and pack quantities.
r.post('/batches/:id/pack', (req, res) => {
  const b = loadBatch(req.params.id);
  requireBatchStatus(b, ['Approved', 'Packing'], 'record packing');
  if (!Array.isArray(req.body.packs) || !req.body.packs.length) throw new HttpError(400, 'Enter pack sizes and counts');
  const packs = req.body.packs.map((p) => ({ size: String(p.packSize || '').trim(), count: Math.round(Number(p.count)) }))
    .filter((p) => p.size && p.count > 0);
  if (!packs.length) throw new HttpError(400, 'Enter pack sizes and counts');
  if (b.product_kind === 'paint') {
    for (const p of packs) if (!b.packOptions.includes(p.size)) throw new HttpError(400, `${b.item_code} is not sold in ${p.size}`);
    const existing = Object.fromEntries(b.packs.map((p) => [p.pack_size, p.count]));
    for (const p of packs) existing[p.size] = (existing[p.size] || 0) + p.count;
    const litres = Object.entries(existing).reduce((a, [size, n]) => a + (packLitres(size) ?? 0) * n, 0);
    if (b.actual_output && litres > b.actual_output + 1e-6) throw new HttpError(409, `Packs add up to ${litres} L but the batch output is ${b.actual_output} L`);
  }
  tx(() => {
    for (const p of packs) {
      run(`INSERT INTO batch_packs (batch_id, pack_size, count) VALUES (?, ?, ?)
           ON CONFLICT(batch_id, pack_size) DO UPDATE SET count = count + excluded.count`, b.id, p.size, p.count);
    }
    const done = !!req.body.complete;
    setBatchStatus(b, done ? 'Completed' : 'Packing', `Packed ${packs.map((p) => `${p.count} × ${p.size}`).join(', ')}${done ? ' · packing complete' : ''}`, req.user.id);
    audit(req.user, 'Packing recorded', 'batch', b.id, packs, APPS.PRODUCTION);
  });
  res.json(loadBatch(b.id));
});

r.post('/batches/:id/complete-packing', (req, res) => {
  const b = loadBatch(req.params.id);
  requireBatchStatus(b, ['Packing'], 'complete packing');
  tx(() => {
    setBatchStatus(b, 'Completed', 'Packing complete', req.user.id);
    audit(req.user, 'Packing completed', 'batch', b.id, null, APPS.PRODUCTION);
  });
  res.json(loadBatch(b.id));
});

r.post('/batches/:id/note', (req, res) => {
  const b = loadBatch(req.params.id);
  requireFields(req.body, ['note']);
  batchEvent(b.id, null, req.body.note, req.user.id);
  audit(req.user, 'Batch note', 'batch', b.id, req.body.note);
  res.json(loadBatch(b.id));
});

export { loadBatch };
export default r;
