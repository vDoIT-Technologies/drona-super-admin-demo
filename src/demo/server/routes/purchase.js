import { Router } from '../express.js';
import { all, get, run, tx, nextId, parseJson, getSetting, setSetting } from '../lib/db.js';
import { HttpError, notFound, requireFields, oneOf, positiveNumber, toCsv } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { APPS, BOX_SIZES_BY_MATERIAL, DELIVER_TO, PLANTS, PO_STATUS, MATERIAL_REQUEST_STATUS, WAREHOUSE } from '../lib/constants.js';
import { OPEN_PO, convert, listRequirements, loadRequirement } from '../lib/requirements.js';
import { changeRawStock, logMovement } from '../lib/stock.js';

const r = Router();
const groups = () => getSetting('rawMaterialGroups', []);

// Everything bought: purchases recorded directly or as receipts of a purchase order, plus the accepted lines of orders
// received before receipts were kept as purchases.
// Dates are Indian dates (received_at is stored in UTC).
const BOUGHT = `(
  SELECT p.id AS key, p.id, CASE WHEN p.po_id IS NULL THEN 'direct' ELSE 'receipt' END AS source, p.purchase_date AS date, p.material_id, p.qty, p.unit, p.rate, p.gst_pct, p.list_rate,
    p.supplier_id, p.bill_no, p.note, p.created_at, p.po_id, p.requirement_id
  FROM purchases p WHERE p.deleted_at IS NULL
  UNION ALL
  SELECT o.id || '/' || l.id, o.id, 'po', date(o.received_at, '+330 minutes'), l.material_id, COALESCE(l.accepted_qty, l.qty), l.unit, l.rate, l.gst_pct, l.list_rate,
    o.supplier_id, o.bill_no, l.quality_note, o.received_at, o.id, l.requirement_id
  FROM po_lines l JOIN purchase_orders o ON o.id = l.po_id WHERE o.status = 'Received' AND COALESCE(l.accepted_qty, l.qty) > 0
    AND NOT EXISTS (SELECT 1 FROM purchases x WHERE x.po_id = o.id)
)`;
const GST_RATES = [0, 5, 12, 18];
const todayIST = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const unitsOf = (m) => (m.ltr_rate && m.unit !== 'ltr' ? [m.unit, 'ltr'] : [m.unit]);

r.get('/meta', (_req, res) => res.json({
  poStatuses: PO_STATUS, materialRequestStatuses: MATERIAL_REQUEST_STATUS, groups: groups(),
  rateListAsOf: getSetting('rateListAsOf', null), plants: Object.values(PLANTS), deliverTo: DELIVER_TO,
}));

// ---------- Suppliers ----------
const SUPPLIERS = `SELECT s.*, (SELECT COUNT(*) FROM purchase_orders p WHERE p.supplier_id = s.id) AS po_count,
    (SELECT COALESCE(SUM(b.qty * b.rate * (1 + b.gst_pct / 100.0)), 0) FROM ${BOUGHT} b WHERE b.supplier_id = s.id) AS purchased,
    (SELECT COALESCE(SUM(y.amount), 0) FROM supplier_payments y WHERE y.supplier_id = s.id AND y.deleted_at IS NULL) AS paid
  FROM suppliers s`;
r.get('/suppliers', (_req, res) => res.json(all(`${SUPPLIERS} ORDER BY s.name`)));

// One supplier with the raw materials it supplies: everything bought or on order from it, with the last price paid to it.
r.get('/suppliers/:id', (req, res) => {
  const id = Number(req.params.id);
  const s = get(`${SUPPLIERS} WHERE s.id = ?`, id);
  if (!s) notFound('Supplier');
  const names = Object.fromEntries(groups().map((g) => [g.id, g.name]));
  const MATERIAL = `SELECT m.*,
       (SELECT qty FROM raw_stock x WHERE x.material_id = m.id AND x.plant = 'A') AS stock_a,
       (SELECT qty FROM raw_stock x WHERE x.material_id = m.id AND x.plant = 'B') AS stock_b
     FROM raw_materials m`;
  s.materials = all(
    `${MATERIAL} WHERE m.id IN (
       SELECT b.material_id FROM ${BOUGHT} b WHERE b.supplier_id = ?
       UNION SELECT l.material_id FROM po_lines l JOIN purchase_orders o ON o.id = l.po_id WHERE o.supplier_id = ? AND o.status NOT IN ('Cancelled', 'Received', 'Closed Short')
     ) ORDER BY m.name`, id, id,
  ).map((m) => {
    const last = get(`SELECT b.rate, b.gst_pct, b.date FROM ${BOUGHT} b WHERE b.supplier_id = ? AND b.material_id = ? AND b.unit = ? ORDER BY b.date DESC, b.created_at DESC LIMIT 1`, id, m.id, m.unit);
    return { ...m, group_name: names[m.category] || m.category, last_rate: last?.rate ?? null, last_gst: last?.gst_pct ?? null, last_bought: last?.date ?? null };
  });
  // "Compare price": the lowest of the last prices paid to other active suppliers, per material.
  s.otherPrices = {};
  const seen = new Set();
  for (const x of all(
    `SELECT b.material_id, b.supplier_id, b.rate, o.name FROM ${BOUGHT} b JOIN suppliers o ON o.id = b.supplier_id JOIN raw_materials m ON m.id = b.material_id
     WHERE b.supplier_id <> ? AND o.active = 1 AND b.unit = m.unit ORDER BY b.date DESC, b.created_at DESC`, id,
  )) {
    const key = `${x.material_id}/${x.supplier_id}`;
    if (seen.has(key)) continue; // an older price from the same supplier
    seen.add(key);
    if (!(s.otherPrices[x.material_id]?.rate <= x.rate)) s.otherPrices[x.material_id] = { rate: x.rate, supplier: x.name };
  }
  // "Purchase only the shortage": how far each plant is below its reorder level.
  s.shortages = { A: {}, B: {} };
  for (const x of all('SELECT plant, material_id, reorder_level - qty AS short FROM raw_stock WHERE qty < reorder_level')) s.shortages[x.plant][x.material_id] = x.short;
  s.orders = all(
    `SELECT o.id, o.status, o.created_at, GROUP_CONCAT(m.name, ', ') AS materials, SUM(l.qty * l.rate * (1 + l.gst_pct / 100.0)) AS total
     FROM purchase_orders o JOIN po_lines l ON l.po_id = o.id JOIN raw_materials m ON m.id = l.material_id
     WHERE o.supplier_id = ? GROUP BY o.id ORDER BY o.created_at DESC, o.id DESC LIMIT 50`, id,
  );
  // Open requests from the Production App that include a material this supplier sells.
  const sells = new Set(s.materials.map((m) => m.id));
  s.requests = all("SELECT id FROM material_requests WHERE status IN ('Sent to Purchase', 'Approved by Purchase') ORDER BY created_at DESC, id DESC")
    .map((x) => loadMR(x.id)).filter((mr) => mr.lines.some((l) => sells.has(l.material_id)))
    .map((mr) => ({ ...mr, lines: mr.lines.map((l) => {
      const m = get(`${MATERIAL} WHERE m.id = ?`, l.material_id);
      return { ...l, sold: sells.has(m.id), material: { ...m, group_name: names[m.category] || m.category, last_bought: null } };
    }) }));
  // Supplier ledger, oldest first: every bill and payment. On the same day the bill comes first.
  s.ledger = [
    ...all(
      `SELECT 'bill' AS kind, b.id, MIN(b.date) AS date, MAX(b.bill_no) AS bill_no, GROUP_CONCAT(m.name, ', ') AS materials,
         SUM(b.qty * b.rate * (1 + b.gst_pct / 100.0)) AS bought, 0 AS paid, EXISTS (SELECT 1 FROM bill_photos f WHERE f.bill_id = b.id) AS has_photo
       FROM ${BOUGHT} b JOIN raw_materials m ON m.id = b.material_id WHERE b.supplier_id = ? GROUP BY b.id`, id),
    ...all("SELECT 'payment' AS kind, id, paid_on AS date, mode, reference, 0 AS bought, amount AS paid FROM supplier_payments WHERE supplier_id = ? AND deleted_at IS NULL", id),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id));
  res.json(s);
});

