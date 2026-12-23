import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { Field, Note } from '../components/ui.jsx';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try { await api.post('/auth/forgot-password', { email }); setSent(true); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  return (
    <div className="login-wrap">
      <form className="login-card stack" onSubmit={submit}>
        <div>
          <div className="brand-mark">D</div>
          <h1>Forgot password</h1>
          <p className="muted">Enter your Super Admin email to get a link to set a new password.</p>
        </div>
        {sent ? (
          <Note tone="ok">If {email} is a Super Admin account, a reset link is on its way. It works for 30 minutes.</Note>
        ) : (
          <>
            <Field label="Email"><input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></Field>
            {error && <Note tone="error">{error}</Note>}
            <button className="btn btn-primary" type="submit" disabled={busy} style={{ width: '100%' }}>{busy ? 'Sending…' : 'Send reset link'}</button>
          </>
        )}
        <Link className="small" to="/">Back to sign in</Link>
      </form>
    </div>
  );
}
