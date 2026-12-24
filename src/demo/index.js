// The demo's backend. The real API's route files run here in the browser on a made-up sample database,
// so every page works without a server. Changes are kept in this browser only.
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url';
import sampleUrl from './sample.sqlite?url';
import { dispatch } from './server/express.js';
import { requireAuth, requireSuperAdmin } from './server/lib/auth.js';
import { all, exportDb, get, getSetting, nextId, openDb, run, setSetting, tx } from './server/lib/db.js';
import { addRequestRequirements, addRequirement, checkBoxStock, checkRawStock } from './server/lib/requirements.js';
import { addFinishedGoods, changeRawStock, reserveLine } from './server/lib/stock.js';
import { BOX_SIZES_BY_MATERIAL } from './server/lib/constants.js';
import auth from './server/routes/auth.js';
import catalogue from './server/routes/catalogue.js';
import dashboard from './server/routes/dashboard.js';
import dealers from './server/routes/dealers.js';
import inventory from './server/routes/inventory.js';
import orders from './server/routes/orders.js';
import production from './server/routes/production.js';
import purchase from './server/routes/purchase.js';
import reports from './server/routes/reports.js';
import rewards from './server/routes/rewards.js';
import system from './server/routes/system.js';
import transfers from './server/routes/transfers.js';
import users from './server/routes/users.js';

const ROUTERS = { auth, catalogue, dashboard, dealers, inventory, orders, production, purchase, reports, rewards, system, transfers, users };

// ---------- saved copy ----------
const KEY = 'sample-v1';
function store(mode, use) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('drona-demo', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('files');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const done = open.result.transaction('files', mode);
      const request = use(done.objectStore('files'));
      done.oncomplete = () => { open.result.close(); resolve(request.result); };
      done.onerror = () => { open.result.close(); reject(done.error); };
    };
  });
}
// Private windows may not allow storage; the demo then lasts until the page is reloaded.
const save = () => store('readwrite', (s) => s.put(exportDb(), KEY)).catch(() => {});

// ---------- start ----------
// Moves every date in the sample forward, so "today" and "this month" always have something to show.
function freshenDates() {
  const madeOn = getSetting('demoMadeOn');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const days = Math.round((Date.parse(today) - Date.parse(madeOn)) / 864e5);
  if (!(days > 0)) return;
  const move = (text) => text.replace(/\b20\d\d-\d\d-\d\d(?=\b|T)/g, (d) => new Date(Date.parse(d) + days * 864e5).toISOString().slice(0, 10));
  tx(() => {
    for (const { name } of all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")) {
      for (const { rowkey, ...row } of all(`SELECT rowid AS rowkey, * FROM "${name}"`)) {
        const changed = Object.entries(row).filter(([, v]) => typeof v === 'string' && move(v) !== v);
        if (changed.length) run(`UPDATE "${name}" SET ${changed.map(([k]) => `"${k}" = ?`).join(', ')} WHERE rowid = ?`, ...changed.map(([, v]) => move(v)), rowkey);
      }
    }
  });
}

