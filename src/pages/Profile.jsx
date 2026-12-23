import { useRef, useState } from 'react';
import { useAuth } from '../auth.jsx';
import { Button, Card, Field, KeyValues, PageHeader, useAction } from '../components/ui.jsx';
import { CameraIcon, MailIcon, PhoneIcon, ShieldIcon, UserIcon } from '../components/icons.jsx';
import { Avatar } from '../components/UserMenu.jsx';

const PHOTO_PX = 256;
const MAX_UPLOAD = 5 * 1024 * 1024;

// Crops the picture to a centred square and shrinks it, so the stored photo stays small.
async function toPhoto(file) {
  if (file.size > MAX_UPLOAD) throw new Error('That image is over 5 MB. Choose a smaller photo.');
  const image = await createImageBitmap(file).catch(() => { throw new Error('That image could not be read. Try a JPG, PNG or WebP file.'); });
  const side = Math.min(image.width, image.height);
  const canvas = Object.assign(document.createElement('canvas'), { width: PHOTO_PX, height: PHOTO_PX });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, PHOTO_PX, PHOTO_PX);
  ctx.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, PHOTO_PX, PHOTO_PX);
  image.close();
  return canvas.toDataURL('image/jpeg', 0.85);
}

export default function Profile() {
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  return (
    <>
      <PageHeader title="My Profile" crumbs={[{ label: 'Dashboard', to: '/' }, { label: 'My Profile' }]} />
      <div className="profile-grid">
        <PhotoCard user={user} />
        {editing ? <EditCard user={user} onClose={() => setEditing(false)} /> : (
          <Card title="Personal Information" actions={<Button size="sm" onClick={() => setEditing(true)}>Edit</Button>}>
            <KeyValues items={[
              ['Name', <span className="profile-value"><UserIcon />{user.name}</span>],
              ['Phone Number', <span className="profile-value"><PhoneIcon />{user.phone || '—'}</span>],
              ['Email Address', <span className="profile-value"><MailIcon />{user.email}<span className="chip">Sign-in ID</span></span>],
              ['Role', <span className="profile-value"><ShieldIcon />Super Admin</span>],
            ]} />
          </Card>
        )}
      </div>
    </>
  );
}

function PhotoCard({ user }) {
  const { updateProfile } = useAuth();
  const [run, busy] = useAction();
  const input = useRef(null);
  const pick = (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so picking the same file again still works
    if (file) run(async () => updateProfile({ avatar: await toPhoto(file) }), 'Profile photo updated');
  };
  return (
    <Card title="Profile Photo">
      <div className="profile-photo">
        <div className="photo-frame">
          <Avatar src={user.avatar} large />
          <button type="button" className="photo-btn" disabled={busy} onClick={() => input.current.click()} aria-label="Change profile photo" title="Change photo"><CameraIcon /></button>
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pick} />
        </div>
        {user.avatar
          ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => updateProfile({ avatar: null }), 'Profile photo removed')}>Remove photo</Button>
          : <span className="muted small">JPG, PNG or WebP, up to 5 MB</span>}
        <div><strong>{user.name}</strong><div className="muted small">Super Admin</div></div>
      </div>
    </Card>
  );
}

function EditCard({ user, onClose }) {
  const { updateProfile } = useAuth();
  const [f, setF] = useState({ name: user.name, phone: user.phone || '', email: user.email });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const [run, busy] = useAction();
  const save = async (e) => {
    e.preventDefault();
    if (await run(() => updateProfile(f), 'Profile updated')) onClose();
  };
  return (
    <form onSubmit={save}>
      <Card title="Personal Information" actions={<><Button size="sm" disabled={busy} onClick={onClose}>Cancel</Button><Button size="sm" variant="primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save Changes'}</Button></>}>
        <div className="stack">
          <div className="grid grid-2">
            <Field label="Name"><input className="input" value={f.name} onChange={set('name')} autoComplete="name" maxLength={100} required autoFocus /></Field>
            <Field label="Phone Number"><input className="input" type="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" placeholder="+91 98200 11223" /></Field>
          </div>
          <div className="grid grid-2">
            <Field label="Email Address" hint="This is also your sign-in ID. Changing it changes how you log in."><input className="input" type="email" value={f.email} onChange={set('email')} autoComplete="email" required /></Field>
            <Field label="Role" hint="Your role cannot be changed here."><input className="input" value="Super Admin" disabled /></Field>
          </div>
        </div>
      </Card>
    </form>
  );
}
