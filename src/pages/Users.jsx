import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, qs } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Async, Badge, Button, Card, Field, KeyValues, Modal, PageHeader, SearchInput, Table, ToConfirm, useAction, useAsync } from '../components/ui.jsx';
import { crore, dateTime, money, number } from '../format.js';
import PurchaseProfile from '../components/PurchaseProfile.jsx';
import { DealerForm } from './Dealers.jsx';

const Level = ({ tier }) => (tier ? <Badge tone={tier.id}>{tier.name}</Badge> : '—');

export default function Users() {
  const { user: me } = useAuth();
  const [role, setRole] = useState('');
  const [q, setQ] = useState('');
  const meta = useAsync(() => api.get('/users/meta'), []);
  const state = useAsync(() => api.get(`/users${qs({ role, q })}`), [role, q]);
  const [modal, setModal] = useState(null);
  const done = () => { setModal(null); state.reload(); };
  // A dealer or purchase user opens their profile; anyone else opens for editing.
  const open = (u) => setModal({ kind: u.dealerId ? 'dealer' : u.role === 'PURCHASE' ? 'purchase' : 'edit', u });
  const act = (kind, u) => (e) => { e.stopPropagation(); setModal({ kind, u }); };
  return (
    <>
      <PageHeader title="Users & access" actions={<Button variant="primary" onClick={() => setModal({ kind: 'edit', u: {} })}>Add user</Button>} />
      <div className="toolbar">
        <select className="input inline" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">All roles</option><option value="DEALER">Dealer</option>{Object.entries(meta.data?.roles || {}).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <SearchInput value={q} onChange={setQ} placeholder="Search name, email, employee ID, dealer phone" />
      </div>
      <Card pad={false}>
        <Async state={state}>{(rows) => (
          <Table list rows={rows} onRowClick={open} columns={[
            { label: 'Name', sort: 'name', render: (u) => <><strong>{u.name}</strong>{u.id === me?.id && <span className="chip">you</span>}<div className="muted small">{u.dealerId ? [u.contactPerson, u.phone].filter(Boolean).join(' · ') : u.email}</div></> },
            { label: 'Employee ID', sort: 'empId', render: (u) => u.empId || '—' },
            { key: 'roleLabel', label: 'Role' },
            { label: 'Level', sort: (u) => u.tier?.sort, render: (u) => <Level tier={u.tier} /> },
            { label: 'Sales', sort: 'sales', align: 'right', render: (u) => (u.dealerId ? <>{money(u.sales)}<div className="muted small nowrap">FY 23-26: {crore(u.sheetSales)}</div></> : '—') },
            { label: 'Reward points', sort: 'points', align: 'right', render: (u) => number(u.points) },
            { label: 'Plants', sort: (u) => (u.plants || []).join(', '), render: (u) => (u.plants?.length ? u.plants.map((p) => `Plant ${p}`).join(', ') : '—') },
            { label: 'Status', sort: (u) => (u.active ? 0 : 1), render: (u) => (u.active ? <Badge tone="green">Active</Badge> : <Badge tone="grey">Disabled</Badge>) },
            { label: 'Last activity', sort: 'lastActive', render: (u) => dateTime(u.lastActive) },
            { label: '', render: (u) => (u.dealerId ? <Button size="sm" variant="ghost" onClick={act('dealer', u)}>View profile</Button> : <div className="row gap-sm">{u.role === 'PURCHASE' ? <Button size="sm" variant="ghost" onClick={act('purchase', u)}>View profile</Button> : <Button size="sm" variant="ghost" onClick={act('edit', u)}>Edit</Button>}<Button size="sm" variant="ghost" onClick={act('password', u)}>Password</Button></div>) },
          ]} />
        )}</Async>
      </Card>
      <p className="muted small" style={{ marginTop: 10 }}>Sales are delivered and closed orders, which also set the level. “FY 23-26” is the total from the sales analysis sheet. Points: 1 per ₹100 of delivered sales. <ToConfirm>Points rule to confirm with client</ToConfirm></p>
      {modal?.kind === 'edit' && meta.data && <UserModal u={modal.u} meta={meta.data} onClose={() => setModal(null)} onDone={done} />}
      {modal?.kind === 'dealer' && <DealerModal u={modal.u} onClose={() => setModal(null)} onDone={done} />}
      {modal?.kind === 'purchase' && <PurchaseProfile u={modal.u} onClose={() => setModal(null)} onEdit={() => setModal({ kind: 'edit', u: modal.u })} />}
      {modal?.kind === 'password' && <PasswordModal u={modal.u} onClose={() => setModal(null)} onDone={done} />}
    </>
  );
}

