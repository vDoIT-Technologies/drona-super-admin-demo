import { get, run } from './db.js';
import { HttpError } from './http.js';

// Demo only: passwords are neither checked nor stored.
export const hashPassword = () => 'demo';
export const verifyPassword = () => true;

export function createSession(userId) {
  const token = crypto.randomUUID();
  const expires = new Date(Date.now() + 30 * 864e5).toISOString();
  run('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)', token, userId, expires);
  return { token, expires };
}

export const destroySession = (token) => run('DELETE FROM sessions WHERE token = ?', token);

export const publicUser = (u) => u && ({
  id: u.id, empId: u.emp_id, name: u.name, email: u.email, phone: u.phone, role: u.role,
  location: u.location || null, plants: JSON.parse(u.plants || '[]'), active: !!u.active, createdAt: u.created_at,
});

// The signed-in user's own record. The photo is left out of publicUser to keep user lists small.
export const ownProfile = (u) => ({ ...publicUser(u), avatar: u.avatar || null });

// Every request to the admin API needs a valid session token.
export function requireAuth(req, _res, next) {
  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new HttpError(401, 'Sign in required');
  const row = get(
    `SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`, token,
  );
  if (!row || row.expires_at < new Date().toISOString()) throw new HttpError(401, 'Session expired. Sign in again.');
  if (!row.active) throw new HttpError(403, 'This account is disabled');
  req.user = row;
  req.token = token;
  next();
}

// The admin panel is for the Super Admin only.
export function requireSuperAdmin(req, _res, next) {
  if (req.user?.role !== 'SUPER_ADMIN') throw new HttpError(403, 'Only the Super Admin can use the admin panel');
  next();
}