// ---------- Supplier payments and bill photos ----------
r.post('/suppliers/:id/payments', (req, res) => {
  requireFields(req.body, ['amount', 'date']);
  const s = get('SELECT * FROM suppliers WHERE id = ?', Number(req.params.id));
  if (!s) notFound('Supplier');
  const amount = Math.round(positiveNumber(req.body.amount, 'Amount') * 100) / 100;
  if (!(amount > 0)) throw new HttpError(400, 'Enter the amount paid');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(req.body.date) || req.body.date > todayIST()) throw new HttpError(400, 'The payment date cannot be in the future');
  const id = tx(() => {
    const payId = nextId('supplier_payment', 'PAY');
    run('INSERT INTO supplier_payments (id, supplier_id, paid_on, amount, mode, reference, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
      payId, s.id, req.body.date, amount, req.body.mode || null, String(req.body.reference || '').trim() || null, req.user.id);
    audit(req.user, 'Supplier payment recorded', 'supplier', s.id, { payment: payId, amount }, APPS.PURCHASE);
    return payId;
  });
  res.status(201).json(get('SELECT * FROM supplier_payments WHERE id = ?', id));
});

for (const [action, value, label] of [['delete', "datetime('now')", 'removed'], ['restore', 'NULL', 'restored']]) {
  r.post(`/payments/:id/${action}`, (req, res) => {
    const p = get('SELECT * FROM supplier_payments WHERE id = ?', req.params.id);
    if (!p) notFound('Payment');
    tx(() => {
      run(`UPDATE supplier_payments SET deleted_at = ${value} WHERE id = ?`, p.id);
      audit(req.user, `Supplier payment ${label}`, 'supplier', p.supplier_id, { payment: p.id, amount: p.amount }, APPS.PURCHASE);
    });
    res.json({ ok: true });
  });
}

r.get('/bills/:id/photo', (req, res) => res.json(get('SELECT image FROM bill_photos WHERE bill_id = ?', req.params.id) || { image: null }));
r.put('/bills/:id/photo', (req, res) => {
  const bill = get(`SELECT b.id FROM ${BOUGHT} b WHERE b.id = ?`, req.params.id);
  if (!bill) notFound('Bill');
  const { image } = req.body;
  if (image && !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(image)) throw new HttpError(400, 'Choose a photo (JPG or PNG)');
  if (image?.length > 3e6) throw new HttpError(400, 'This photo is too large');
  tx(() => {
    run('DELETE FROM bill_photos WHERE bill_id = ?', bill.id);
    if (image) run('INSERT INTO bill_photos (bill_id, image) VALUES (?, ?)', bill.id, image);
    audit(req.user, image ? 'Bill photo saved' : 'Bill photo removed', 'purchase', bill.id, null, APPS.PURCHASE);
  });
  res.json({ ok: true });
});

r.post('/suppliers', (req, res) => {
  requireFields(req.body, ['name']);
  if (get('SELECT 1 FROM suppliers WHERE name = ? COLLATE NOCASE', req.body.name.trim())) throw new HttpError(409, 'A supplier with this name exists');
  const id = tx(() => {
    const out = run('INSERT INTO suppliers (name, city, contact, phone) VALUES (?, ?, ?, ?)', req.body.name.trim(), req.body.city ?? null, req.body.contact ?? null, req.body.phone ?? null);
    audit(req.user, 'Supplier added', 'supplier', out.lastInsertRowid, req.body, APPS.PURCHASE);
    return out.lastInsertRowid;
  });
  res.status(201).json(get('SELECT * FROM suppliers WHERE id = ?', id));
});

