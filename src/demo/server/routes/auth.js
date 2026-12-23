import { Router } from '../express.js';
import { get, run, tx } from '../lib/db.js';
import { HttpError, requireFields } from '../lib/http.js';
import { createSession, destroySession, ownProfile, requireAuth } from '../lib/auth.js';
import { audit } from '../lib/audit.js';

const r = Router();

// "amit.yadav@x.com" signs in as "Amit Yadav".
const nameFrom = (email) => email.split('@')[0].split(/[^\p{L}]+/u).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') || 'Demo User';

// Demo only: any email and password signs in as the Super Admin, under the name taken from the email.
r.post('/login', (req, res) => {
  requireFields(req.body, ['email', 'password']);
  const email = String(req.body.email).trim().toLowerCase();
  const admin = get("SELECT * FROM users WHERE role = 'SUPER_ADMIN' ORDER BY id");
  const taken = get('SELECT 1 FROM users WHERE email = ? AND id <> ?', email, admin.id);
  if (!taken && email !== admin.email) run('UPDATE users SET name = ?, email = ? WHERE id = ?', nameFrom(email), email, admin.id);
  const user = get('SELECT * FROM users WHERE id = ?', admin.id);
  const session = createSession(user.id);
  audit(user, 'Signed in', 'user', user.id);
  res.json({ ...session, user: ownProfile(user) });
});

r.get('/me', requireAuth, (req, res) => res.json(ownProfile(get('SELECT * FROM users WHERE id = ?', req.user.id))));

// My Profile: name, sign-in email, phone and photo (a small JPEG data URL, or null to remove it).
r.patch('/me', requireAuth, (req, res) => {
  const u = get('SELECT * FROM users WHERE id = ?', req.user.id);
  const text = (key, current) => (req.body?.[key] === undefined ? current : String(req.body[key] ?? '').trim());
  const name = text('name', u.name);
  const email = text('email', u.email).toLowerCase();
  const phone = text('phone', u.phone) || null;
  const avatar = req.body?.avatar === undefined ? u.avatar : req.body.avatar;
  if (!name || name.length > 100) throw new HttpError(400, 'Enter a name of up to 100 characters');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address');
  if (phone && phone !== u.phone && !/^\+?(?:[ -]?\d){7,15}$/.test(phone)) throw new HttpError(400, 'Enter a valid phone number');
  if (avatar && (typeof avatar !== 'string' || avatar.length > 300000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(avatar))) throw new HttpError(400, 'That photo cannot be used');
  if (get('SELECT 1 FROM users WHERE email = ? AND id <> ?', email, u.id)) throw new HttpError(409, 'A user with this email exists');
  tx(() => {
    run('UPDATE users SET name = ?, email = ?, phone = ?, avatar = ? WHERE id = ?', name, email, phone, avatar || null, u.id);
    if (email !== u.email) run('DELETE FROM password_resets WHERE user_id = ?', u.id);
    audit(u, 'Profile updated', 'user', u.id, { name, email, phone, photoChanged: (avatar || null) !== u.avatar });
  });
  res.json(ownProfile(get('SELECT * FROM users WHERE id = ?', u.id)));
});

r.post('/logout', requireAuth, (req, res) => {
  destroySession(req.token);
  res.json({ ok: true });
});

export default r;