// Tables added after sample.sqlite was made. Copies already saved in a visitor's browser get them too.
// Made-up payments are added once, for the sample suppliers' oldest bills, so the ledger has something to show.
function addSupplierLedger() {
  if (get("SELECT 1 FROM sqlite_master WHERE name = 'supplier_payments'")) return;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  tx(() => {
    run(`CREATE TABLE supplier_payments (
      id TEXT PRIMARY KEY, supplier_id INTEGER NOT NULL REFERENCES suppliers(id), paid_on TEXT NOT NULL, amount REAL NOT NULL,
      mode TEXT, reference TEXT, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now')), deleted_at TEXT)`);
    run("CREATE TABLE bill_photos (bill_id TEXT PRIMARY KEY, image TEXT NOT NULL, added_at TEXT NOT NULL DEFAULT (datetime('now')))");
    // supplier → how many of its oldest bills each payment covers
    for (const [supplier, payments] of [[1, [3, 3]], [2, [2, 2]], [3, [4]], [4, [3, 2]], [5, [4, 4]]]) {
      const bills = all("SELECT purchase_date AS date, qty * rate * (1 + gst_pct / 100.0) AS total FROM purchases WHERE supplier_id = ? AND bill_no LIKE 'DEMO-%' AND deleted_at IS NULL ORDER BY purchase_date, id", supplier);
      for (const count of payments) {
        const paid = bills.splice(0, count);
        if (!paid.length) continue;
        const week = new Date(Date.parse(paid.at(-1).date) + 7 * 864e5).toISOString().slice(0, 10);
        const id = nextId('supplier_payment', 'PAY');
        run("INSERT INTO supplier_payments (id, supplier_id, paid_on, amount, mode, reference) VALUES (?, ?, ?, ?, 'Bank transfer', ?)",
          id, supplier, week < today ? week : today, Math.round(paid.reduce((a, b) => a + b.total, 0) * 100) / 100, `DEMO-${id}`);
      }
    }
  });
}

// GSTIN is part of the dealer's details. The sample dealer also gets the prototype's made-up owner.
function addDealerGstin() {
  if (all('PRAGMA table_info(dealers)').some((c) => c.name === 'gstin')) return;
  run('ALTER TABLE dealers ADD COLUMN gstin TEXT');
  run("UPDATE dealers SET contact_person = 'Rakesh Sharma', gstin = '07AAAAA0000A1Z5' WHERE contact_person = 'Sample contact'");
}

