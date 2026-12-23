import { Router } from '../express.js';
import { all, get, getSetting } from '../lib/db.js';
import { orderBy, paging, toCsv } from '../lib/http.js';
import { APPS, OPEN_DECISIONS, PLANTS, WAREHOUSE, ROLES } from '../lib/constants.js';

const r = Router();

r.get('/meta', (_req, res) => {
  res.json({ company: getSetting('company', 'Drona Industries Pvt. Ltd'), apps: APPS, plants: Object.values(PLANTS), warehouse: WAREHOUSE, roles: ROLES });
});

// Items the documents leave "to confirm" with the client.
r.get('/open-decisions', (_req, res) => res.json(OPEN_DECISIONS));

r.get('/audit', (req, res) => {
  const where = []; const params = [];
  if (req.query.entity) { where.push('a.entity = ?'); params.push(req.query.entity); }
  if (req.query.userId) { where.push('a.user_id = ?'); params.push(Number(req.query.userId)); }
  if (req.query.app) { where.push('a.app = ?'); params.push(req.query.app); }
  if (req.query.q) { where.push('(a.action LIKE ? OR a.entity_id LIKE ? OR a.details LIKE ?)'); params.push(...Array(3).fill(`%${req.query.q}%`)); }
  if (req.query.from) { where.push('date(a.created_at) >= date(?)'); params.push(req.query.from); }
  if (req.query.to) { where.push('date(a.created_at) <= date(?)'); params.push(req.query.to); }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const sort = orderBy(req.query, { created_at: 'a.created_at', user_name: 'u.name', app: 'a.app', action: 'a.action', entity: 'a.entity' }, 'a.id DESC', 'a.id DESC');
  const sql = `SELECT a.*, u.name AS user_name FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ${w} ORDER BY ${sort}`;
  if (req.query.format === 'csv') {
    res.type('text/csv').attachment('audit-log.csv').send(toCsv(all(sql, ...params), [
      { label: 'When (UTC)', key: 'created_at' }, { label: 'User', key: 'user_name' }, { label: 'App', key: 'app' },
      { label: 'Action', key: 'action' }, { label: 'Record', key: 'entity' }, { label: 'ID', key: 'entity_id' }, { label: 'Details', key: 'details' },
    ]));
    return;
  }
  const { limit, offset, page, pageSize } = paging(req.query);
  res.json({
    rows: all(`${sql} LIMIT ? OFFSET ?`, ...params, limit, offset),
    total: get(`SELECT COUNT(*) AS n FROM audit_log a ${w}`, ...params).n,
    page, pageSize,
    entities: all('SELECT DISTINCT entity FROM audit_log WHERE entity IS NOT NULL ORDER BY entity').map((x) => x.entity),
  });
});

export default r;