r.patch('/suppliers/:id', (req, res) => {
  const s = get('SELECT * FROM suppliers WHERE id = ?', Number(req.params.id));
  if (!s) notFound('Supplier');
  const name = String(req.body.name ?? s.name).trim();
  if (!name) throw new HttpError(400, 'Enter the supplier name');
  if (get('SELECT 1 FROM suppliers WHERE name = ? COLLATE NOCASE AND id <> ?', name, s.id)) throw new HttpError(409, 'A supplier with this name exists');
  tx(() => {
    run('UPDATE suppliers SET name = ?, city = ?, contact = ?, phone = ?, active = ? WHERE id = ?',
      name, req.body.city ?? s.city, req.body.contact ?? s.contact, req.body.phone ?? s.phone,
      req.body.active === undefined ? s.active : (req.body.active ? 1 : 0), s.id);
    audit(req.user, 'Supplier updated', 'supplier', s.id, req.body, APPS.PURCHASE);
  });
  res.json(get('SELECT * FROM suppliers WHERE id = ?', s.id));
});

// ---------- Raw materials and the "Rate list of raw" ----------
r.get('/materials', (req, res) => {
  const where = []; const params = [];
  if (req.query.category) { where.push('m.category = ?'); params.push(req.query.category); }
  if (req.query.plant === '1') where.push("m.category <> 'boxes'"); // what a plant can use: not the packing boxes
  if (req.query.q) { where.push('m.name LIKE ?'); params.push(`%${req.query.q}%`); }
  const rows = all(
    `SELECT m.*,
       (SELECT qty FROM raw_stock s WHERE s.material_id = m.id AND s.plant = 'A') AS stock_a,
       (SELECT qty FROM raw_stock s WHERE s.material_id = m.id AND s.plant = 'B') AS stock_b,
       (SELECT b.rate FROM ${BOUGHT} b WHERE b.material_id = m.id AND b.unit = m.unit ORDER BY b.date DESC, b.created_at DESC LIMIT 1) AS last_paid_rate,
       (SELECT MAX(b.date) FROM ${BOUGHT} b WHERE b.material_id = m.id) AS last_bought
     FROM raw_materials m ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY m.category, m.name`, ...params,
  );
  if (req.query.format === 'csv') {
    res.type('text/csv').attachment('rate-list-of-raw.csv').send(toCsv(rows, [
      { label: 'name', key: 'name' }, { label: 'category', key: 'category' }, { label: 'unit', key: 'unit' },
      { label: 'rate', key: 'rate' }, { label: 'ltr_rate', key: 'ltr_rate' },
    ]));
    return;
  }
  res.json({ asOf: getSetting('rateListAsOf', null), groups: groups(), rows });
});

r.post('/materials', (req, res) => {
  requireFields(req.body, ['name', 'category']);
  oneOf(req.body.category, groups().map((g) => g.id), 'Group');
  if (get('SELECT 1 FROM raw_materials WHERE name = ? AND category = ?', req.body.name.trim(), req.body.category)) throw new HttpError(409, 'This material is already in the rate list');
  const id = tx(() => {
    const out = run('INSERT INTO raw_materials (name, category, unit, rate, ltr_rate, rate_as_of) VALUES (?, ?, ?, ?, ?, date(\'now\'))',
      req.body.name.trim(), req.body.category, req.body.unit || 'kg', req.body.rate === '' ? null : Number(req.body.rate) || null,
      req.body.ltrRate === '' ? null : Number(req.body.ltrRate) || null);
    audit(req.user, 'Raw material added', 'raw_material', out.lastInsertRowid, req.body, APPS.PURCHASE);
    return out.lastInsertRowid;
  });
  res.status(201).json(get('SELECT * FROM raw_materials WHERE id = ?', id));
});

function setRate(user, material, rate, ltrRate) {
  if (material.rate === rate && (ltrRate === undefined || material.ltr_rate === ltrRate)) return false;
  run("UPDATE raw_materials SET rate = ?, ltr_rate = COALESCE(?, ltr_rate), rate_as_of = date('now') WHERE id = ?", rate, ltrRate ?? null, material.id);
  run('INSERT INTO rate_history (material_id, old_rate, new_rate, changed_by) VALUES (?, ?, ?, ?)', material.id, material.rate, rate, user.id);
  audit(user, 'List rate changed', 'raw_material', material.id, { name: material.name, from: material.rate, to: rate }, APPS.PURCHASE);
  return true;
}

r.put('/materials/:id/rate', (req, res) => {
  const m = get('SELECT * FROM raw_materials WHERE id = ?', Number(req.params.id));
  if (!m) notFound('Material');
  const rate = positiveNumber(req.body.rate, 'Rate');
  tx(() => setRate(req.user, m, rate, req.body.ltrRate === undefined || req.body.ltrRate === '' ? undefined : Number(req.body.ltrRate)));
  res.json(get('SELECT * FROM raw_materials WHERE id = ?', m.id));
});

// Rate list upload (Purchase App prototype, "next to build"): CSV with name,category,rate[,ltr_rate,unit].
r.post('/materials/import', (req, res) => {
  requireFields(req.body, ['csv']);
  const rows = String(req.body.csv).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const header = rows.shift()?.toLowerCase().split(',').map((h) => h.trim()) || [];
  if (!['name', 'category', 'rate'].every((h) => header.includes(h))) throw new HttpError(400, 'The first row must include: name,category,rate');
  const at = (cells, h) => (header.indexOf(h) >= 0 ? cells[header.indexOf(h)]?.trim() : undefined);
  const groupIds = groups().map((g) => g.id);
  const result = tx(() => {
    let added = 0; let changed = 0; const errors = [];
    rows.forEach((line, n) => {
      const c = line.split(',');
      const name = at(c, 'name'); const category = at(c, 'category'); const rate = Number(at(c, 'rate'));
      if (!name || !groupIds.includes(category) || !(rate > 0)) { errors.push(`Row ${n + 2}`); return; }
      const ltr = at(c, 'ltr_rate') ? Number(at(c, 'ltr_rate')) : undefined;
      const m = get('SELECT * FROM raw_materials WHERE name = ? AND category = ?', name, category);
      if (m) { if (setRate(req.user, m, rate, ltr)) changed++; } else {
        run("INSERT INTO raw_materials (name, category, unit, rate, ltr_rate, rate_as_of) VALUES (?, ?, ?, ?, ?, date('now'))", name, category, at(c, 'unit') || 'kg', rate, ltr ?? null);
        added++;
      }
    });
    if (errors.length) throw new HttpError(400, `Nothing was saved. Check name, category (${groupIds.join('/')}) and rate in: ${errors.slice(0, 15).join(', ')}`);
    setSetting('rateListAsOf', req.body.asOf || new Date().toISOString().slice(0, 10));
    audit(req.user, 'Rate list uploaded', 'rate_list', null, { added, changed }, APPS.PURCHASE);
    return { added, changed };
  });
  res.json(result);
});

