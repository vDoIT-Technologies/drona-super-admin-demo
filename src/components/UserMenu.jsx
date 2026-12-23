import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { RotateCcw } from 'lucide-react';
import { DEMO, resetDemo } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ChevronIcon, LogoutIcon, UserIcon } from './icons.jsx';

// The user's photo, or the default person image when there is none.
export function Avatar({ src, large }) {
  return (
    <span className={`avatar${large ? ' avatar-lg' : ''}`}>
      {src ? <img src={src} alt="" /> : <UserIcon size={large ? 52 : 18} />}
    </span>
  );
}

export default function UserMenu() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const box = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const signOut = async () => {
    setOpen(false);
    await logout();
    navigate('/', { replace: true });
  };

  return (
    <div className="user-menu" ref={box}>
      <button type="button" className="user-chip" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`Account menu for ${user?.name}`}>
        <Avatar src={user?.avatar} />
        <span className="user-name">{user?.name}</span>
        <ChevronIcon />
      </button>
      {open && (
        <div className="user-dropdown">
          <div className="user-dropdown-label">Super Admin</div>
          <Link to="/profile" className="user-dropdown-item" onClick={() => setOpen(false)}><UserIcon /> Profile</Link>
          {DEMO && <button type="button" className="user-dropdown-item" onClick={resetDemo}><RotateCcw size={16} aria-hidden="true" /> Reset demo data</button>}
          <button type="button" className="user-dropdown-item red-text" onClick={signOut}><LogoutIcon /> Logout</button>
        </div>
      )}
    </div>
  );
}
