import { Router } from '../express.js';
import { all, get, run, tx } from '../lib/db.js';
import { HttpError, notFound, requireFields, oneOf } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { hashPassword, publicUser } from '../lib/auth.js';
import { APPS, ROLES, PLANTS, } from '../lib/constants.js';
import { dealerTier } from './rewards.js';

const r = Router();
const PLANT_ROLES = ['PLANT_MANAGER', 'PRODUCTION_MANAGER', 'OPERATOR', 'QUALITY_CONTROL'];

// Dealers who have been given Dealer App access. They are rows of `dealers`, not `users`, so they have no role to assign
// and are listed here for reading only; their details are edited through /dealers.
function dealerUsers(q) {
  const params = q ? Array(4).fill(`%${q}%`) : [];
  return all(
    `SELECT d.*, (SELECT COALESCE(SUM(nett_sale_amt), 0) FROM dealer_sales_history h WHERE h.dealer_id = d.id) AS sheet_sales,
       (SELECT MAX(created_at) FROM orders o WHERE o.dealer_id = d.id) AS last_order
     FROM dealers d WHERE d.status IN ('Active', 'Access Disabled')
     ${q ? 'AND (d.account_name LIKE ? OR d.contact_person LIKE ? OR d.email LIKE ? OR d.phone LIKE ?)' : ''} ORDER BY d.account_name`, ...params,
  ).map((d) => {
    const { purchases, points, tier } = dealerTier(d.id);
    return {
      id: `dealer-${d.id}`, dealerId: d.id, name: d.account_name, email: d.email, phone: d.phone, contactPerson: d.contact_person,
      role: 'DEALER', roleLabel: 'Dealer', app: APPS.DEALER, plants: [], active: d.status === 'Active', lastActive: d.last_order,
      tier, sales: purchases, sheetSales: d.sheet_sales, points,
    };
  });
}

r.get('/meta', (_req, res) => res.json({ roles: ROLES, plants: Object.values(PLANTS), plantRoles: PLANT_ROLES }));

r.get('/', (req, res) => {
  const dealers = !req.query.role || req.query.role === 'DEALER' ? dealerUsers(req.query.q) : [];
  const where = []; const params = [];
  if (req.query.role) { where.push('role = ?'); params.push(req.query.role); }
  if (req.query.q) { where.push('(name LIKE ? OR email LIKE ? OR emp_id LIKE ?)'); params.push(...Array(3).fill(`%${req.query.q}%`)); }
  const staff = all(`SELECT * FROM users ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY role, name`, ...params).map((u) => ({
    ...publicUser(u), roleLabel: ROLES[u.role]?.label, app: ROLES[u.role]?.app,
    lastActive: get('SELECT MAX(created_at) AS t FROM audit_log WHERE user_id = ?', u.id).t,
  }));
  res.json([...dealers, ...staff]);
});

function validPlants(role, plants) {
  if (!PLANT_ROLES.includes(role)) return [];
  const list = Array.isArray(plants) ? plants : [];
  if (!list.length) throw new HttpError(400, 'Assign at least one plant to production staff');
  list.forEach((p) => oneOf(p, Object.keys(PLANTS), 'Plant'));
  return list;
}

r.post('/', (req, res) => {
  requireFields(req.body, ['name', 'email', 'role', 'password']);
  oneOf(req.body.role, Object.keys(ROLES), 'Role');
  if (String(req.body.password).length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
  const email = String(req.body.email).trim().toLowerCase();
  if (get('SELECT 1 FROM users WHERE email = ?', email)) throw new HttpError(409, 'A user with this email exists');
  if (req.body.empId && get('SELECT 1 FROM users WHERE emp_id = ?', req.body.empId)) throw new HttpError(409, 'This employee ID is in use');
  const plants = validPlants(req.body.role, req.body.plants);
  const id = tx(() => {
    const out = run('INSERT INTO users (emp_id, name, email, phone, role, plants, password_hash) VALUES (?, ?, ?, ?, ?, ?, ?)',
      req.body.empId || null, req.body.name.trim(), email, req.body.phone ?? null, req.body.role, JSON.stringify(plants), hashPassword(req.body.password));
    audit(req.user, 'User created', 'user', out.lastInsertRowid, { name: req.body.name, role: req.body.role, plants });
    return out.lastInsertRowid;
  });
  res.status(201).json(publicUser(get('SELECT * FROM users WHERE id = ?', id)));
});

r.patch('/:id', (req, res) => {
  const u = get('SELECT * FROM users WHERE id = ?', Number(req.params.id));
  if (!u) notFound('User');
  const role = req.body.role ?? u.role;
  oneOf(role, Object.keys(ROLES), 'Role');
  if (u.id === req.user.id && (role !== 'SUPER_ADMIN' || req.body.active === false)) throw new HttpError(409, 'You cannot remove your own Super Admin access');
  const email = req.body.email === undefined ? u.email : String(req.body.email).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address');
  if (get('SELECT 1 FROM users WHERE email = ? AND id <> ?', email, u.id)) throw new HttpError(409, 'A user with this email exists');
  const plants = req.body.plants !== undefined || role !== u.role ? validPlants(role, req.body.plants ?? JSON.parse(u.plants)) : JSON.parse(u.plants);
  tx(() => {
    run('UPDATE users SET name = ?, email = ?, location = ?, phone = ?, emp_id = ?, role = ?, plants = ?, active = ? WHERE id = ?',
      req.body.name ?? u.name, email, req.body.location === undefined ? u.location : (String(req.body.location ?? '').trim() || null), req.body.phone ?? u.phone, req.body.empId ?? u.emp_id, role, JSON.stringify(plants),
      req.body.active === undefined ? u.active : (req.body.active ? 1 : 0), u.id);
    if (email !== u.email) run('DELETE FROM password_resets WHERE user_id = ?', u.id);
    if (req.body.active === false) run('DELETE FROM sessions WHERE user_id = ?', u.id);
    audit(req.user, 'User updated', 'user', u.id, { ...req.body, password: undefined });
  });
  res.json(publicUser(get('SELECT * FROM users WHERE id = ?', u.id)));
});

r.post('/:id/password', (req, res) => {
  const u = get('SELECT * FROM users WHERE id = ?', Number(req.params.id));
  if (!u) notFound('User');
  if (String(req.body.password || '').length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
  tx(() => {
    run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(req.body.password), u.id);
    run('DELETE FROM sessions WHERE user_id = ? AND token <> ?', u.id, req.token);
    audit(req.user, 'Password reset', 'user', u.id);
  });
  res.json({ ok: true });
});

export default r;