r.get('/rate-history', (_req, res) => {
  res.json(all(
    `SELECT h.*, m.name, m.unit, u.name AS changed_by_name FROM rate_history h JOIN raw_materials m ON m.id = h.material_id
     LEFT JOIN users u ON u.id = h.changed_by ORDER BY h.id DESC LIMIT 300`,
  ));
});

// ---------- Material requests (Production App → Purchase App) ----------
function loadMR(id) {
  const mr = get('SELECT mr.*, u.name AS created_by_name FROM material_requests mr LEFT JOIN users u ON u.id = mr.created_by WHERE mr.id = ?', id);
  if (!mr) notFound('Material request');
  mr.history = parseJson(mr.history, []);
  mr.lines = all(
    `SELECT l.*, m.name, m.unit, m.rate AS list_rate FROM material_request_lines l JOIN raw_materials m ON m.id = l.material_id WHERE l.request_id = ?`, id,
  );
  return mr;
}
const pushMR = (mr, status, by) => {
  const history = [...mr.history, { at: new Date().toISOString(), status, by }];
  run('UPDATE material_requests SET status = ?, history = ? WHERE id = ?', status, JSON.stringify(history), mr.id);
};

// The request's status follows its requirements: PO Raised when all is on order, Received when all has arrived.
function syncRequests(requirementIds) {
  const ids = new Set(requirementIds.filter(Boolean).map((id) => get('SELECT request_id FROM purchase_requirements WHERE id = ?', id)?.request_id).filter(Boolean));
  for (const id of ids) {
    const mr = loadMR(id);
    if (mr.status === 'Received') continue;
    const reqs = all('SELECT id FROM purchase_requirements WHERE request_id = ?', id).map((x) => loadRequirement(x.id));
    const next = reqs.every((q) => q.delivered) ? 'Received' : reqs.every((q) => q.left === 0) ? 'PO Raised'
      : reqs.some((q) => q.state !== 'todo') || mr.status !== 'Sent to Purchase' ? 'Approved by Purchase' : mr.status;
    if (next !== mr.status) pushMR(mr, next, 'Purchase');
  }
}

// ---------- Purchase requirements ----------
r.get('/requirements', (req, res) => {
  const rows = listRequirements();
  if (req.query.format === 'csv') {
    res.type('text/csv').attachment('purchase-requirements.csv').send(`\ufeff${toCsv(rows, [
      { label: 'Requirement', key: 'id' }, { label: 'Material', key: 'material' }, { label: 'Unit', key: 'unit' }, { label: 'Required', key: 'need' },
      { label: 'In stock', key: 'stock' }, { label: 'Received', key: 'received' }, { label: 'On order (PO)', key: 'onOrder' }, { label: 'To buy', key: 'left' },
      { label: 'Needed by', key: 'needed_by' }, { label: 'Deliver to', value: (x) => DELIVER_TO[x.plant] },
      { label: 'Source', value: (x) => [...new Set(x.uses.map((u) => (u.kind === 'production' ? 'Production' : 'Inventory')))].join(' + ') },
    ])}`);
    return;
  }
  res.json(rows);
});
r.get('/requirements/:id', (req, res) => {
  const q = loadRequirement(req.params.id) || notFound('Requirement');
  const last = get(`SELECT b.supplier_id, b.gst_pct, s.name FROM ${BOUGHT} b LEFT JOIN suppliers s ON s.id = b.supplier_id WHERE b.material_id = ? ORDER BY b.date DESC, b.created_at DESC LIMIT 1`, q.material_id);
  res.json({ ...q, last: last || null });
});
const requirementFor = (id, materialId) => {
  if (!id) return null;
  const q = get('SELECT * FROM purchase_requirements WHERE id = ?', id) || notFound('Requirement');
  if (q.material_id !== materialId) throw new HttpError(400, `${q.id} is for another material`);
  return q;
};

r.get('/material-requests', (req, res) => {
  const where = req.query.status ? 'WHERE status = ?' : '';
  const ids = all(`SELECT id FROM material_requests ${where} ORDER BY created_at DESC`, ...(req.query.status ? [req.query.status] : []));
  res.json(ids.map((x) => loadMR(x.id)));
});

r.get('/material-requests/:id', (req, res) => res.json(loadMR(req.params.id)));

r.post('/material-requests/:id/approve', (req, res) => {
  const mr = loadMR(req.params.id);
  if (mr.status !== 'Sent to Purchase') throw new HttpError(409, `Request is ${mr.status}`);
  tx(() => { pushMR(mr, 'Approved by Purchase', req.user.name); audit(req.user, 'Material request approved', 'material_request', mr.id, null, APPS.PURCHASE); });
  res.json(loadMR(mr.id));
});

