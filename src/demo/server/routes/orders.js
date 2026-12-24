import { Router } from '../express.js';
import { all, get, run, tx, nextId, parseJson } from '../lib/db.js';
import { HttpError, notFound, orderBy, paging, requireFields, oneOf, toCsv } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { APPS, GST_RATE, ORDER_STATUS, PAYMENT_MODES, DELIVERY_DESTINATIONS, SALES_STATUS, RUPEES_PER_REWARD_POINT } from '../lib/constants.js';
import { dealerTier } from './rewards.js';
import { availableFor, reserveLine, releaseOrderReservations, issueReservedStock } from '../lib/stock.js';

const r = Router();
const salesStatus = (status) => Object.keys(SALES_STATUS).find((k) => SALES_STATUS[k].includes(status));
const inList = (list) => list.map((x) => `'${x}'`).join(', ');

// Order Tracking of the Sales App has nine stages. LAST is the last one completed at each status.
// An order reaches the Sales office as it is placed, and the warehouse as it is approved.
const LAST = { Placed: 1, 'On Hold': 1, 'Changes Requested': 1, Rejected: 1, Approved: 3, Reserved: 4, Packed: 5, Dispatched: 6, 'In Transit': 7, Delivered: 8, Closed: 8 };
const STAGE_EVENTS = ['Placed', 'Placed', 'Approved', 'Approved', 'Reserved', 'Packed', 'Dispatched', 'In Transit', 'Delivered'];
const SHORT_NOTE = "e.status IS NULL AND e.note LIKE 'Reserved %Short:%'";

// The columns of the Sales App's order list. Used by the dealer page too.
export const orderRows = (rest, ...params) => all(
  `SELECT o.*, d.account_name AS dealer_name, d.group_name, d.city, s.vehicle_or_transporter AS transporter, s.vehicle_no, s.dispatched_at, s.delivered_at, s.proof_of_delivery,
     (SELECT COUNT(*) FROM order_lines l WHERE l.order_id = o.id) AS line_count,
     (SELECT COALESCE(SUM(l.qty), 0) FROM order_lines l WHERE l.order_id = o.id) AS qty,
     (SELECT COUNT(*) FROM order_lines l WHERE l.order_id = o.id AND l.reserved_qty < l.qty) AS short_lines,
     EXISTS (SELECT 1 FROM order_events e WHERE e.order_id = o.id AND ${SHORT_NOTE}) AS stock_checked
   FROM orders o JOIN dealers d ON d.id = o.dealer_id LEFT JOIN shipments s ON s.order_id = o.id ${rest}`, ...params,
).map((o) => ({ ...o, sales_status: salesStatus(o.status), is_new: o.status === 'Placed' && !o.seen, stage: LAST[o.status], shortage: o.status === 'Approved' && o.short_lines > 0 && !!o.stock_checked }));

const addEvent = (orderId, status, app, note, userId) =>
  run('INSERT INTO order_events (order_id, status, app, note, user_id) VALUES (?, ?, ?, ?, ?)', orderId, status, app, note ?? null, userId ?? null);

const setStatus = (orderId, status) =>
  run("UPDATE orders SET status = ?, updated_at = datetime('now') WHERE id = ?", status, orderId);

