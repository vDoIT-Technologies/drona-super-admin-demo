import { useState } from 'react';
import { api, qs } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Async, Badge, Button, Card, Field, Modal, PageHeader, SearchInput, Table, useAction, useAsync } from '../components/ui.jsx';
import { dateTime } from '../format.js';

export default function Users() {
  const { user: me } = useAuth();
  const [role, setRole] = useState('');
  const [q, setQ] = useState('');
  const meta = useAsync(() => api.get('/users/meta'), []);
  const state = useAsync(() => api.get(`/users${qs({ role, q })}`), [role, q]);
  const [modal, setModal] = useState(null);
  const done = () => { setModal(null); state.reload(); };
  return (
    <>
      <PageHeader title="Users & access" subtitle="Role-based access: each role uses its own app. Production staff are assigned to Plant A, Plant B or both."
        actions={<Button variant="primary" onClick={() => setModal({ kind: 'edit', u: {} })}>Add user</Button>} />
      <div className="toolbar">
        <select className="input inline" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">All roles</option>{Object.entries(meta.data?.roles || {}).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <SearchInput value={q} onChange={setQ} placeholder="Search name, email, employee ID" />
      </div>
      <Card pad={false}>
        <Async state={state}>{(rows) => (
          <Table list rows={rows} columns={[
            { label: 'Name', sort: 'name', render: (u) => <><strong>{u.name}</strong>{u.id === me?.id && <span className="chip">you</span>}<div className="muted small">{u.email}</div></> },
            { label: 'Employee ID', sort: 'empId', render: (u) => u.empId || '—' },
            { key: 'roleLabel', label: 'Role' }, { key: 'app', label: 'App' },
            { label: 'Plants', sort: (u) => (u.plants || []).join(', '), render: (u) => (u.plants?.length ? u.plants.map((p) => `Plant ${p}`).join(', ') : '—') },
            { label: 'Status', sort: (u) => (u.active ? 0 : 1), render: (u) => (u.active ? <Badge tone="green">Active</Badge> : <Badge tone="grey">Disabled</Badge>) },
            { label: 'Last activity', sort: 'lastActive', render: (u) => dateTime(u.lastActive) },
            { label: '', render: (u) => <div className="row gap-sm"><Button size="sm" variant="ghost" onClick={() => setModal({ kind: 'edit', u })}>Edit</Button><Button size="sm" variant="ghost" onClick={() => setModal({ kind: 'password', u })}>Reset password</Button></div> },
          ]} />
        )}</Async>
      </Card>
      {modal?.kind === 'edit' && meta.data && <UserModal u={modal.u} meta={meta.data} onClose={() => setModal(null)} onDone={done} />}
      {modal?.kind === 'password' && <PasswordModal u={modal.u} onClose={() => setModal(null)} onDone={done} />}
    </>
  );
}

function UserModal({ u, meta, onClose, onDone }) {
  const isNew = !u.id;
  const [f, setF] = useState({ name: u.name || '', email: u.email || '', phone: u.phone || '', empId: u.empId || '', role: u.role || 'SALES', plants: u.plants || [], active: isNew ? true : !!u.active, password: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const needsPlants = meta.plantRoles.includes(f.role);
  const togglePlant = (p) => setF({ ...f, plants: f.plants.includes(p) ? f.plants.filter((x) => x !== p) : [...f.plants, p].sort() });
  const [run, busy] = useAction();
  const save = async () => {
    const body = { name: f.name, phone: f.phone || undefined, empId: f.empId || undefined, role: f.role, plants: needsPlants ? f.plants : [], active: f.active };
    const fn = isNew ? () => api.post('/users', { ...body, email: f.email, password: f.password }) : () => api.patch(`/users/${u.id}`, body);
    if (await run(fn, 'User saved')) onDone();
  };
  const ok = f.name.trim() && (!isNew || (f.email.trim() && f.password.length >= 8)) && (!needsPlants || f.plants.length);
  return (
    <Modal title={isNew ? 'Add user' : `Edit ${u.name}`} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!ok} onClick={save}>Save</Button></>}>
      <div className="stack">
        <Field label="Name"><input className="input" value={f.name} onChange={set('name')} autoFocus /></Field>
        <Field label="Email (login)"><input className="input" type="email" value={f.email} onChange={set('email')} disabled={!isNew} /></Field>
        <Field label="Phone"><input className="input" value={f.phone} onChange={set('phone')} /></Field>
        <Field label="Employee ID"><input className="input" value={f.empId} onChange={set('empId')} /></Field>
        <Field label="Role"><select className="input" value={f.role} onChange={set('role')}>{Object.entries(meta.roles).map(([k, v]) => <option key={k} value={k}>{v.label} · {v.app}</option>)}</select></Field>
        {needsPlants && (
          <Field label="Plants">
            <div className="row gap">{meta.plants.map((p) => <label key={p.id} className="row gap-sm"><input type="checkbox" checked={f.plants.includes(p.id)} onChange={() => togglePlant(p.id)} /> {p.name}</label>)}</div>
          </Field>
        )}
        {isNew && <Field label="Temporary password" hint="At least 8 characters"><input className="input" type="password" value={f.password} onChange={set('password')} autoComplete="new-password" /></Field>}
        {!isNew && <label className="row gap-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Active (can sign in)</label>}
      </div>
    </Modal>
  );
}

function PasswordModal({ u, onClose, onDone }) {
  const [pw, setPw] = useState('');
  const [run, busy] = useAction();
  const save = async () => { if (await run(() => api.post(`/users/${u.id}/password`, { password: pw }), 'Password reset')) onDone(); };
  return (
    <Modal title={`Reset password · ${u.name}`} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={pw.length < 8} onClick={save}>Reset</Button></>}>
      <Field label="New password" hint="At least 8 characters. The user's other sessions are signed out."><input className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" autoFocus /></Field>
    </Modal>
  );
}