// ---------- Purchase orders ----------
function loadPO(id) {
  const po = get(
    `SELECT p.*, s.name AS supplier_name, s.city AS supplier_city, c.name AS created_by_name, a.name AS approved_by_name
     FROM purchase_orders p JOIN suppliers s ON s.id = p.supplier_id LEFT JOIN users c ON c.id = p.created_by LEFT JOIN users a ON a.id = p.approved_by
     WHERE p.id = ?`, id,
  );
  if (!po) notFound('Purchase order');
  po.history = parseJson(po.history, []);
  po.lines = all(`SELECT l.*, m.name, m.category FROM po_lines l JOIN raw_materials m ON m.id = l.material_id WHERE l.po_id = ? ORDER BY l.id`, id)
    .map((l) => ({
      ...l, amount: l.qty * l.rate,
      received: l.accepted_qty ?? 0, pending: OPEN_PO.includes(po.status) ? Math.max(0, Math.round((l.qty - (l.accepted_qty ?? 0)) * 1000) / 1000) : 0, gst: l.qty * l.rate * l.gst_pct / 100,
      vsListPct: l.list_rate ? Math.round(((l.rate - l.list_rate) / l.list_rate) * 1000) / 10 : null,
    }));
  po.subtotal = po.lines.reduce((a, l) => a + l.amount, 0);
  po.gst = po.lines.reduce((a, l) => a + l.gst, 0);
  po.total = po.subtotal + po.gst;
  po.aboveListRate = po.lines.some((l) => l.vsListPct > 0);
  po.po_date ||= po.created_at.slice(0, 10);
  po.deliver_to = DELIVER_TO[po.plant];
  po.pendingValue = po.lines.reduce((a, l) => a + l.pending * l.rate * (1 + l.gst_pct / 100), 0);
  po.late = po.pendingValue > 0 && !!po.committed_date && po.committed_date < todayIST();
  po.receipts = all('SELECT p.id, p.purchase_date AS date, p.qty, p.unit, p.bill_no, p.note, m.name FROM purchases p JOIN raw_materials m ON m.id = p.material_id WHERE p.po_id = ? AND p.deleted_at IS NULL ORDER BY p.purchase_date DESC, p.id DESC', id);
  return po;
}
const pushPO = (po, status, by, note) => {
  const history = [...po.history, { at: new Date().toISOString(), status, by, note: note ?? null }];
  run('UPDATE purchase_orders SET status = ?, history = ? WHERE id = ?', status, JSON.stringify(history), po.id);
};

// ?format=csv downloads one row per material.
r.get('/orders', (req, res) => {
  const where = []; const params = [];
  if (req.query.status) { where.push('status = ?'); params.push(req.query.status); }
  if (req.query.supplierId) { where.push('supplier_id = ?'); params.push(Number(req.query.supplierId)); }
  const ids = all(`SELECT id FROM purchase_orders ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC LIMIT 300`, ...params);
  const orders = ids.map((x) => loadPO(x.id));
  if (req.query.format === 'csv') {
    res.type('text/csv').attachment('purchase-orders.csv').send(`\ufeff${toCsv(orders.flatMap((o) => o.lines.map((l) => ({ o, l }))), [
      { label: 'PO no.', value: (x) => x.o.id }, { label: 'Requirement', value: (x) => x.l.requirement_id }, { label: 'PO date', value: (x) => x.o.po_date }, { label: 'Expected delivery', value: (x) => x.o.committed_date },
      { label: 'Supplier', value: (x) => x.o.supplier_name }, { label: 'Deliver to', value: (x) => x.o.deliver_to }, { label: 'Material', value: (x) => x.l.name }, { label: 'Qty', value: (x) => x.l.qty }, { label: 'Unit', value: (x) => x.l.unit },
      { label: 'Rate', value: (x) => x.l.rate }, { label: 'Amount', value: (x) => x.l.amount.toFixed(2) }, { label: 'GST %', value: (x) => x.l.gst_pct }, { label: 'Total', value: (x) => (x.l.amount + x.l.gst).toFixed(2) },
      { label: 'Received', value: (x) => x.l.received }, { label: 'Pending', value: (x) => x.l.pending }, { label: 'Status', value: (x) => x.o.status }, { label: 'Note', value: (x) => x.o.negotiation_notes },
    ])}`);
    return;
  }
  res.json(orders);
});

r.get('/orders/:id', (req, res) => res.json(loadPO(req.params.id)));

// Packing boxes go to the warehouse; everything else goes to a plant.
function checkDelivery(plant, material) {
  if ((material.category === 'boxes') !== (plant === 'W')) throw new HttpError(400, material.category === 'boxes' ? `${material.name} is delivered to ${DELIVER_TO.W}` : `${material.name} is delivered to a plant, not the warehouse`);
}
const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
function readDates(body) {
  const poDate = body.poDate || todayIST();
  if (!isDay(poDate) || poDate > todayIST()) throw new HttpError(400, 'The PO date cannot be in the future');
  if (body.committedDate && (!isDay(body.committedDate) || body.committedDate < poDate)) throw new HttpError(400, 'Expected delivery cannot be before the PO date');
  return { poDate, expected: body.committedDate || null };
}

