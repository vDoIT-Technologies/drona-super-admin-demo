import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Field, Note, PasswordInput, useToast } from '../components/ui.jsx';

export default function ResetPassword() {
  const { user, logout } = useAuth();
  const [params] = useSearchParams();
  const token = params.get('token');
  const navigate = useNavigate();
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (password !== confirm) { setError('The passwords do not match'); return; }
    setBusy(true);
    setError(null);
    try {
      await api.post('/auth/reset-password', { token, password });
      if (user) await logout();
      toast('Password changed. Sign in with your new password.');
      navigate('/', { replace: true });
    } catch (err) { setError(err.message); setBusy(false); }
  };

  return (
    <div className="login-wrap">
      <form className="login-card stack" onSubmit={submit}>
        <div>
          <div className="brand-mark">D</div>
          <h1>Reset password</h1>
          <p className="muted">Choose a new password for your account.</p>
        </div>
        {token ? (
          <>
            <Field label="New password" hint="At least 8 characters"><PasswordInput autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus /></Field>
            <Field label="Confirm new password"><PasswordInput autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required /></Field>
            {error && <Note tone="error">{error}</Note>}
            <button className="btn btn-primary" type="submit" disabled={busy} style={{ width: '100%' }}>{busy ? 'Saving…' : 'Set new password'}</button>
          </>
        ) : <Note tone="error">This reset link is incomplete. Request a new one.</Note>}
        <div className="row gap"><Link className="small" to="/forgot-password">Request a new link</Link><Link className="small" to="/">Back to sign in</Link></div>
      </form>
    </div>
  );
}
