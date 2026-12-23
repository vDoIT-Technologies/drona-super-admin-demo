// Everything the Inventory (warehouse) screens read or change goes through this file.
// It has no endpoints yet: the data is the Warehouse App prototype's sample, kept in this browser.
import { addDays, today } from '../components/production-utils.js';

const KEY = 'drona.warehouse.sample.v1'; // also cleared by resetDemo in src/demo/index.js

export const CATEGORIES = ['Synthetic Enamel', 'Stoving Industrial Finish'];
export const ORDER_STATUSES = ['Pending', 'Stock Shortage', 'Reserved', 'Picking', 'Packing', 'Ready for Dispatch', 'Dispatched', 'Delivered'];
export const DISPATCH_TABS = ['Ready for Dispatch', 'Dispatched', 'In Transit', 'Delivered'];
export const CARRIERS = [
  { name: 'Own Truck', hint: 'Company fleet', vehicle: 'RJ14 GD 4521' },
  { name: 'Dooper Transport', hint: '3rd-party courier', vehicle: 'RJ14 GT 8821', lr: true },
];

// Pack size: which box it goes in, and how many containers fit.
const PACKING = {
  '50 ml': ['BX-SM', 48], '100 ml': ['BX-SM', 48], '200 ml': ['BX-200', 24], '500 ml': ['BX-500', 20], '1 L': ['BX-1L', 12],
  '2 L': ['BX-2L', 6], '4 L': ['BX-4L', 4], '5 L': ['BX-4L', 4], '10 L': ['BX-10L', 2], '20 L': ['BX-20L', 1],
};
const HOLDS_STOCK = ['Reserved', 'Picking', 'Packing', 'Ready for Dispatch'];

