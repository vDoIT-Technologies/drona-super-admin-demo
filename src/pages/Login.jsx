import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DEMO } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Field, PasswordInput } from '../components/ui.jsx';

export default function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try { await login(email, password); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  return (
    <div className="login-wrap">
      <form className="login-card stack" onSubmit={submit}>
        <div>
          <div className="brand-mark">D</div>
          <h1>Drona ERP</h1>
          <p className="muted">Super Admin sign in</p>
        </div>
        <Field label="Email"><input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></Field>
        <Field label="Password"><PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
        {!DEMO && <Link className="small" to="/forgot-password">Forgot password?</Link>}
        {error && <div className="note note-error">{error}</div>}
        <button className="btn btn-primary" type="submit" disabled={busy} style={{ width: '100%' }}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="muted small">{DEMO ? 'Demo: any email and password will sign you in. All data is made up.' : 'Staff in the Purchase, Sales, Production and Inventory apps, and dealers, sign in to their own apps.'}</p>
      </form>
    </div>
  );
}