function loadOrder(id) {
  const order = get(
    `SELECT o.*, d.account_name AS dealer_name, d.group_name, d.state, d.city, d.contact_person, d.phone, d.gstin, d.status AS dealer_status
     FROM orders o JOIN dealers d ON d.id = o.dealer_id WHERE o.id = ?`, id,
  );
  if (!order) notFound('Order');
  order.lines = all(
    `SELECT l.*, i.name AS item_name, pr.brand, pr.title AS range_title,
       (SELECT price FROM pack_prices x WHERE x.item_code = l.item_code AND x.size = l.pack_size) AS list_price
     FROM order_lines l JOIN price_items i ON i.code = l.item_code JOIN product_ranges pr ON pr.id = i.range_id
     WHERE l.order_id = ? ORDER BY l.id`, id,
  ).map((l) => ({ ...l, available: availableFor(l.item_code, l.shade, l.pack_size), amount: l.qty * l.unit_price }));
  order.events = all(
    `SELECT e.*, u.name AS user_name FROM order_events e LEFT JOIN users u ON u.id = e.user_id
     WHERE e.order_id = ? ORDER BY e.id`, id,
  );
  const shipment = get('SELECT * FROM shipments WHERE order_id = ?', id);
  order.shipment = shipment ? { ...shipment, progress: parseJson(shipment.progress, []) } : null;
  order.requirements = all('SELECT * FROM requirements WHERE order_id = ? ORDER BY created_at', id);
  order.fullyReserved = order.lines.every((l) => l.reserved_qty >= l.qty);
  order.shortages = order.lines
    .filter((l) => l.reserved_qty < l.qty)
    .map((l) => ({ lineId: l.id, item_code: l.item_code, shade: l.shade, pack_size: l.pack_size, short: l.qty - l.reserved_qty }));
  order.sales_status = salesStatus(order.status);
  order.stage = LAST[order.status];
  const lastEvent = (status) => order.events.findLast((e) => e.status === status);
  order.log = STAGE_EVENTS.map((e, i) => (i > order.stage ? null : (lastEvent(e) || (e === 'In Transit' && lastEvent('Delivered')))?.created_at ?? null));
  order.approved_by = order.stage >= 2 ? lastEvent('Approved')?.user_name ?? null : null;
  const rejected = order.status === 'Rejected' && lastEvent('Rejected');
  order.rejected = rejected ? { reason: rejected.note, at: rejected.created_at, by: rejected.user_name } : null;
  const checked = order.events.some((e) => !e.status && /^Reserved .*Short:/.test(e.note || ''));
  order.shortage = order.status === 'Approved' && checked && order.shortages.length > 0;
  order.reward = dealerTier(order.dealer_id);
  order.points = Math.floor(order.subtotal / RUPEES_PER_REWARD_POINT); // what it earns when delivered
  return order;
}

function requireStatus(order, allowed, action) {
  if (!allowed.includes(order.status)) {
    throw new HttpError(409, `Cannot ${action} an order that is ${order.status}. Allowed when: ${allowed.join(', ')}`);
  }
}

r.get('/meta', (_req, res) => {
  res.json({ statuses: ORDER_STATUS, paymentModes: PAYMENT_MODES, destinations: DELIVERY_DESTINATIONS, gstRate: GST_RATE });
});

// Sales App notifications, read from the order events.
const NOTIFY = `CASE WHEN ${SHORT_NOTE} THEN 'short' WHEN e.status = 'Placed' AND o.source = 'Sales Office' THEN 'await' WHEN e.status = 'Placed' THEN 'new'
  WHEN e.status IN ('Approved', 'Packed', 'Dispatched', 'Delivered') THEN lower(e.status) END`;
r.get('/notifications', (_req, res) => {
  res.json(all(`SELECT * FROM (SELECT e.id, e.order_id, e.created_at, e.is_read, e.note, d.account_name AS dealer_name, ${NOTIFY} AS type
    FROM order_events e JOIN orders o ON o.id = e.order_id JOIN dealers d ON d.id = o.dealer_id) WHERE type IS NOT NULL ORDER BY created_at DESC, id DESC LIMIT 60`));
});
r.post('/notifications/read', (req, res) => {
  if (req.body.id) run('UPDATE order_events SET is_read = 1 WHERE id = ?', Number(req.body.id)); else run('UPDATE order_events SET is_read = 1');
  res.json({ ok: true });
});
r.get('/summary', (_req, res) => {
  const count = (where) => get(`SELECT COUNT(*) AS n FROM orders WHERE ${where}`).n;
  res.json({
    fresh: count("status = 'Placed' AND seen = 0"),
    byStatus: Object.fromEntries(Object.entries(SALES_STATUS).map(([k, list]) => [k, count(`status IN (${inList(list)})`)])),
    activeDealers: get("SELECT COUNT(*) AS n FROM dealers WHERE status = 'Active'").n, dealers: get('SELECT COUNT(*) AS n FROM dealers').n,
    recent: orderRows('ORDER BY o.created_at DESC, o.id DESC LIMIT 6'),
  });
});