function seed() {
  const now = today();
  const product = (name, cat, swatch, batch) => (sku, pack, avail, min, loc) => ({ id: sku, name, cat, swatch, batch, pack, avail, reserved: 0, min, loc });
  const phiroza = product('Real PHIROZA', CATEGORIES[0], '#1e90b8', 'B-ENM-0001');
  const clear = product('Real Stoving Top Clear', CATEGORIES[1], '#dbe8f4', 'B-IND-0001');
  const red = product('NICE Signal Red', CATEGORIES[0], '#c8231e', 'B-ENM-0002');
  const lines = (list) => list.map(([sku, qty]) => ({ sku, qty }));
  const order = (id, dealer, city, daysAgo, status, items, more) => ({ id, dealer, city, date: addDays(now, -daysAgo), status, items: lines(items), picked: [], boxes: null, ...more });
  const db = {
    goods: [
      phiroza('PHR-1L', '1 L', 380, 150, 'FG-01'), phiroza('PHR-4L', '4 L', 140, 80, 'FG-02'), phiroza('PHR-20L', '20 L', 22, 20, 'FG-03'),
      clear('STC-1L', '1 L', 160, 80, 'FG-04'), clear('STC-4L', '4 L', 36, 50, 'FG-05'), clear('STC-20L', '20 L', 14, 20, 'FG-06'),
      red('SR-200', '200 ml', 320, 150, 'FG-07'), red('SR-500', '500 ml', 240, 120, 'FG-07'), red('SR-1L', '1 L', 210, 100, 'FG-08'), red('SR-4L', '4 L', 72, 50, 'FG-08'),
    ],
    inward: [
      { id: 'PR-001', batch: 'B-ENM-0001', date: now, vehicle: 'RJ14 GD 4521', status: 'Awaiting Receipt', lines: lines([['PHR-1L', 600], ['PHR-4L', 250], ['PHR-20L', 30]]) },
      { id: 'PR-002', batch: 'B-IND-0001', date: now, vehicle: 'RJ14 GE 6034', status: 'Awaiting Receipt', lines: lines([['STC-1L', 200], ['STC-4L', 100], ['STC-20L', 10]]) },
      { id: 'PR-003', batch: 'B-ENM-0002', date: now, vehicle: '—', status: 'In Transit from Plant B', lines: lines([['SR-200', 500], ['SR-500', 400], ['SR-1L', 300], ['SR-4L', 100]]) },
    ],
    boxes: [
      { id: 'BX-SM', name: 'Box · 50 / 100 ml (48 pcs)', stock: 210, min: 100 }, { id: 'BX-200', name: 'Box · 200 ml (24 pcs)', stock: 180, min: 100 },
      { id: 'BX-500', name: 'Box · 500 ml (20 pcs)', stock: 150, min: 80 }, { id: 'BX-1L', name: 'Box · 1 L (12 pcs)', stock: 120, min: 80 },
      { id: 'BX-2L', name: 'Box · 2 L (6 pcs)', stock: 90, min: 60 }, { id: 'BX-4L', name: 'Box · 4 L / 5 L (4 pcs)', stock: 38, min: 60 },
      { id: 'BX-10L', name: 'Box · 10 L (2 pcs)', stock: 50, min: 40 }, { id: 'BX-20L', name: '20 L Pail Sleeve + Label', stock: 140, min: 50 },
    ],
    orders: [
      order('SO-4101', 'Sharma Paints', 'Jaipur', 0, 'Pending', [['PHR-1L', 96], ['PHR-4L', 40]]),
      order('SO-4102', 'Gupta Colour House', 'Ajmer', 0, 'Stock Shortage', [['STC-20L', 20], ['STC-4L', 24]]),
      order('SO-4100', 'Shree Balaji Traders', 'Kota', 1, 'Reserved', [['SR-1L', 72], ['SR-200', 120]]),
      order('SO-4098', 'New Rang Mahal', 'Udaipur', 1, 'Picking', [['PHR-1L', 60], ['STC-1L', 36]]),
      order('SO-4095', 'Ankit Paint Store', 'Bhilwara', 2, 'Ready for Dispatch', [['SR-4L', 20], ['PHR-20L', 8]], { picked: ['SR-4L', 'PHR-20L'], boxes: 13 }),
      order('SO-4088', 'Delhi Colour Point', 'Alwar', 3, 'Dispatched', [['SR-500', 60]], { boxes: 3 }),
    ],
    dispatches: [
      { id: 'DSP-901', orderId: 'SO-4088', dealer: 'Delhi Colour Point, Alwar', carrier: 'Dooper Transport', lrNo: 'DPR-2612-8841', vehicle: 'RJ14 GT 8821', driver: 'Mahendra Singh', boxes: 3, status: 'In Transit' },
      { id: 'DSP-896', orderId: 'SO-4081', dealer: 'Mahaveer Paints, Tonk', carrier: 'Own Truck', lrNo: '—', vehicle: 'RJ14 GD 4521', driver: 'Ramesh Gurjar', boxes: 4, status: 'Delivered' },
    ],
    seq: { SO: 4105, DSP: 901 },
  };
  for (const o of db.orders) if (HOLDS_STOCK.includes(o.status)) reserve(db, o);
  return db;
}

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || seed(); } catch { return seed(); }
}
const read = async (pick) => pick(load());
async function change(fn) {
  const db = load();
  const out = fn(db);
  localStorage.setItem(KEY, JSON.stringify(db));
  return structuredClone(out);
}
const find = (rows, id, what) => {
  const row = rows.find((r) => r.id === id);
  if (!row) throw new Error(`${what} ${id} not found`);
  return row;
};
const good = (db, sku) => find(db.goods, sku, 'Product');
function orderIn(db, id, ...statuses) {
  const o = find(db.orders, id, 'Order');
  if (!statuses.includes(o.status)) throw new Error(`${id} is already ${o.status}`);
  return o;
}
function reserve(db, order) {
  const short = order.items.find((i) => good(db, i.sku).avail < i.qty);
  if (short) throw new Error(`Not enough ${short.sku} in stock`);
  for (const i of order.items) { const g = good(db, i.sku); g.avail -= i.qty; g.reserved += i.qty; }
}
const boxesFor = (db, { sku, qty }) => { const [boxId, holds] = PACKING[good(db, sku).pack]; return { boxId, count: Math.ceil(qty / holds) }; };
const withProducts = (db, lines) => lines.map((l) => { const { name, pack, loc, batch, avail } = good(db, l.sku); return { ...l, name, pack, loc, batch, avail }; });

export const listGoods = () => read((db) => db.goods);
export const listBoxes = () => read((db) => db.boxes);
export const fixCount = (sku, qty) => change((db) => {
  if (qty === '' || !(Number(qty) >= 0)) throw new Error('Enter the counted quantity');
  return Object.assign(good(db, sku), { avail: Math.floor(Number(qty)) });
});

