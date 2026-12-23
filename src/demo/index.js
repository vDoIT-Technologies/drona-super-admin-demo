// The demo's backend. The real API's route files run here in the browser on a made-up sample database,
// so every page works without a server. Changes are kept in this browser only.
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url';
import sampleUrl from './sample.sqlite?url';
import { dispatch } from './server/express.js';
import { requireAuth, requireSuperAdmin } from './server/lib/auth.js';
import { all, exportDb, get, getSetting, nextId, openDb, run, tx } from './server/lib/db.js';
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

// GSTIN is on the Dealer App's profile page. The sample dealer also gets the prototype's made-up owner.
function addDealerGstin() {
  if (all('PRAGMA table_info(dealers)').some((c) => c.name === 'gstin')) return;
  run('ALTER TABLE dealers ADD COLUMN gstin TEXT');
  run("UPDATE dealers SET contact_person = 'Rakesh Sharma', gstin = '07AAAAA0000A1Z5' WHERE contact_person = 'Sample contact'");
}

async function start() {
  const [SQL, saved] = await Promise.all([initSqlJs({ locateFile: () => wasmUrl }), store('readonly', (s) => s.get(KEY)).catch(() => null)]);
  if (saved) { openDb(new SQL.Database(saved)); addSupplierLedger(); addDealerGstin(); return; }
  const sample = await fetch(sampleUrl);
  if (!sample.ok) throw new Error('Could not load the demo data');
  openDb(new SQL.Database(new Uint8Array(await sample.arrayBuffer())));
  freshenDates();
  addSupplierLedger();
  addDealerGstin();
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