// The details that were on the Dealer section's Profile page.
function DealerModal({ u, onClose, onDone }) {
  const state = useAsync(() => api.get(`/dealers/${u.dealerId}`), [u.dealerId]);
  const meta = useAsync(() => api.get('/dealers/meta'), []);
  const [editing, setEditing] = useState(false);
  const d = state.data;
  if (editing) return <DealerForm dealer={d} meta={meta.data} onClose={() => setEditing(false)} onSaved={onDone} />;
  return (
    <Modal title={u.name} subtitle={`Dealer code: DL-${String(u.dealerId).padStart(4, '0')}`} onClose={onClose}
      footer={<><Link className="btn" to={`/dealers/${u.dealerId}`}>Open dealer page</Link><Button variant="primary" disabled={!d || !meta.data} onClick={() => setEditing(true)}>Edit details</Button></>}>
      <Async state={state}>{() => (
        <KeyValues items={[
          ['Level', <Level tier={d.reward.tier} />], ['Reward points', number(u.points)],
          ['Sales (delivered orders)', money(d.reward.purchases)], ['Sales FY 23-26 (sheet)', crore(d.total_sales)],
          ['To next level', d.reward.next ? `${money(d.reward.toNext)} to ${d.reward.next.name}` : 'Top level'], ['Orders', number(d.order_count)],
          ['Owner name', d.contact_person], ['Mobile', d.phone], ['GSTIN', d.gstin], ['Address', d.address],
          ['Credit limit', d.credit_limit == null ? null : money(d.credit_limit)], ['Credit used', money(d.creditUsed)],
        ]} />
      )}</Async>
    </Modal>
  );
}

function UserModal({ u, meta, onClose, onDone }) {
  const isNew = !u.id;
  const [f, setF] = useState({ name: u.name || '', email: u.email || '', phone: u.phone || '', location: u.location || '', empId: u.empId || '', role: u.role || 'SALES', plants: u.plants || [], active: isNew ? true : !!u.active, password: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const needsPlants = meta.plantRoles.includes(f.role);
  const togglePlant = (p) => setF({ ...f, plants: f.plants.includes(p) ? f.plants.filter((x) => x !== p) : [...f.plants, p].sort() });
  const [run, busy] = useAction();
  const save = async () => {
    const body = { name: f.name, phone: f.phone || undefined, empId: f.empId || undefined, role: f.role, plants: needsPlants ? f.plants : [], active: f.active };
    const fn = isNew ? () => api.post('/users', { ...body, email: f.email, password: f.password }) : () => api.patch(`/users/${u.id}`, { ...body, phone: f.phone, email: f.email, location: f.location });
    if (await run(fn, 'User saved')) onDone();
  };
  const ok = f.name.trim() && f.email.trim() && (!isNew || ( f.password.length >= 8)) && (!needsPlants || f.plants.length);
  return (
    <Modal title={isNew ? 'Add user' : `Edit ${u.name}`} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!ok} onClick={save}>Save</Button></>}>
      <div className="stack">
        <Field label="Name"><input className="input" value={f.name} onChange={set('name')} autoFocus /></Field>
        <Field label="Email (login)"><input className="input" type="email" value={f.email} onChange={set('email')} /></Field>
        <Field label="Phone"><input className="input" value={f.phone} onChange={set('phone')} /></Field>
        {!isNew && <Field label="Location"><input className="input" value={f.location} onChange={set('location')} /></Field>}
        <Field label="Employee ID"><input className="input" value={f.empId} onChange={set('empId')} /></Field>
        <Field label="Role"><select className="input" value={f.role} onChange={set('role')}>{Object.entries(meta.roles).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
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