// Create purchase order: agreed quantity, price and committed date. Purchase only the shortage.
r.post('/orders', (req, res) => {
  requireFields(req.body, ['supplierId', 'plant', 'lines']);
  const supplier = get('SELECT * FROM suppliers WHERE id = ? AND active = 1', Number(req.body.supplierId));
  if (!supplier) notFound('Supplier');
  oneOf(req.body.plant, Object.keys(DELIVER_TO), 'Deliver to');
  const { poDate, expected } = readDates(req.body);
  if (!Array.isArray(req.body.lines) || !req.body.lines.length) throw new HttpError(400, 'Add at least one material');
  let mr = null;
  if (req.body.materialRequestId) {
    mr = loadMR(req.body.materialRequestId);
    if (!['Sent to Purchase', 'Approved by Purchase'].includes(mr.status)) throw new HttpError(409, `Material request is ${mr.status}`);
  }
  const id = tx(() => {
    const linked = [];
    const poId = nextId('po', 'PO');
    run(
      `INSERT INTO purchase_orders (id, supplier_id, plant, status, po_date, committed_date, material_request_id, negotiation_notes, created_by, history)
       VALUES (?, ?, ?, 'Created', ?, ?, ?, ?, ?, ?)`,
      poId, supplier.id, req.body.plant, poDate, expected, mr?.id ?? null, req.body.negotiationNotes ?? null, req.user.id,
      JSON.stringify([{ at: new Date().toISOString(), status: 'Created', by: req.user.name }]),
    );
    for (const l of req.body.lines) {
      const m = get('SELECT * FROM raw_materials WHERE id = ?', Number(l.materialId));
      if (!m) throw new HttpError(400, 'Unknown material');
      checkDelivery(req.body.plant, m);
      const unit = oneOf(l.unit || m.unit, unitsOf(m), 'Unit');
      const listRate = unit === m.unit ? m.rate : m.ltr_rate;
      const q = requirementFor(l.requirementId, m.id) || (mr && get('SELECT * FROM purchase_requirements WHERE request_id = ? AND material_id = ?', mr.id, m.id));
      if (q) {
        linked.push(q.id);
        if (q.request_id) run('UPDATE material_requests SET po_id = ? WHERE id = ?', poId, q.request_id);
        if (q.request_id && !mr) run('UPDATE purchase_orders SET material_request_id = ? WHERE id = ?', q.request_id, poId);
      }
      run('INSERT INTO po_lines (po_id, material_id, qty, unit, rate, gst_pct, list_rate, requirement_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        poId, m.id, positiveNumber(l.qty, 'Quantity'), unit, positiveNumber(l.rate, 'Rate'), Number(l.gstPct) || 0, listRate ?? null, q?.id ?? null);
    }
    syncRequests(linked);
    audit(req.user, 'Purchase order created', 'purchase_order', poId, { supplier: supplier.name }, APPS.PURCHASE);
    return poId;
  });
  res.status(201).json(loadPO(id));
});

// Edit. Before it is sent, everything can change, and an approved order goes back for approval.
// Once sent, only the expected delivery and the note can change.
r.put('/orders/:id', (req, res) => {
  const po = loadPO(req.params.id);
  if (!OPEN_PO.includes(po.status)) throw new HttpError(409, `PO is ${po.status}`);
  const { poDate, expected } = readDates({ ...req.body, poDate: req.body.poDate || po.po_date });
  const note = String(req.body.negotiationNotes ?? '').trim() || null;
  const whole = ['Created', 'Approved'].includes(po.status) && req.body.line;
  tx(() => {
    run('UPDATE purchase_orders SET committed_date = ?, negotiation_notes = ? WHERE id = ?', expected, note, po.id);
    if (whole) {
      if (po.lines.length !== 1) throw new HttpError(409, 'An order with several materials cannot be edited here');
      const [line] = po.lines;
      const m = get('SELECT * FROM raw_materials WHERE id = ?', line.material_id);
      const supplier = get('SELECT id FROM suppliers WHERE id = ? AND (active = 1 OR id = ?)', Number(req.body.supplierId), po.supplier_id) || notFound('Supplier');
      oneOf(req.body.plant, Object.keys(DELIVER_TO), 'Deliver to');
      checkDelivery(req.body.plant, m);
      const l = req.body.line;
      const unit = oneOf(l.unit || m.unit, unitsOf(m), 'Unit');
      run('UPDATE purchase_orders SET supplier_id = ?, plant = ?, po_date = ? WHERE id = ?', supplier.id, req.body.plant, poDate, po.id);
      run('UPDATE po_lines SET qty = ?, unit = ?, rate = ?, gst_pct = ?, list_rate = ? WHERE id = ?', positiveNumber(l.qty, 'Quantity'), unit, positiveNumber(l.rate, 'Rate'),
        oneOf(Number(l.gstPct) || 0, GST_RATES, 'GST'), (unit === m.unit ? m.rate : m.ltr_rate) ?? null, line.id);
      if (po.status === 'Approved') {
        run('UPDATE purchase_orders SET approved_by = NULL, approved_at = NULL WHERE id = ?', po.id);
        pushPO(po, 'Created', req.user.name, 'Changed after approval; approve again');
      }
      syncRequests([line.requirement_id]);
    }
    audit(req.user, 'Purchase order updated', 'purchase_order', po.id, req.body, APPS.PURCHASE);
  });
  res.json(loadPO(po.id));
});

// PO approval. Who approves POs is still to be confirmed with the client (ERP deck, slide 05).
r.post('/orders/:id/approve', (req, res) => {
  const po = loadPO(req.params.id);
  if (po.status !== 'Created') throw new HttpError(409, `PO is ${po.status}`);
  tx(() => {
    run("UPDATE purchase_orders SET approved_by = ?, approved_at = datetime('now') WHERE id = ?", req.user.id, po.id);
    pushPO(po, 'Approved', req.user.name, req.body.note);
    audit(req.user, 'Purchase order approved', 'purchase_order', po.id, req.body.note ?? null, APPS.PURCHASE);
  });
  res.json(loadPO(po.id));
});

// Send to supplier through the approved channel.
r.post('/orders/:id/send', (req, res) => {
  const po = loadPO(req.params.id);
  if (po.status !== 'Approved') throw new HttpError(409, 'Approve the PO before sending it');
  requireFields(req.body, ['sentVia']);
  tx(() => {
    run('UPDATE purchase_orders SET sent_via = ? WHERE id = ?', req.body.sentVia, po.id);
    pushPO(po, 'Sent to Supplier', req.user.name, `Sent via ${req.body.sentVia}`);
    audit(req.user, 'Purchase order sent', 'purchase_order', po.id, req.body.sentVia, APPS.PURCHASE);
  });
  res.json(loadPO(po.id));
});

// Receive and verify: each accepted quantity is saved as a purchase with its bill, and added to stock.
// An order can arrive in parts; it is Received when nothing is pending.
r.post('/orders/:id/receive', (req, res) => {
  const po = loadPO(req.params.id);
  if (!['Sent to Supplier', 'Part Received'].includes(po.status)) throw new HttpError(409, 'Only a PO sent to the supplier can be received');
  const day = req.body.date || todayIST();
  if (!isDay(day) || day > todayIST()) throw new HttpError(400, 'The receipt date cannot be in the future');
  if (day < po.po_date) throw new HttpError(400, 'The receipt date cannot be before the PO date');
  const given = Object.fromEntries((req.body.lines || []).map((l) => [Number(l.lineId), l]));
  const billNo = String(req.body.billNo ?? '').trim().slice(0, 60) || null;
  tx(() => {
    let any = false;
    for (const line of po.lines) {
      const g = given[line.id] || {};
      const accepted = g.acceptedQty === undefined || g.acceptedQty === '' ? 0 : Number(g.acceptedQty);
      if (!(accepted >= 0)) throw new HttpError(400, `Accepted quantity for ${line.name} is not valid`);
      if (!accepted) continue;
      any = true;
      const note = String(g.qualityNote ?? '').trim().slice(0, 300) || null;
      run('UPDATE po_lines SET accepted_qty = COALESCE(accepted_qty, 0) + ?, quality_note = COALESCE(?, quality_note) WHERE id = ?', accepted, note, line.id);
      run(`INSERT INTO purchases (id, purchase_date, material_id, qty, unit, rate, gst_pct, list_rate, supplier_id, bill_no, note, created_by, po_id, requirement_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, nextId('purchase', 'PUR'), day, line.material_id, accepted, line.unit, line.rate, line.gst_pct, line.list_rate, po.supplier_id, billNo, note, req.user.id, po.id, line.requirement_id);
      addToStock(po, line, accepted, req.user.id);
    }
    if (!any) throw new HttpError(400, 'Enter the quantity received');
    const done = loadPO(po.id).lines.every((l) => l.pending === 0);
    run(`UPDATE purchase_orders SET bill_no = COALESCE(?, bill_no)${done ? ", received_at = datetime('now')" : ''} WHERE id = ?`, billNo, po.id);
    pushPO(po, done ? 'Received' : 'Part Received', req.user.name, billNo ? `Bill ${billNo}` : null);
    syncRequests(po.lines.map((l) => l.requirement_id));
    // Batches waiting for these materials can now be re-checked.
    for (const b of all("SELECT * FROM batches WHERE plant = ? AND status = 'Waiting for Materials'", po.plant)) {
      run('INSERT INTO batch_events (batch_id, note, user_id) VALUES (?, ?, ?)', b.id, `Materials received on ${po.id}; check availability`, req.user.id);
    }
    audit(req.user, 'Goods received', 'purchase_order', po.id, req.body, APPS.PURCHASE);
  });
  res.json(loadPO(po.id));
});

function addToStock(po, line, qty, userId) {
  if (po.plant !== 'W') {
    const m = get('SELECT * FROM raw_materials WHERE id = ?', line.material_id);
    changeRawStock(po.plant, line.material_id, convert(m, qty, line.unit, m.unit), { kind: 'Goods receipt', ref: po.id, note: po.supplier_name, userId });
    return;
  }
  const size = BOX_SIZES_BY_MATERIAL[line.name];
  if (size) run('INSERT INTO packaging_boxes (size, qty) VALUES (?, ?) ON CONFLICT(size) DO UPDATE SET qty = qty + excluded.qty', size, Math.round(qty));
  logMovement({ kind: 'Boxes received', ref: po.id, item: line.name, location: WAREHOUSE, qty, unit: 'boxes', note: po.supplier_name, userId });
}

// Close an order that will not be delivered in full. What is pending goes back to "To buy".
r.post('/orders/:id/close', (req, res) => {
  const po = loadPO(req.params.id);
  if (po.status !== 'Part Received') throw new HttpError(409, 'Only a part-received PO can be closed');
  tx(() => {
    pushPO(po, 'Closed Short', req.user.name, req.body.note);
    syncRequests(po.lines.map((l) => l.requirement_id));
    audit(req.user, 'Purchase order closed', 'purchase_order', po.id, req.body.note ?? null, APPS.PURCHASE);
  });
  res.json(loadPO(po.id));
});

r.post('/orders/:id/cancel', (req, res) => {
  const po = loadPO(req.params.id);
  if (!['Created', 'Approved', 'Sent to Supplier'].includes(po.status)) throw new HttpError(409, `PO is ${po.status}`);
  requireFields(req.body, ['note']);
  tx(() => {
    pushPO(po, 'Cancelled', req.user.name, req.body.note);
    syncRequests(po.lines.map((l) => l.requirement_id));
    audit(req.user, 'Purchase order cancelled', 'purchase_order', po.id, req.body.note, APPS.PURCHASE);
  });
  res.json(loadPO(po.id));
});

// ---------- Purchases (Purchase App prototype: purchase register) ----------
const amount = 'b.qty * b.rate';
const total = 'b.qty * b.rate * (1 + b.gst_pct / 100.0)';
const monthOf = (v) => {
  const month = v || todayIST().slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new HttpError(400, 'Month must be YYYY-MM');
  return month;
};

// ?month=YYYY-MM, ?materialId=, or ?q= (material, supplier, bill no. or group).
r.get('/purchases', (req, res) => {
  const where = []; const params = [];
  if (req.query.month) { where.push('substr(b.date, 1, 7) = ?'); params.push(monthOf(req.query.month)); }
  if (req.query.materialId) { where.push('b.material_id = ?'); params.push(Number(req.query.materialId)); }
  if (req.query.category) { where.push('m.category = ?'); params.push(req.query.category); }
  if (req.query.q) {
    const q = String(req.query.q).trim().toLowerCase();
    const inGroups = groups().filter((g) => g.name.toLowerCase().includes(q)).map((g) => g.id);
    where.push(`(instr(lower(m.name), ?) OR instr(lower(COALESCE(s.name, '')), ?) OR instr(lower(COALESCE(b.bill_no, '')), ?) OR instr(lower(b.id), ?) OR instr(lower(COALESCE(b.po_id, '')), ?)${inGroups.length ? ` OR m.category IN (${inGroups.map(() => '?').join(',')})` : ''})`);
    params.push(q, q, q, q, q, ...inGroups);
  }
  const rows = all(
    `SELECT b.*, m.name AS material, m.category, s.name AS supplier, ${amount} AS amount, ${total} AS total
     FROM ${BOUGHT} b JOIN raw_materials m ON m.id = b.material_id LEFT JOIN suppliers s ON s.id = b.supplier_id
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY b.date DESC, b.created_at DESC, b.key DESC`, ...params,
  );
  if (req.query.format === 'csv') {
    const names = Object.fromEntries(groups().map((g) => [g.id, g.name]));
    res.type('text/csv').attachment('purchases.csv').send(`\ufeff${toCsv(rows, [
      { label: 'Date', key: 'date' }, { label: 'Order no.', key: 'id' }, { label: 'Material', key: 'material' }, { label: 'Category', value: (x) => names[x.category] || x.category },
      { label: 'Qty', key: 'qty' }, { label: 'Unit', key: 'unit' }, { label: 'Rate', key: 'rate' }, { label: 'List rate', key: 'list_rate' }, { label: 'Amount', value: (x) => x.amount.toFixed(2) },
      { label: 'GST %', key: 'gst_pct' }, { label: 'Total', value: (x) => x.total.toFixed(2) }, { label: 'Supplier', key: 'supplier' }, { label: 'Bill no.', key: 'bill_no' }, { label: 'Note', key: 'note' },
      { label: 'Requirement', key: 'requirement_id' }, { label: 'PO no.', key: 'po_id' },
    ])}`);
    return;
  }
  res.json(rows);
});

// Total per month, for the six-month trend.
r.get('/purchases/months', (_req, res) => {
  res.json(all(`SELECT substr(b.date, 1, 7) AS month, COUNT(*) AS entries, SUM(${total}) AS total FROM ${BOUGHT} b GROUP BY 1 ORDER BY 1`));
});

function readPurchase(body) {
  requireFields(body, ['date', 'materialId', 'qty', 'rate']);
  const day = String(body.date);
  const parsed = new Date(`${day}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) throw new HttpError(400, 'Date is not valid');
  if (day > todayIST()) throw new HttpError(400, 'Date cannot be in the future');
  const m = get('SELECT * FROM raw_materials WHERE id = ?', Number(body.materialId));
  if (!m) notFound('Material');
  const unit = oneOf(body.unit || m.unit, unitsOf(m), 'Unit');
  let supplierId = null;
  if (body.supplierId) {
    supplierId = get('SELECT id FROM suppliers WHERE id = ?', Number(body.supplierId))?.id;
    if (!supplierId) notFound('Supplier');
  }
  const text = (v, max) => String(v ?? '').trim().slice(0, max) || null;
  return {
    m, day, unit, supplierId, qty: positiveNumber(body.qty, 'Quantity'), rate: positiveNumber(body.rate, 'Rate'),
    gst: oneOf(Number(body.gstPct) || 0, GST_RATES, 'GST'), listRate: (unit === m.unit ? m.rate : m.ltr_rate) ?? null,
    requirementId: requirementFor(body.requirementId, m.id)?.id ?? null, billNo: text(body.billNo, 60), note: text(body.note, 300),
  };
}
// A receipt has already changed the order and the stock, so it is not edited or deleted here.
const loadDirect = (id) => {
  const p = loadPurchase(id);
  if (p.po_id) throw new HttpError(409, `This was received on ${p.po_id} and cannot be changed here`);
  return p;
};
const loadPurchase = (id) => get('SELECT * FROM purchases WHERE id = ? AND deleted_at IS NULL', id) || notFound('Purchase');

r.post('/purchases', (req, res) => {
  const p = readPurchase(req.body);
  const id = tx(() => {
    const newId = nextId('purchase', 'PUR');
    run(`INSERT INTO purchases (id, purchase_date, material_id, qty, unit, rate, gst_pct, list_rate, supplier_id, bill_no, note, created_by, requirement_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, newId, p.day, p.m.id, p.qty, p.unit, p.rate, p.gst, p.listRate, p.supplierId, p.billNo, p.note, req.user.id, p.requirementId);
    syncRequests([p.requirementId]);
    audit(req.user, 'Purchase recorded', 'purchase', newId, { material: p.m.name, qty: p.qty, unit: p.unit, rate: p.rate }, APPS.PURCHASE);
    return newId;
  });
  res.status(201).json(loadPurchase(id));
});

r.put('/purchases/:id', (req, res) => {
  const old = loadDirect(req.params.id);
  const p = readPurchase(req.body);
  const requirementId = old.material_id === p.m.id ? old.requirement_id : null;
  // The list rate stays as it was on the day of entry unless the material or unit changes.
  const listRate = old.material_id === p.m.id && old.unit === p.unit ? old.list_rate : p.listRate;
  tx(() => {
    run(`UPDATE purchases SET purchase_date = ?, material_id = ?, qty = ?, unit = ?, rate = ?, gst_pct = ?, list_rate = ?, supplier_id = ?, bill_no = ?, note = ?, requirement_id = ? WHERE id = ?`,
      p.day, p.m.id, p.qty, p.unit, p.rate, p.gst, listRate, p.supplierId, p.billNo, p.note, requirementId, old.id);
    syncRequests([old.requirement_id]);
    audit(req.user, 'Purchase updated', 'purchase', old.id, { material: p.m.name, from: { qty: old.qty, rate: old.rate, date: old.purchase_date }, to: { qty: p.qty, rate: p.rate, date: p.day } }, APPS.PURCHASE);
  });
  res.json(loadPurchase(old.id));
});

// Deleting hides the entry, so it can be brought back.
r.post('/purchases/:id/delete', (req, res) => {
  const p = loadDirect(req.params.id);
  tx(() => { run("UPDATE purchases SET deleted_at = datetime('now') WHERE id = ?", p.id); syncRequests([p.requirement_id]); audit(req.user, 'Purchase deleted', 'purchase', p.id, null, APPS.PURCHASE); });
  res.json({ id: p.id });
});
r.post('/purchases/:id/restore', (req, res) => {
  const p = get('SELECT * FROM purchases WHERE id = ? AND deleted_at IS NOT NULL', req.params.id) || notFound('Purchase');
  tx(() => { run('UPDATE purchases SET deleted_at = NULL WHERE id = ?', p.id); syncRequests([p.requirement_id]); audit(req.user, 'Purchase restored', 'purchase', p.id, null, APPS.PURCHASE); });
  res.json({ id: p.id });
});

export default r;
