import { run } from './db.js';
import { APPS } from './constants.js';

// Every change made through the API is written to the audit log
// ("Role-based action permissions, audit logs" — ERP deck, Central ERP).
export function audit(user, action, entity, entityId, details = null, app = APPS.ERP) {
  run(
    'INSERT INTO audit_log (user_id, app, action, entity, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)',
    user?.id ?? null, app, action, entity, entityId == null ? null : String(entityId),
    details == null ? null : (typeof details === 'string' ? details : JSON.stringify(details)),
  );
}