// Purchase requirements, part receipts, packing boxes and user locations, from the Purchase App prototype.
// The requirements and the three orders are made up: one order received, one part received and one still to come.
function addPurchaseRequirements() {
  if (get("SELECT 1 FROM sqlite_master WHERE name = 'purchase_requirements'")) return;
  const day = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(Date.now() + n * 864e5));
  tx(() => {
    run(`CREATE TABLE purchase_requirements (
      id TEXT PRIMARY KEY, material_id INTEGER NOT NULL REFERENCES raw_materials(id), stock REAL NOT NULL DEFAULT 0, plant TEXT NOT NULL,
      needed_by TEXT, raised_on TEXT NOT NULL, uses TEXT NOT NULL, request_id TEXT REFERENCES material_requests(id))`);
    run('ALTER TABLE purchases ADD COLUMN po_id TEXT');
    run('ALTER TABLE purchases ADD COLUMN requirement_id TEXT');
    run('ALTER TABLE po_lines ADD COLUMN requirement_id TEXT');
    run('ALTER TABLE purchase_orders ADD COLUMN po_date TEXT');
    run('ALTER TABLE users ADD COLUMN location TEXT');
    // The prototype's sample purchase user, unless a visitor has already changed this one.
    run("UPDATE users SET name = 'Rakesh Sharma', emp_id = 'DRN-0142', phone = '+91 98765 43210', email = 'rakesh.sharma@example.com', location = 'Plant A, Plant B & Warehouse' WHERE emp_id = 'DEMO-PU-01' AND name = 'Purchase (demo)' AND NOT EXISTS (SELECT 1 FROM users WHERE emp_id = 'DRN-0142' OR email = 'rakesh.sharma@example.com')");

    // Packing boxes join the rate list, with made-up rates.
    setSetting('rawMaterialGroups', [...getSetting('rawMaterialGroups', []), { id: 'boxes', name: 'Cardboard Packing Boxes' }]);
    Object.keys(BOX_SIZES_BY_MATERIAL).forEach((name, i) => run("INSERT INTO raw_materials (name, category, unit, rate, rate_as_of) VALUES (?, 'boxes', 'pcs', ?, ?)", name, 5 + i * 5, getSetting('rateListAsOf', day(0))));

    // Requests already sent by Production.
    for (const mr of all("SELECT * FROM material_requests WHERE status <> 'Received'")) {
      addRequestRequirements(mr, `Batch ${mr.batch_id || '—'} · Plant ${mr.plant}`);
      if (mr.po_id) run('UPDATE po_lines SET requirement_id = (SELECT q.id FROM purchase_requirements q WHERE q.request_id = ? AND q.material_id = po_lines.material_id) WHERE po_id = ?', mr.id, mr.po_id);
    }

    const silk = (l) => `Royal Silk Emulsion · Plant B · ${l} L`;
    const red = 'Gloss Enamel Signal Red · Plant A · 2,500 L';
    const id = (name) => get('SELECT id FROM raw_materials WHERE name = ?', name)?.id;
    const made = {};
    for (const [name, stock, plant, due, raised, uses] of [
      ['AGIS STD QUALITY', 120, 'B', 1, -3, [['BC-PB-24-0912', silk('4,000'), 600], ['BC-PB-24-0918', silk('3,000'), 450]]],
      ['XYL', 150, 'A', 1, -3, [['BC-PA-24-0915', red, 600], ['BC-PA-24-0921', 'Gloss Enamel Jet Black · Plant A · 1,500 L', 400]]],
      ['RC907', 100, 'A', 2, -3, [['BC-PA-24-0915', red, 600]]],
      ['CALCITE', 500, 'B', 3, -3, [['BC-PB-24-0912', silk('4,000'), 1200], ['BC-PB-24-0918', silk('3,000'), 900]]],
      ['NS5500', 4, 'B', -1, -2, [['BC-PB-24-0912', silk('4,000'), 18], ['BC-PB-24-0918', silk('3,000'), 14]]],
    ]) {
      if (id(name)) made[name] = addRequirement({ materialId: id(name), stock, plant, neededBy: day(due), raisedOn: day(raised), uses: uses.map(([ref, label, qty]) => ({ kind: 'production', ref, label, qty })) });
    }
    // Low stock: whatever is at its reorder level now, and one box size.
    run("UPDATE packaging_boxes SET reorder_level = 100 WHERE size = '200ml' AND reorder_level IS NULL");
    for (const s of all('SELECT plant, material_id FROM raw_stock WHERE reorder_level IS NOT NULL')) checkRawStock(s.plant, s.material_id);
    for (const s of all('SELECT size FROM packaging_boxes')) checkBoxStock(s.size);

    for (const [name, supplier, plant, qty, got, ordered, due] of [['RC907', 4, 'A', 500, 500, -2, -1], ['XYL', 3, 'A', 700, 400, -2, 1], ['CALCITE', 6, 'B', 1000, 0, -1, 2]]) {
      const m = get('SELECT * FROM raw_materials WHERE name = ?', name);
      if (!m || !get('SELECT 1 FROM suppliers WHERE id = ?', supplier)) continue;
      const po = nextId('po', 'PO');
      const bill = `DEMO-${po}`;
      const status = got >= qty ? 'Received' : got ? 'Part Received' : 'Sent to Supplier';
      const at = `${day(ordered)} 06:00:00`;
      const steps = ['Created', 'Approved', 'Sent to Supplier', ...(got ? [status] : [])].map((s) => ({ at: `${day(s === status && got ? 0 : ordered)}T06:00:00Z`, status: s, by: 'Super Admin' }));
      run(`INSERT INTO purchase_orders (id, supplier_id, plant, status, po_date, committed_date, bill_no, sent_via, created_by, created_at, approved_by, approved_at, received_at, history) VALUES (?, ?, ?, ?, ?, ?, ?, 'Phone', 1, ?, 1, ?, ?, ?)`,
        po, supplier, plant, status, day(ordered), day(due), got ? bill : null, at, at, status === 'Received' ? `${day(0)} 06:00:00` : null, JSON.stringify(steps));
      run('INSERT INTO po_lines (po_id, material_id, qty, unit, rate, gst_pct, list_rate, accepted_qty, requirement_id) VALUES (?, ?, ?, ?, ?, 18, ?, ?, ?)', po, m.id, qty, m.unit, m.rate, m.rate, got || null, made[name]);
      if (got) {
        run('INSERT INTO purchases (id, purchase_date, material_id, qty, unit, rate, gst_pct, list_rate, supplier_id, bill_no, created_by, po_id, requirement_id) VALUES (?, ?, ?, ?, ?, ?, 18, ?, ?, ?, 1, ?, ?)',
          nextId('purchase', 'PUR'), day(0), m.id, got, m.unit, m.rate, m.rate, supplier, bill, po, made[name]);
        changeRawStock(plant, m.id, got, { kind: 'Goods receipt', ref: po, note: 'Sample order', userId: 1 });
      }
    }
  });
}

