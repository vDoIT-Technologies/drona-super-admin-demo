export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const fail = (status, message) => { throw new HttpError(status, message); };
export const notFound = (what) => { throw new HttpError(404, `${what} not found`); };

export function requireFields(body, fields) {
  const missing = fields.filter((f) => body?.[f] === undefined || body?.[f] === null || body?.[f] === '');
  if (missing.length) throw new HttpError(400, `Missing: ${missing.join(', ')}`);
}

export function positiveNumber(value, label) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new HttpError(400, `${label} must be more than 0`);
  return n;
}

export function oneOf(value, allowed, label) {
  if (!allowed.includes(value)) throw new HttpError(400, `${label} must be one of: ${allowed.join(', ')}`);
  return value;
}

// Small helper for list endpoints: ?page=&pageSize=
export function paging(query, max = 200) {
  const pageSize = Math.min(Math.max(Number(query.pageSize) || 50, 1), max);
  const page = Math.max(Number(query.page) || 1, 1);
  return { limit: pageSize, offset: (page - 1) * pageSize, page, pageSize };
}

// ORDER BY for list endpoints: ?sort=&dir=asc|desc. `columns` maps the allowed names to SQL;
// anything else falls back to the default order. `tie` keeps pages stable.
export function orderBy(query, columns, fallback, tie) {
  if (!Object.hasOwn(columns, query.sort ?? '')) return fallback;
  return `${columns[query.sort]} COLLATE NOCASE ${query.dir === 'desc' ? 'DESC' : 'ASC'} NULLS LAST, ${tie}`;
}

export function toCsv(rows, columns) {
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = columns.map((c) => esc(c.label)).join(',');
  const body = rows.map((r) => columns.map((c) => esc(typeof c.value === 'function' ? c.value(r) : r[c.key])).join(','));
  return [head, ...body].join('\n');
}
