import { Router } from '../express.js';
import { all, get, run, tx } from '../lib/db.js';
import { HttpError, notFound, orderBy, paging, requireFields, toCsv } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { APPS, DEALER_STATUS, DEFAULT_DEALER_CREDIT_LIMIT } from '../lib/constants.js';
import { dealerTier } from './rewards.js';

const r = Router();
export const FYS = ['23-24', '24-25', '25-26'];

const groupNames = () => all("SELECT DISTINCT group_name AS g FROM dealers WHERE group_name IS NOT NULL AND group_name <> '' ORDER BY g").map((x) => x.g);

// The sales analysis sheet has salesperson names in the State column for some dealers.
const stateNeedsCorrection = (state, groups) => !state || groups.some((g) => g.toUpperCase() === String(state).toUpperCase());

const SALES_COLS = `
  (SELECT nett_sale_amt FROM dealer_sales_history h WHERE h.dealer_id = d.id AND h.fy = '23-24') AS fy_23_24,
  (SELECT nett_sale_amt FROM dealer_sales_history h WHERE h.dealer_id = d.id AND h.fy = '24-25') AS fy_24_25,
  (SELECT nett_sale_amt FROM dealer_sales_history h WHERE h.dealer_id = d.id AND h.fy = '25-26') AS fy_25_26,
  (SELECT COALESCE(SUM(nett_sale_amt), 0) FROM dealer_sales_history h WHERE h.dealer_id = d.id) AS total_sales,
  (SELECT COUNT(*) FROM orders o WHERE o.dealer_id = d.id) AS order_count`;

r.get('/meta', (_req, res) => {
  res.json({
    statuses: DEALER_STATUS,
    groupNames: groupNames(),
    states: all("SELECT DISTINCT state FROM dealers WHERE state IS NOT NULL AND state <> '' ORDER BY state").map((x) => x.state),
    defaultCreditLimit: DEFAULT_DEALER_CREDIT_LIMIT,
  });
});