// Order sources, dates, notifications, dealer addresses and opening reward points, from the Sales App prototype.
// The orders are made up, one for each part of the lifecycle; the opening points are the prototype's sample balances.
function addSalesApp() {
  if (all('PRAGMA table_info(orders)').some((c) => c.name === 'source')) return;
  const ago = (hours) => new Date(Date.now() - Math.max(hours, 0.05) * 36e5).toISOString().slice(0, 19).replace('T', ' ');
  const dayIn = (time, days) => new Date(Date.parse(`${time.replace(' ', 'T')}Z`) + 198e5 + days * 864e5).toISOString().slice(0, 10); // 198e5 = 5½ hours, India time
  tx(() => {
    for (const [table, columns] of Object.entries({
      orders: ["source TEXT NOT NULL DEFAULT 'Dealer App'", 'order_date TEXT', 'expected_date TEXT', 'payment_terms TEXT', 'sales_remarks TEXT', 'seen INTEGER NOT NULL DEFAULT 0'],
      order_events: ['is_read INTEGER NOT NULL DEFAULT 0'], shipments: ['vehicle_no TEXT'],
      dealers: ['delivery_address TEXT', 'pin TEXT', 'opening_points INTEGER NOT NULL DEFAULT 0'],
    })) columns.forEach((c) => run(`ALTER TABLE ${table} ADD COLUMN ${c}`));
    run("UPDATE orders SET order_date = date(created_at, '+330 minutes'), seen = status <> 'Placed', source = CASE WHEN EXISTS (SELECT 1 FROM order_events e WHERE e.order_id = orders.id AND e.status = 'Placed' AND e.app <> 'Dealer App') THEN 'Sales Office' ELSE 'Dealer App' END");
    // The prototype's sample sales user, unless a visitor has already changed this one.
    run("UPDATE users SET name = 'Neha Agarwal', emp_id = 'DRN-0207', phone = '98290 00207', email = 'neha.agarwal@example.com', location = 'Sales Office, Jaipur' WHERE emp_id = 'DEMO-SA-01' AND name = 'Sales (demo)' AND NOT EXISTS (SELECT 1 FROM users WHERE emp_id = 'DRN-0207' OR email = 'neha.agarwal@example.com')");
    const sales = get("SELECT id FROM users WHERE role = 'SALES' ORDER BY id")?.id ?? 1;
    for (const [id, points] of [[1, 6200], [2, 2600], [11, 900], [15, 3400], [16, 5300], [38, 1950], [59, 700], [61, 2100]]) run("UPDATE dealers SET opening_points = ? WHERE id = ? AND address = 'Sample address (demo)'", points, id);

    const STEPS = [['Placed', 0], ['Approved', 2], ['Reserved', 6], ['Packed', 20], ['Dispatched', 26], ['In Transit', 28], ['Delivered', 52]]; // hours after the order
    const APP = { Placed: 'Dealer App', Approved: 'Sales App' };
    const NOTE = { Placed: 'Order recorded in ERP', Approved: 'Approved and forwarded to Inventory App', Reserved: 'All lines reserved', Packed: 'Picked, packed and labelled', 'In Transit': 'On the way (demo)', Delivered: 'Proof: Signed receipt (demo)' };
    for (const [dealer, office, hours, status, lines, x = {}] of [
      [59, false, 264, 'Delivered', [['10A', '', '5 L', 20]]],
      [2, false, 150, 'Delivered', [['01C', 'Sky Blue', '1 L / 1 Kg', 96], ['02A', 'White', '1 L', 40]]],
      [61, false, 120, 'Rejected', [['01B', 'Signal Red', '4 L / 5 Kg', 60]], { why: 'Payment overdue · Dealer will order again after clearing the last bill.' }],
      [15, false, 72, 'In Transit', [['03A', 'Super White', '1 L', 36], ['03A', 'Milky White', '500 ml', 36]], { by: ['Marudhar Transport Co.', 'RJ26 CA 0917'] }],
      [38, true, 58, 'Dispatched', [['08A', 'White', '20 L', 14]], { terms: 'Advance payment', by: ['Rajputana Roadlines', 'RJ14 GD 4521'] }],
      [1, false, 46, 'Packed', [['02A', 'White', '4 L', 40], ['01C', 'Ford Blue', '200 ml', 144]]],
      [11, false, 27, 'Approved', [['02B', 'Orange', '1 L', 120]], { stock: 90 }],
      [16, true, 6, 'Placed', [['08A', 'White', '20 L', 10, 5400]], { terms: '30 days credit', notes: 'Order taken on phone.' }],
      [15, false, 3, 'Placed', [['03A', 'Super White', '1 L', 24], ['10A', '', '5 L', 6]]],
      [1, false, 0.4, 'Placed', [['01B', 'Signal Red', '1 L / 1 Kg', 48], ['01A', 'Super White', '4 L / 5 Kg', 20]], { notes: 'Please deliver before Saturday.' }],
    ]) {
      const priced = lines.map(([code, shade, size, qty, price]) => ({ code, shade, size, qty, price: price ?? get('SELECT price FROM pack_prices WHERE item_code = ? AND size = ?', code, size)?.price }));
      if (priced.some((l) => !l.price) || !get('SELECT 1 FROM dealers WHERE id = ?', dealer)) continue;
      const id = nextId('order', 'ORD');
      const placed = ago(hours);
      const subtotal = priced.reduce((a, l) => a + l.qty * l.price, 0);
      const gst = Math.round(subtotal * 18) / 100;
      const old = hours > 24 ? 1 : 0;
      run(`INSERT INTO orders (id, dealer_id, status, payment_mode, delivery_address, subtotal, gst, total, notes, created_at, updated_at, source, order_date, expected_date, payment_terms, seen)
           VALUES (?, ?, ?, ?, 'Sample address (demo)', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, dealer, status, office ? null : 'Bank transfer', subtotal, gst, subtotal + gst, x.notes ?? null, placed, placed, office ? 'Sales Office' : 'Dealer App', dayIn(placed, 0), dayIn(placed, 5), x.terms ?? null, office || status !== 'Placed' ? 1 : 0);
      const stage = STEPS.findIndex(([s]) => s === status);
      const event = (s, app, note, after, user) => run('INSERT INTO order_events (order_id, status, app, note, user_id, created_at, is_read) VALUES (?, ?, ?, ?, ?, ?, ?)', id, s, app, note, user, ago(hours - after), old);
      STEPS.slice(0, status === 'Rejected' ? 1 : stage + 1).forEach(([s, after]) => event(s, s === 'Placed' && office ? 'Sales App' : APP[s] || 'Inventory App', s === 'Dispatched' ? `Handed over to ${(x.by || ['Aravali Logistics'])[0]}` : NOTE[s], after, s === 'Approved' ? sales : 1));
      if (status === 'Rejected') event('Rejected', 'Sales App', x.why, 3, sales);
      for (const l of priced) {
        // Orders already dispatched have left the warehouse; the packed and the short one still hold stock there.
        run('INSERT INTO order_lines (order_id, item_code, shade, pack_size, qty, unit_price, reserved_qty) VALUES (?, ?, ?, ?, ?, ?, ?)', id, l.code, l.shade, l.size, l.qty, l.price, stage >= 4 ? l.qty : 0);
        if (status === 'Packed' || x.stock) addFinishedGoods({ itemCode: l.code, shade: l.shade, packSize: l.size, qty: x.stock || l.qty, userId: 1, ref: 'Sample stock' });
      }
      if (status === 'Packed' || x.stock) {
        const saved = all('SELECT * FROM order_lines WHERE order_id = ?', id);
        const got = saved.reduce((a, l) => a + reserveLine(l, 1), 0);
        if (x.stock) event(null, 'Inventory App', `Reserved ${got} packs. Short: ${priced.map((l) => `${l.code} ${l.shade} ${l.size} × ${l.qty - got}`).join(', ')}`, 7, 1);
      }
      if (stage >= 4) {
        const [transporter, vehicle] = x.by || ['Aravali Logistics', 'RJ14 GH 7730'];
        run(`INSERT INTO shipments (order_id, vehicle_or_transporter, vehicle_no, invoice_no, shipment_ref, destination_type, destination, dispatched_at, delivered_at, proof_of_delivery)
             VALUES (?, ?, ?, ?, ?, 'Dealer', 'Sample address (demo)', ?, ?, ?)`, id, transporter, vehicle, `INV-${id}`, `DSP-${id.slice(4)}`, ago(hours - 26), status === 'Delivered' ? ago(hours - 52) : null, status === 'Delivered' ? 'Signed receipt (demo)' : null);
      }
    }
  });
}

async function start() {
  const [SQL, saved] = await Promise.all([initSqlJs({ locateFile: () => wasmUrl }), store('readonly', (s) => s.get(KEY)).catch(() => null)]);
  if (saved) { openDb(new SQL.Database(saved)); addSupplierLedger(); addDealerGstin(); addPurchaseRequirements(); addSalesApp(); return; }
  const sample = await fetch(sampleUrl);
  if (!sample.ok) throw new Error('Could not load the demo data');
  openDb(new SQL.Database(new Uint8Array(await sample.arrayBuffer())));
  freshenDates();
  addSupplierLedger();
  addDealerGstin();
  addPurchaseRequirements();
  addSalesApp();
}
let ready;
const begin = () => { ready ||= start().catch((e) => { ready = null; throw e; }); return ready; };

// ---------- requests ----------
// Same answers as the API: { status, body }.
export async function demoRequest(method, path, body, token) {
  await begin();
  const url = new URL(path, 'http://demo');
  const [, area, ...rest] = url.pathname.split('/');
  const router = ROUTERS[area];
  const req = {
    method, path: rest.length ? `/${rest.join('/')}` : '', query: Object.fromEntries(url.searchParams), body: body && JSON.parse(JSON.stringify(body)),
    get: (header) => (header.toLowerCase() === 'authorization' && token ? `Bearer ${token}` : undefined),
  };
  try {
    if (area !== 'auth') { requireAuth(req, null, () => {}); requireSuperAdmin(req, null, () => {}); }
    const out = router && dispatch(router, req);
    if (!out) return { status: 404, body: { error: 'Not found' } };
    if (method !== 'GET') await save();
    return { status: out.status, body: structuredClone(out.body) };
  } catch (e) {
    if (!e.status) console.error(e);
    return { status: e.status || 500, body: { error: e.status ? e.message : 'Something went wrong in the demo' } };
  }
}

export async function resetDemo() {
  await store('readwrite', (s) => s.delete(KEY)).catch(() => {});
  localStorage.removeItem('drona.production.sample.v1');
  localStorage.removeItem('drona.warehouse.sample.v1');
  localStorage.removeItem('drona.dealer.v1');
  window.location.assign('/');
}
