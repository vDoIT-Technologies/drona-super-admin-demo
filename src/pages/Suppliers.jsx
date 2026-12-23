import { useState } from 'react';
import { api } from '../api.js';
import { Async, Badge, Button, Field, Modal, PageHeader, useAction, useAsync } from '../components/ui.jsx';
import { SearchBox, Tag } from '../components/purchase.jsx';
import { money, nameCase } from '../format.js';

export default function Suppliers() {
  const state = useAsync(() => api.get('/purchase/suppliers'), []);
  const [edit, setEdit] = useState(null);
  const [q, setQ] = useState('');
  return (
    <div className="pw">
      <PageHeader title="Suppliers" subtitle="Supplier list used for purchases and purchase orders."
        actions={<Button variant="primary" onClick={() => setEdit({})}>Add supplier</Button>} />
      <div className="pw-panel">
        <Async state={state}>{(rows) => {
          const words = q.trim().toLowerCase();
          const shown = rows.filter((s) => [s.name, s.city, s.contact, s.phone].join(' ').toLowerCase().includes(words));
          return (
            <>
              <SearchBox value={q} onChange={setQ} placeholder="Search name, city, contact or phone" />
              {shown.length ? (
                <div className="pw-list">{shown.map((s) => (
                  <button type="button" className="pw-row" key={s.id} aria-label={`Edit ${nameCase(s.name)}`} onClick={() => setEdit(s)}>
                    <Tag name={s.name} />
                    <span className="t"><b>{nameCase(s.name)} {!s.active && <Badge tone="grey">Inactive</Badge>}</b><small>{[s.city, s.contact, s.phone].filter(Boolean).join(' · ') || 'No contact details'}</small></span>
                    <span className="a"><b>{money(s.purchased)}</b><small>{s.po_count} {s.po_count === 1 ? 'PO' : 'POs'}</small></span>
                  </button>
                ))}</div>
              ) : <p className="pw-empty">No supplier found.</p>}
            </>
          );
        }}</Async>
      </div>
      {edit && <SupplierModal s={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); state.reload(); }} />}
    </div>
  );
}

function SupplierModal({ s, onClose, onDone }) {
  const [f, setF] = useState({ name: s.name || '', city: s.city || '', contact: s.contact || '', phone: s.phone || '', active: s.id ? !!s.active : true });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const [run, busy] = useAction();
  const save = async () => {
    const fn = s.id ? () => api.patch(`/purchase/suppliers/${s.id}`, f) : () => api.post('/purchase/suppliers', f);
    if (await run(fn, 'Supplier saved')) onDone();
  };
  return (
    <Modal title={s.id ? 'Edit supplier' : 'Add supplier'} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!f.name.trim()} onClick={save}>Save</Button></>}>
      <div className="stack">
        <Field label="Name"><input className="input" value={f.name} onChange={set('name')} autoFocus /></Field>
        <Field label="City"><input className="input" value={f.city} onChange={set('city')} /></Field>
        <Field label="Contact person"><input className="input" value={f.contact} onChange={set('contact')} /></Field>
        <Field label="Phone"><input className="input" value={f.phone} onChange={set('phone')} /></Field>
        {s.id && <label className="row gap-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Active (can receive new POs)</label>}
      </div>
    </Modal>
  );
}