r.get('/', (req, res) => {
  const { status, stage, dealerId, q, from, to } = req.query;
  const where = [];
  const params = [];
  if (status) { where.push('o.status = ?'); params.push(status); }
  if (dealerId) { where.push('o.dealer_id = ?'); params.push(Number(dealerId)); }
  if (q) { where.push('(o.id LIKE ? OR d.account_name LIKE ? OR d.contact_person LIKE ? OR d.city LIKE ? OR o.source LIKE ?)'); params.push(...Array(5).fill(`%${q}%`)); }
  if (from) { where.push('o.order_date >= ?'); params.push(from); }
  if (to) { where.push('o.order_date <= ?'); params.push(to); }
  // Counts on the status buttons follow the search and dates, but not the chosen status.
  const found = all(`SELECT o.status, COUNT(*) AS n FROM orders o JOIN dealers d ON d.id = o.dealer_id ${where.length ? `WHERE ${where.join(' AND ')}` : ''} GROUP BY o.status`, ...params);
  if (stage) where.push(`o.status IN (${inList(SALES_STATUS[oneOf(stage, Object.keys(SALES_STATUS), 'Status')])})`);
  if (req.query.fresh === '1') where.push("o.status = 'Placed' AND o.seen = 0");
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const base = `FROM orders o JOIN dealers d ON d.id = o.dealer_id ${w}`;
  const sort = orderBy(req.query, {
    id: 'o.id', dealer_name: 'd.account_name', group_name: 'd.group_name', status: 'o.status', payment_mode: 'o.payment_mode', total: 'o.total', created_at: 'o.created_at', order_date: 'o.order_date', source: 'o.source',
    qty: '(SELECT SUM(l.qty) FROM order_lines l WHERE l.order_id = o.id)',
    line_count: '(SELECT COUNT(*) FROM order_lines l WHERE l.order_id = o.id)',
  }, 'o.created_at DESC', 'o.id DESC');
  if (req.query.format === 'csv') {
    const rows = all(`SELECT o.*, d.account_name AS dealer_name, d.group_name ${base} ORDER BY ${sort}`, ...params);
    res.type('text/csv').attachment('orders.csv').send(toCsv(rows, [
      { label: 'Order ID', key: 'id' }, { label: 'Order date', key: 'order_date' }, { label: 'Source', key: 'source' }, { label: 'Dealer', key: 'dealer_name' }, { label: 'Salesperson', key: 'group_name' },
      { label: 'Status', value: (o) => salesStatus(o.status) }, { label: 'Step', key: 'status' }, { label: 'Payment', value: (o) => o.payment_terms || o.payment_mode }, { label: 'Subtotal', key: 'subtotal' },
      { label: 'GST', key: 'gst' }, { label: 'Total', key: 'total' }, { label: 'Placed', key: 'created_at' },
    ]));
    return;
  }
  const { limit, offset, page, pageSize } = paging(req.query);
  const total = get(`SELECT COUNT(*) AS n ${base}`, ...params).n;
  const rows = orderRows(`${w} ORDER BY ${sort} LIMIT ? OFFSET ?`, ...params, limit, offset);
  const counts = Object.fromEntries(all('SELECT status, COUNT(*) AS n FROM orders GROUP BY status').map((x) => [x.status, x.n]));
  const stages = Object.fromEntries(Object.entries(SALES_STATUS).map(([k, list]) => [k, found.filter((x) => list.includes(x.status)).reduce((n, x) => n + x.n, 0)]));
  res.json({ rows, total, page, pageSize, counts, stages });
});

r.get('/:id', (req, res) => res.json(loadOrder(req.params.id)));

// Opening a new order takes away its NEW mark and reads its notification.
r.post('/:id/seen', (req, res) => {
  run('UPDATE orders SET seen = 1 WHERE id = ?', req.params.id);
  run("UPDATE order_events SET is_read = 1 WHERE order_id = ? AND status = 'Placed'", req.params.id);
  res.json({ ok: true });
});