export const listInward = () => read((db) => db.inward.map((x) => ({ ...x, lines: withProducts(db, x.lines) })));
export const markArrived = (id) => change((db) => {
  const doc = find(db.inward, id, 'Delivery');
  if (doc.status !== 'In Transit from Plant B') throw new Error(`${id} is already ${doc.status}`);
  return Object.assign(doc, { status: 'Awaiting Receipt' });
});
export const receiveInward = (id) => change((db) => {
  const doc = find(db.inward, id, 'Delivery');
  if (doc.status !== 'Awaiting Receipt') throw new Error(`${id} is ${doc.status}`);
  for (const l of doc.lines) good(db, l.sku).avail += l.qty;
  return Object.assign(doc, { status: 'Received', receivedAt: today() });
});

export const listOrders = () => read((db) => db.orders.map((o) => ({
  ...o, items: withProducts(db, o.items).map((i) => { const { boxId, count } = boxesFor(db, i); return { ...i, boxes: count, boxName: find(db.boxes, boxId, 'Box').name }; }),
})));
export const simulateOrder = () => change((db) => {
  db.seq.SO += 1;
  const order = { id: `SO-${db.seq.SO}`, dealer: 'Patel Paint Mart', city: 'Jodhpur', date: today(), status: 'Pending', items: [{ sku: 'PHR-1L', qty: 48 }, { sku: 'SR-1L', qty: 36 }], picked: [], boxes: null };
  db.orders.unshift(order);
  return order;
});
export const reserveOrder = (id) => change((db) => {
  const o = orderIn(db, id, 'Pending', 'Stock Shortage');
  reserve(db, o);
  return Object.assign(o, { status: 'Reserved' });
});
export const startPicking = (id) => change((db) => Object.assign(orderIn(db, id, 'Reserved'), { status: 'Picking' }));
export const setPicked = (id, sku, on) => change((db) => {
  const o = orderIn(db, id, 'Picking');
  o.picked = o.picked.filter((s) => s !== sku).concat(on ? sku : []);
  return o;
});
export const finishPicking = (id) => change((db) => {
  const o = orderIn(db, id, 'Picking');
  if (!o.items.every((i) => o.picked.includes(i.sku))) throw new Error('Pick every item first');
  return Object.assign(o, { status: 'Packing' });
});
export const finishPacking = (id) => change((db) => {
  const o = orderIn(db, id, 'Packing');
  o.boxes = 0;
  for (const i of o.items) {
    const { boxId, count } = boxesFor(db, i);
    const box = find(db.boxes, boxId, 'Box');
    box.stock = Math.max(0, box.stock - count);
    o.boxes += count;
  }
  return Object.assign(o, { status: 'Ready for Dispatch' });
});

export const listDispatches = () => read((db) => db.dispatches);
export const dispatchOrder = (id, { carrier, vehicle, driver, lrNo }) => change((db) => {
  const o = orderIn(db, id, 'Ready for Dispatch');
  if (!vehicle.trim() || !driver.trim()) throw new Error('Enter the vehicle and the driver');
  for (const i of o.items) { const g = good(db, i.sku); g.reserved = Math.max(0, g.reserved - i.qty); }
  o.status = 'Dispatched';
  db.seq.DSP += 1;
  const sent = { id: `DSP-${db.seq.DSP}`, orderId: id, dealer: `${o.dealer}, ${o.city}`, carrier, lrNo: lrNo?.trim() || '—', vehicle: vehicle.trim(), driver: driver.trim(), boxes: o.boxes, status: 'Dispatched' };
  db.dispatches.unshift(sent);
  return sent;
});
const NEXT = { Dispatched: 'In Transit', 'In Transit': 'Delivered' };
export const advanceDispatch = (id) => change((db) => {
  const d = find(db.dispatches, id, 'Dispatch');
  if (!NEXT[d.status]) throw new Error(`${id} is already ${d.status}`);
  d.status = NEXT[d.status];
  const order = db.orders.find((o) => o.id === d.orderId);
  if (order && d.status === 'Delivered') order.status = 'Delivered';
  return d;
});
