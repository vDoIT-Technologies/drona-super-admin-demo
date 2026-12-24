import { all, get, nextId, run } from './db.js';
import { BOX_SIZES_BY_MATERIAL } from './constants.js';

// Purchase requirements (Purchase App prototype): what has to be bought, and how far it is covered.
// A requirement is raised by a Production material request or by an Inventory low-stock alert.
//   required = in stock when raised + received since + pending on purchase orders + still to buy

export const OPEN_PO = ['Created', 'Approved', 'Sent to Supplier', 'Part Received'];
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const r3 = (n) => Math.round(n * 1000) / 1000;

// kg ↔ ltr, by the two list rates of the material.
export function convert(m, qty, from, to) {
  if (from === to || !m.ltr_rate || !m.rate) return qty;
  return to === 'ltr' ? (qty * m.rate) / m.ltr_rate : (qty * m.ltr_rate) / m.rate;
}

const COLS = 'q.*, m.name AS material, m.category, m.unit, m.rate, m.ltr_rate';
export function loadRequirement(id) {
  const q = get(`SELECT ${COLS} FROM purchase_requirements q JOIN raw_materials m ON m.id = q.material_id WHERE q.id = ?`, id);
  return q && calc(q);
}
export const listRequirements = () => all(`SELECT ${COLS} FROM purchase_requirements q JOIN raw_materials m ON m.id = q.material_id ORDER BY q.id`).map(calc);

function calc(q) {
  const uses = JSON.parse(q.uses);
  const need = uses.reduce((a, u) => a + u.qty, 0);
  // A direct purchase that names no requirement counts for the latest one raised for its material by that day.
  const buys = all(
    `SELECT p.id, p.purchase_date AS date, p.qty, p.unit, p.rate, p.bill_no, p.po_id, s.name AS supplier
     FROM purchases p LEFT JOIN suppliers s ON s.id = p.supplier_id
     WHERE p.deleted_at IS NULL AND p.material_id = ? AND (p.requirement_id = ? OR (p.requirement_id IS NULL AND p.po_id IS NULL AND ? = (
       SELECT x.id FROM purchase_requirements x WHERE x.material_id = p.material_id AND x.raised_on <= p.purchase_date ORDER BY x.raised_on DESC, x.id DESC LIMIT 1)))
     ORDER BY p.purchase_date DESC, p.id DESC`, q.material_id, q.id, q.id,
  );
  const lines = all(
    `SELECT o.id, o.status, l.qty, l.unit, l.rate, COALESCE(l.accepted_qty, 0) AS received, s.name AS supplier
     FROM po_lines l JOIN purchase_orders o ON o.id = l.po_id JOIN suppliers s ON s.id = o.supplier_id WHERE l.requirement_id = ? ORDER BY o.id DESC`, q.id,
  );
  const received = r3(buys.reduce((a, p) => a + convert(q, p.qty, p.unit, q.unit), 0));
  const onOrder = r3(lines.filter((l) => OPEN_PO.includes(l.status)).reduce((a, l) => a + convert(q, Math.max(0, l.qty - l.received), l.unit, q.unit), 0));
  const left = Math.max(0, Math.round(need - q.stock - received - onOrder));
  return {
    ...q, uses, need, received, onOrder, left, buys, orders: lines, cost: left * (q.rate || 0),
    delivered: need - q.stock - received < 0.5,
    state: left === 0 ? 'ok' : received + onOrder > 0 ? 'part' : 'todo',
  };
}

export function addRequirement({ materialId, stock, plant, neededBy, raisedOn, uses, requestId }) {
  if (!get("SELECT 1 FROM counters WHERE name = 'purchase_requirement'")) run("INSERT INTO counters (name, value) VALUES ('purchase_requirement', 200)"); // the prototype starts at R-201
  const id = nextId('purchase_requirement', 'R', 3);
  run('INSERT INTO purchase_requirements (id, material_id, stock, plant, needed_by, raised_on, uses, request_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    id, materialId, stock, plant, neededBy ?? null, raisedOn || today(), JSON.stringify(uses), requestId ?? null);
  return id;
}

// One requirement per material of a Production request. Its lines hold the shortage; the plant's stock is shown beside it.
export function addRequestRequirements(mr, label, neededBy) {
  for (const l of all('SELECT * FROM material_request_lines WHERE request_id = ?', mr.id)) {
    const stock = get('SELECT qty FROM raw_stock WHERE plant = ? AND material_id = ?', mr.plant, l.material_id)?.qty ?? 0;
    addRequirement({ materialId: l.material_id, stock, plant: mr.plant, neededBy, raisedOn: mr.created_at?.slice(0, 10), requestId: mr.id,
      uses: [{ kind: 'production', ref: mr.batch_id || mr.id, label, qty: r3(l.qty + stock) }] });
  }
}

// Low stock raises a requirement once, until what it asked for has arrived. It asks for twice the reorder level,
// as in the prototype's sample; the real order quantities are still to be confirmed (see OPEN_DECISIONS).
function lowStock(materialId, plant, qty, level) {
  if (level == null || level <= 0 || qty > level) return;
  const waiting = all('SELECT id FROM purchase_requirements WHERE material_id = ? AND plant = ?', materialId, plant).some((x) => !loadRequirement(x.id).delivered);
  if (!waiting) addRequirement({ materialId, stock: qty, plant, uses: [{ kind: 'inventory', level, qty: level * 2 }] });
}
export function checkRawStock(plant, materialId) {
  const s = get('SELECT qty, reorder_level FROM raw_stock WHERE plant = ? AND material_id = ?', plant, materialId);
  if (s) lowStock(materialId, plant, s.qty, s.reorder_level);
}
export function checkBoxStock(size) {
  const name = Object.keys(BOX_SIZES_BY_MATERIAL).find((k) => BOX_SIZES_BY_MATERIAL[k] === size);
  const m = get("SELECT id FROM raw_materials WHERE category = 'boxes' AND name = ?", name ?? '');
  const s = get('SELECT qty, reorder_level FROM packaging_boxes WHERE size = ?', size);
  if (m && s) lowStock(m.id, 'W', s.qty, s.reorder_level);
}
