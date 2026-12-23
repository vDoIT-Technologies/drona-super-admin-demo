import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { Async, Badge, Button, Field, Modal, PageHeader, useAction, useAsync } from '../components/ui.jsx';
import { SearchBox, Stats, Tag } from '../components/purchase.jsx';
import { dueOf, dueText } from '../components/SupplierLedger.jsx';
import { money, nameCase } from '../format.js';

export default function Suppliers() {
  const state = useAsync(() => api.get('/purchase/suppliers'), []);
  const nav = useNavigate();
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState('');
  return (
    <div className="pw">
      <PageHeader title="Suppliers" subtitle="Open a supplier to request raw materials, see its bills and record payments."
        actions={<Button variant="primary" onClick={() => setAdding(true)}>Add supplier</Button>} />
      <div className="pw-panel">
        <Async state={state}>{(rows) => {
          const words = q.trim().toLowerCase();
          const shown = rows.filter((s) => [s.name, s.city, s.contact, s.phone].join(' ').toLowerCase().includes(words));
          return (
            <>
              <Stats items={[['Bought', money(rows.reduce((a, s) => a + s.purchased, 0))], ['Paid', money(rows.reduce((a, s) => a + s.paid, 0))], ['Still due', money(rows.reduce((a, s) => a + Math.max(0, dueOf(s)), 0))]]} />
              <SearchBox value={q} onChange={setQ} placeholder="Search name, city, contact or phone" />
              {shown.length ? (
                <div className="pw-list">{shown.map((s) => (
                  <Link className="pw-row" key={s.id} to={`/suppliers/${s.id}`}>
                    <Tag name={s.name} />
                    <span className="t"><b>{nameCase(s.name)} {!s.active && <Badge tone="grey">Inactive</Badge>}</b><small>{[s.city, s.contact, s.phone].filter(Boolean).join(' · ') || 'No contact details'}</small></span>
                    <span className="a"><b>{money(s.purchased)}</b><small className={dueOf(s) > 0 ? 'pw-up' : ''}>{dueText(dueOf(s))}</small></span>
                  </Link>
                ))}</div>
              ) : <p className="pw-empty">No supplier found.</p>}
            </>
          );
        }}</Async>
      </div>
      {adding && <SupplierModal onClose={() => setAdding(false)} onDone={(s) => nav(`/suppliers/${s.id}`)} />}
    </div>
  );
}

export function SupplierModal({ s = {}, onClose, onDone }) {
  const [f, setF] = useState({ name: s.name || '', city: s.city || '', contact: s.contact || '', phone: s.phone || '', active: s.id ? !!s.active : true });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const [run, busy] = useAction();
  const save = async () => {
    const fn = s.id ? () => api.patch(`/purchase/suppliers/${s.id}`, f) : () => api.post('/purchase/suppliers', f);
    const saved = await run(fn, 'Supplier saved');
    if (saved) onDone(saved);
  };
  return (
    <Modal title={s.id ? 'Edit supplier' : 'Add supplier'} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!f.name.trim()} onClick={save}>Save</Button></>}>
      <div className="stack">
        <Field label="Name"><input className="input" value={f.name} onChange={set('name')} autoFocus /></Field>
        <Field label="City (optional)"><input className="input" value={f.city} onChange={set('city')} /></Field>
        <Field label="Contact person (optional)"><input className="input" value={f.contact} onChange={set('contact')} /></Field>
        <Field label="Phone (optional)"><input className="input" value={f.phone} onChange={set('phone')} /></Field>
        {s.id && <label className="row gap-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Active (can receive new POs)</label>}
      </div>
    </Modal>
  );
}
