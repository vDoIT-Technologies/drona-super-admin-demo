// SQLite running in the browser, with the same helpers as the backend's db.js.
let db;
export const openDb = (next) => { db = next; db.exec('PRAGMA foreign_keys = ON;'); };
// Exporting resets the connection's settings, so foreign keys are switched on again.
export const exportDb = () => { const bytes = db.export(); db.exec('PRAGMA foreign_keys = ON;'); return bytes; };

function read(sql, params, limit) {
  const statement = db.prepare(sql);
  try {
    statement.bind(params);
    const rows = [];
    while (rows.length < limit && statement.step()) rows.push(statement.getAsObject());
    return rows;
  } finally { statement.free(); }
}
export const all = (sql, ...params) => read(sql, params, Infinity);
export const get = (sql, ...params) => read(sql, params, 1)[0];
export function run(sql, ...params) {
  db.run(sql, params);
  return { changes: db.getRowsModified(), lastInsertRowid: get('SELECT last_insert_rowid() AS id').id };
}

let depth = 0;
export function tx(fn) {
  if (depth > 0) return fn();
  depth++;
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  } finally {
    depth--;
  }
}

export function nextId(name, prefix, width = 4) {
  const row = get('SELECT value FROM counters WHERE name = ?', name);
  const value = (row?.value ?? 0) + 1;
  run('INSERT INTO counters (name, value) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value', name, value);
  return `${prefix}-${String(value).padStart(width, '0')}`;
}

export const getSetting = (key, fallback = null) => {
  const row = get('SELECT value FROM settings WHERE key = ?', key);
  return row ? JSON.parse(row.value) : fallback;
};
export const setSetting = (key, value) =>
  run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value));

export const parseJson = (value, fallback) => {
  try { return value ? JSON.parse(value) : fallback; } catch { return fallback; }
};