r.get('/', (req, res) => {
  const { q, state, group, status, cat, needsFix } = req.query;
  const where = [];
  const params = [];
  if (q) { where.push('(d.account_name LIKE ? OR d.city LIKE ? OR d.phone LIKE ?)'); params.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  if (state) { where.push('d.state = ?'); params.push(state); }
  if (group) { where.push('d.group_name = ?'); params.push(group); }
  if (status) { where.push('d.status = ?'); params.push(status); }
  if (cat) { where.push('d.cat = ?'); params.push(cat); }
  const groups = groupNames();
  if (needsFix === '1') {
    where.push(`(d.state IS NULL OR d.state = '' OR UPPER(d.state) IN (${groups.map(() => '?').join(',') || "''"}))`);
    params.push(...groups.map((g) => g.toUpperCase()));
  }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const sort = orderBy(req.query, {
    account_name: 'd.account_name', state: 'd.state', group_name: 'd.group_name', status: 'd.status',
    fy_23_24: 'fy_23_24', fy_24_25: 'fy_24_25', fy_25_26: 'fy_25_26', total_sales: 'total_sales', order_count: 'order_count',
  }, 'total_sales DESC, d.id', 'd.id');
  if (req.query.format === 'csv') {
    const rows = all(`SELECT d.*, ${SALES_COLS} FROM dealers d ${w} ORDER BY ${sort}`, ...params);
    res.type('text/csv').attachment('dealers.csv').send(toCsv(rows, [
      { label: 'Account Name', key: 'account_name' }, { label: 'City', key: 'city' }, { label: 'State', key: 'state' },
      { label: 'Salesperson', key: 'group_name' }, { label: 'CAT', key: 'cat' }, { label: 'Status', key: 'status' },
      { label: 'Nett Sale Amt 23-24', key: 'fy_23_24' }, { label: 'Nett Sale Amt 24-25', key: 'fy_24_25' },
      { label: 'Nett Sale Amt 25-26', key: 'fy_25_26' }, { label: 'TOTAL SALES', key: 'total_sales' },
    ]));
    return;
  }
  const { limit, offset, page, pageSize } = paging(req.query);
  const total = get(`SELECT COUNT(*) AS n FROM dealers d ${w}`, ...params).n;
  const rows = all(`SELECT d.*, ${SALES_COLS} FROM dealers d ${w} ORDER BY ${sort} LIMIT ? OFFSET ?`, ...params, limit, offset)
    .map((d) => ({ ...d, stateNeedsCorrection: stateNeedsCorrection(d.state, groups) }));
  const counts = Object.fromEntries(all('SELECT status, COUNT(*) AS n FROM dealers GROUP BY status').map((x) => [x.status, x.n]));
  res.json({ rows, total, page, pageSize, counts });
});

function loadDealer(id) {
  const d = get(`SELECT d.*, ${SALES_COLS} FROM dealers d WHERE d.id = ?`, Number(id));
  if (!d) notFound('Dealer');
  d.stateNeedsCorrection = stateNeedsCorrection(d.state, groupNames());
  d.salesHistory = all('SELECT fy, nett_sale_amt FROM dealer_sales_history WHERE dealer_id = ? ORDER BY fy', d.id);
  d.orders = all('SELECT id, status, total, payment_mode, created_at FROM orders WHERE dealer_id = ? ORDER BY created_at DESC LIMIT 50', d.id);
  d.reward = dealerTier(d.id);
  d.claims = all(
    `SELECT c.*, b.name AS benefit_name, b.type, b.tier_id FROM reward_claims c JOIN reward_benefits b ON b.id = c.benefit_id
     WHERE c.dealer_id = ? ORDER BY c.requested_at DESC`, d.id,
  );
  d.creditUsed = get(
    `SELECT COALESCE(SUM(total), 0) AS v FROM orders WHERE dealer_id = ? AND payment_mode = 'Dealer credit'
     AND status NOT IN ('Rejected', 'Closed')`, d.id,
  ).v;
  d.createdByName = d.created_by ? get('SELECT name FROM users WHERE id = ?', d.created_by)?.name : null;
  return d;
}

r.get('/:id', (req, res) => res.json(loadDealer(req.params.id)));

const FIELDS = ['account_name', 'contact_person', 'phone', 'email', 'address', 'city', 'state', 'group_name', 'cat', 'gstin', 'credit_limit'];
const bodyToRow = (b) => ({
  account_name: b.accountName, contact_person: b.contactPerson, phone: b.phone, email: b.email, address: b.address,
  city: b.city, state: b.state, group_name: b.groupName, cat: b.cat, gstin: b.gstin,
  credit_limit: b.creditLimit === '' || b.creditLimit == null ? null : Number(b.creditLimit),
});

// Sales App: Create dealer — record dealer details.
r.post('/', (req, res) => {
  requireFields(req.body, ['accountName']);
  const row = bodyToRow(req.body);
  const id = tx(() => {
    const result = run(
      `INSERT INTO dealers (${FIELDS.join(', ')}, status, created_by) VALUES (${FIELDS.map(() => '?').join(', ')}, 'Created', ?)`,
      ...FIELDS.map((f) => row[f] ?? null), req.user.id,
    );
    audit(req.user, 'Dealer created', 'dealer', result.lastInsertRowid, row, APPS.SALES);
    return Number(result.lastInsertRowid);
  });
  res.status(201).json(loadDealer(id));
});

r.patch('/:id', (req, res) => {
  const d = loadDealer(req.params.id);
  const row = bodyToRow(req.body);
  const sets = FIELDS.filter((f) => row[f] !== undefined);
  if (!sets.length) throw new HttpError(400, 'Nothing to update');
  tx(() => {
    run(`UPDATE dealers SET ${sets.map((f) => `${f} = ?`).join(', ')} WHERE id = ?`, ...sets.map((f) => row[f]), d.id);
    audit(req.user, 'Dealer updated', 'dealer', d.id, Object.fromEntries(sets.map((f) => [f, row[f]])));
  });
  res.json(loadDealer(d.id));
});

// Onboarding steps: Review account → Activate access (enable Dealer App account).
const transitions = {
  review: { from: ['Created'], to: 'Reviewed', col: 'reviewed_at', label: 'Dealer account reviewed' },
  activate: { from: ['Reviewed', 'Access Disabled'], to: 'Active', col: 'activated_at', label: 'Dealer App access activated' },
  disable: { from: ['Active'], to: 'Access Disabled', col: null, label: 'Dealer App access disabled' },
};
for (const [action, t] of Object.entries(transitions)) {
  r.post(`/:id/${action}`, (req, res) => {
    const d = loadDealer(req.params.id);
    if (!t.from.includes(d.status)) throw new HttpError(409, `A dealer that is ${d.status} cannot be moved to ${t.to}`);
    tx(() => {
      run(`UPDATE dealers SET status = ?${t.col ? `, ${t.col} = datetime('now')` : ''} WHERE id = ?`, t.to, d.id);
      audit(req.user, t.label, 'dealer', d.id, req.body?.note ?? null, APPS.SALES);
    });
    res.json(loadDealer(d.id));
  });
}

export default r;