const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const todayIST = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

// Record an order for a dealer. Existing dealer orders arrive on WhatsApp (ERP deck, Scope);
// in the target flow the Dealer App submits orders to this same endpoint. Orders from the Sales office may change a
// price, and carry the dates and payment terms of the Sales App's form.
r.post('/', (req, res) => {
  requireFields(req.body, ['dealerId', 'lines']);
  const { dealerId, lines, paymentMode, deliveryAddress, notes, app } = req.body;
  const dealer = get('SELECT * FROM dealers WHERE id = ?', Number(dealerId));
  if (!dealer) notFound('Dealer');
  if (!Array.isArray(lines) || !lines.length) throw new HttpError(400, 'Add at least one product line');
  if (paymentMode) oneOf(paymentMode, PAYMENT_MODES, 'Payment mode');
  const office = !!app && app !== APPS.DEALER;
  if (office && dealer.status !== 'Active') throw new HttpError(409, `${dealer.account_name} is not active`);
  const orderDate = (office && req.body.orderDate) || todayIST();
  const expected = (office && req.body.expectedDate) || null;
  if (!isDay(orderDate) || (expected && !isDay(expected))) throw new HttpError(400, 'Enter a valid date');
  if (expected && expected < orderDate) throw new HttpError(400, 'Expected delivery must be on or after the order date');

  const id = tx(() => {
    const orderId = nextId('order', 'ORD');
    let subtotal = 0;
    const priced = lines.map((l) => {
      const qty = Math.round(Number(l.qty));
      if (!(qty > 0)) throw new HttpError(400, 'Quantity must be at least 1');
      const price = get('SELECT price FROM pack_prices WHERE item_code = ? AND size = ?', l.itemCode, l.packSize);
      if (!price) throw new HttpError(400, `No price for ${l.itemCode} in pack ${l.packSize}`);
      const unitPrice = office && l.unitPrice !== undefined ? Number(l.unitPrice) : price.price;
      if (!(unitPrice > 0)) throw new HttpError(400, 'Enter a price');
      subtotal += qty * unitPrice;
      return { ...l, qty, unitPrice };
    });
    const gst = Math.round(subtotal * GST_RATE * 100) / 100;
    run(
      `INSERT INTO orders (id, dealer_id, status, payment_mode, delivery_address, subtotal, gst, total, notes, source, order_date, expected_date, payment_terms, seen)
       VALUES (?, ?, 'Placed', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      orderId, dealer.id, paymentMode ?? null, deliveryAddress || dealer.delivery_address || dealer.address || null, subtotal, gst, subtotal + gst, notes ?? null,
      office ? 'Sales Office' : 'Dealer App', orderDate, expected, (office && req.body.paymentTerms) || null, office ? 1 : 0,
    );
    for (const l of priced) {
      run(
        'INSERT INTO order_lines (order_id, item_code, shade, pack_size, qty, unit_price) VALUES (?, ?, ?, ?, ?, ?)',
        orderId, l.itemCode, l.shade || '', l.packSize, l.qty, l.unitPrice,
      );
    }
    addEvent(orderId, 'Placed', app || APPS.DEALER, 'Order recorded in ERP', req.user.id);
    audit(req.user, 'Order placed', 'order', orderId, { dealer: dealer.account_name, total: subtotal + gst });
    return orderId;
  });
  res.status(201).json(loadOrder(id));
});

// Sales approval: approve, hold, request changes or reject (ERP deck, Sales App).
// The Super Admin can act here too, but approval by the Super Admin is not mandatory.
r.post('/:id/decision', (req, res) => {
  const order = loadOrder(req.params.id);
  const map = { approve: 'Approved', hold: 'On Hold', request_changes: 'Changes Requested', reject: 'Rejected' };
  const status = map[req.body.decision];
  if (!status) throw new HttpError(400, 'decision must be approve, hold, request_changes or reject');
  requireStatus(order, ['Placed', 'On Hold', 'Changes Requested'], 'change the approval of');
  if (status !== 'Approved' && !req.body.note) throw new HttpError(400, 'Add a note for the dealer');
  tx(() => {
    setStatus(order.id, status);
    run('UPDATE orders SET seen = 1 WHERE id = ?', order.id);
    if (status === 'Approved' && req.body.note) run('UPDATE orders SET sales_remarks = ? WHERE id = ?', req.body.note, order.id);
    addEvent(order.id, status, APPS.SALES, status === 'Approved' ? `Approved and forwarded to ${APPS.INVENTORY}${req.body.note ? ` · ${req.body.note}` : ''}` : req.body.note, req.user.id);
    audit(req.user, `Order ${status.toLowerCase()}`, 'order', order.id, req.body.note);
  });
  res.json(loadOrder(order.id));
});

// Inventory App: check availability and reserve stock.
r.post('/:id/reserve', (req, res) => {
  const order = loadOrder(req.params.id);
  requireStatus(order, ['Approved'], 'reserve stock for');
  tx(() => {
    let reserved = 0;
    for (const line of order.lines) reserved += reserveLine(line, req.user.id);
    const after = loadOrder(order.id);
    if (after.fullyReserved) {
      setStatus(order.id, 'Reserved');
      addEvent(order.id, 'Reserved', APPS.INVENTORY, 'All lines reserved', req.user.id);
    } else {
      addEvent(order.id, null, APPS.INVENTORY,
        `Reserved ${reserved} packs. Short: ${after.shortages.map((s) => `${s.item_code} ${s.shade} ${s.pack_size} × ${s.short}`).join(', ')}`, req.user.id);
    }
    audit(req.user, 'Stock reserved', 'order', order.id, { reserved });
  });
  res.json(loadOrder(order.id));
});

// Shortage handling: request finished goods from Plant B (Inventory App → Production App).
r.post('/:id/replenish', (req, res) => {
  const order = loadOrder(req.params.id);
  requireStatus(order, ['Approved'], 'request replenishment for');
  if (!order.shortages.length) throw new HttpError(409, 'Nothing is short on this order');
  const created = tx(() => order.shortages.map((s) => {
    const id = nextId('requirement', 'REQ');
    run(
      `INSERT INTO requirements (id, plant, product_kind, item_code, shade, pack_size, qty, unit, due_date, source, order_id, status)
       VALUES (?, 'B', 'paint', ?, ?, ?, ?, 'packs', ?, 'Inventory App · replenishment order', ?, 'New')`,
      id, s.item_code, s.shade || '', s.pack_size, s.short, req.body.dueDate ?? null, order.id,
    );
    addEvent(order.id, null, APPS.INVENTORY, `Requested ${s.short} × ${s.item_code} ${s.shade} ${s.pack_size} from Plant B (${id})`, req.user.id);
    audit(req.user, 'Replenishment requested', 'requirement', id, { order: order.id, ...s });
    return id;
  }));
  res.json({ order: loadOrder(order.id), requirements: created });
});

r.post('/:id/pack', (req, res) => {
  const order = loadOrder(req.params.id);
  requireStatus(order, ['Reserved'], 'pack');
  tx(() => {
    setStatus(order.id, 'Packed');
    addEvent(order.id, 'Packed', APPS.INVENTORY, req.body.note || 'Picked, packed and labelled', req.user.id);
    audit(req.user, 'Order packed', 'order', order.id);
  });
  res.json(loadOrder(order.id));
});

// Logistics: assign transport, dispatch documents, post stock and order update.
r.post('/:id/dispatch', (req, res) => {
  const order = loadOrder(req.params.id);
  requireStatus(order, ['Packed'], 'dispatch');
  requireFields(req.body, ['vehicleOrTransporter', 'invoiceNo', 'destinationType']);
  oneOf(req.body.destinationType, DELIVERY_DESTINATIONS, 'Destination');
  tx(() => {
    issueReservedStock(order.id, req.user.id);
    run(
      `INSERT INTO shipments (order_id, vehicle_or_transporter, vehicle_no, invoice_no, shipment_ref, destination_type, destination, dispatched_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(order_id) DO UPDATE SET vehicle_or_transporter = excluded.vehicle_or_transporter, vehicle_no = excluded.vehicle_no, invoice_no = excluded.invoice_no,
         shipment_ref = excluded.shipment_ref, destination_type = excluded.destination_type, destination = excluded.destination,
         dispatched_at = excluded.dispatched_at`,
      order.id, req.body.vehicleOrTransporter, req.body.vehicleNo || null, req.body.invoiceNo, req.body.shipmentRef ?? null,
      req.body.destinationType, req.body.destination || order.delivery_address || null,
    );
    setStatus(order.id, 'Dispatched');
    addEvent(order.id, 'Dispatched', APPS.INVENTORY, `Handed over to ${req.body.vehicleOrTransporter} · Invoice ${req.body.invoiceNo}`, req.user.id);
    audit(req.user, 'Order dispatched', 'order', order.id, req.body);
  });
  res.json(loadOrder(order.id));
});

// Track in transit: record shipment progress.
r.post('/:id/transit', (req, res) => {
  const order = loadOrder(req.params.id);
  requireStatus(order, ['Dispatched', 'In Transit'], 'update transit for');
  requireFields(req.body, ['note']);
  tx(() => {
    const progress = [...(order.shipment?.progress ?? []), { at: new Date().toISOString(), note: req.body.note }];
    run('UPDATE shipments SET progress = ? WHERE order_id = ?', JSON.stringify(progress), order.id);
    setStatus(order.id, 'In Transit');
    addEvent(order.id, 'In Transit', APPS.INVENTORY, req.body.note, req.user.id);
    audit(req.user, 'Shipment progress', 'order', order.id, req.body.note);
  });
  res.json(loadOrder(order.id));
});

// Deliver to destination and record proof (destination receipt confirmation).
r.post('/:id/deliver', (req, res) => {
  const order = loadOrder(req.params.id);
  requireStatus(order, ['Dispatched', 'In Transit'], 'mark delivered');
  requireFields(req.body, ['proofOfDelivery']);
  tx(() => {
    run("UPDATE shipments SET delivered_at = datetime('now'), proof_of_delivery = ? WHERE order_id = ?", req.body.proofOfDelivery, order.id);
    setStatus(order.id, 'Delivered');
    addEvent(order.id, 'Delivered', APPS.INVENTORY, `Proof: ${req.body.proofOfDelivery}`, req.user.id);
    audit(req.user, 'Order delivered', 'order', order.id, req.body.proofOfDelivery);
  });
  res.json(loadOrder(order.id));
});

// Close order: update ERP, Sales App and Dealer App.
r.post('/:id/close', (req, res) => {
  const order = loadOrder(req.params.id);
  requireStatus(order, ['Delivered'], 'close');
  tx(() => {
    setStatus(order.id, 'Closed');
    addEvent(order.id, 'Closed', APPS.ERP, req.body.note || 'Order closed', req.user.id);
    audit(req.user, 'Order closed', 'order', order.id);
  });
  res.json(loadOrder(order.id));
});

// Release reservations, e.g. when an approved order is put back on hold.
r.post('/:id/release', (req, res) => {
  const order = loadOrder(req.params.id);
  requireStatus(order, ['Approved', 'Reserved'], 'release stock for');
  requireFields(req.body, ['note']);
  tx(() => {
    releaseOrderReservations(order.id, req.user.id);
    setStatus(order.id, 'On Hold');
    addEvent(order.id, 'On Hold', APPS.ERP, `Reserved stock released · ${req.body.note}`, req.user.id);
    audit(req.user, 'Reservation released', 'order', order.id, req.body.note);
  });
  res.json(loadOrder(order.id));
});

r.post('/:id/note', (req, res) => {
  const order = loadOrder(req.params.id);
  requireFields(req.body, ['note']);
  addEvent(order.id, null, APPS.ERP, req.body.note, req.user.id);
  audit(req.user, 'Order note', 'order', order.id, req.body.note);
  res.json(loadOrder(order.id));
});

export default r;
