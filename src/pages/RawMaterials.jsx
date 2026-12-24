import { useState } from 'react';
import { api, downloadCsv } from '../api.js';
import { Async, Button, Card, Field, Modal, PageHeader, Table, useAction, useAsync } from '../components/ui.jsx';
import { GroupChips, MaterialRow, MaterialView, PurchaseForm, PurchaseView, SearchBox, Seg, useDeletePurchase } from '../components/purchase.jsx';
import { date, dateTime, money } from '../format.js';

export default function RawMaterials() {
  const [tab, setTab] = useState('list');
  const [category, setCategory] = useState('');
  const [q, setQ] = useState('');
  const state = useAsync(() => api.get('/purchase/materials'), []);
  const [modal, setModal] = useState(null);
  const groups = state.data?.groups || [];
  const groupName = (id) => groups.find((g) => g.id === id)?.name || id;
  const close = () => setModal(null);
  const done = () => { close(); state.reload(); };
  const deletePurchase = useDeletePurchase(state.reload);
  const asOf = state.data?.asOf ? date(state.data.asOf) : '';

  return (
    <div className="pw">
      <PageHeader title="Materials" subtitle={`Rate list of raw materials${asOf ? ` · ${asOf}` : ''}`}
        actions={<>
          <Button onClick={() => downloadCsv('/purchase/materials', 'rate-list-of-raw.csv')}>Export CSV</Button>
          <Button onClick={() => setModal({ kind: 'import' })}>Upload rate list</Button>
          <Button variant="primary" onClick={() => setModal({ kind: 'add' })}>Add material</Button>
        </>} />
      <div className="pw-panel">
        <Seg label="View" value={tab} onChange={setTab} options={[['list', 'Rate list'], ['history', 'Rate changes']]} />
        {tab === 'history' ? <History /> : (
          <Async state={state}>{(d) => {
            const words = q.trim().toLowerCase();
            const shown = d.rows.filter((m) => (!category || m.category === category) && m.name.toLowerCase().includes(words));
            return (
              <>
                <SearchBox value={q} onChange={setQ} placeholder="Search material" />
                <GroupChips all={`All ${d.rows.length}`} value={category} onChange={setCategory} items={groups.map((g) => ({ ...g, count: d.rows.filter((m) => m.category === g.id).length }))} />
                {shown.length ? <div className="pw-list">{shown.map((m) => <MaterialRow key={m.id} m={m} groupName={groupName} onClick={() => setModal({ kind: 'view', m })} />)}</div> : <p className="pw-empty">No material matches.</p>}
                <p className="pw-note">Rates are per kg unless marked. Open a material to set its rate, see its stock or record a purchase.</p>
              </>
            );
          }}</Async>
        )}
      </div>
      {modal?.kind === 'view' && <MaterialView m={modal.m} groupName={groupName} onClose={close} onSetRate={() => setModal({ kind: 'rate', m: modal.m })} onRecord={() => setModal({ kind: 'form', start: { material_id: modal.m.id } })} onPurchase={(p) => setModal({ kind: 'purchase', p })} />}
      {modal?.kind === 'purchase' && <PurchaseView p={modal.p} groupName={groupName} onClose={close} onForm={(start) => setModal({ kind: 'form', start })} onDelete={async (p) => { if (await deletePurchase(p)) close(); }} />}
      {modal?.kind === 'form' && <PurchaseForm start={modal.start} onClose={close} onSaved={done} />}
      {modal?.kind === 'rate' && <RateModal m={modal.m} onClose={close} onDone={done} />}
      {modal?.kind === 'add' && <AddModal groups={groups} onClose={close} onDone={done} />}
      {modal?.kind === 'import' && <ImportModal groups={groups} onClose={close} onDone={done} />}
    </div>
  );
}

function History() {
  const state = useAsync(() => api.get('/purchase/rate-history'), []);
  return (
    <Card pad={false}>
      <Async state={state}>{(rows) => (
        <Table list rows={rows} empty="No rate changes yet" columns={[
          { label: 'When', sort: 'changed_at', render: (h) => dateTime(h.changed_at) }, { key: 'name', label: 'Material' },
          { label: 'Old rate', sort: 'old_rate', align: 'right', render: (h) => (h.old_rate == null ? '—' : money(h.old_rate)) },
          { label: 'New rate', sort: 'new_rate', align: 'right', render: (h) => money(h.new_rate) },
          { label: 'Change', sort: (h) => (h.old_rate ? (h.new_rate - h.old_rate) / h.old_rate : null), align: 'right', render: (h) => (h.old_rate ? `${(((h.new_rate - h.old_rate) / h.old_rate) * 100).toFixed(1)}%` : '—') },
          { key: 'changed_by_name', label: 'By' },
        ]} />
      )}</Async>
    </Card>
  );
}

function RateModal({ m, onClose, onDone }) {
  const [rate, setRate] = useState(m.rate ?? '');
  const [ltrRate, setLtrRate] = useState(m.ltr_rate ?? '');
  const [run, busy] = useAction();
  const save = async () => { if (await run(() => api.put(`/purchase/materials/${m.id}/rate`, { rate: Number(rate), ltrRate }), 'Rate updated')) onDone(); };
  return (
    <Modal title={`Set rate · ${m.name}`} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!(Number(rate) > 0)} onClick={save}>Save</Button></>}>
      <div className="stack">
        <Field label={`Rate per ${m.unit}`}><input className="input" type="number" min="0" step="0.01" value={rate} onChange={(e) => setRate(e.target.value)} autoFocus /></Field>
        <Field label="Ltr rate (optional)"><input className="input" type="number" min="0" step="0.01" value={ltrRate} onChange={(e) => setLtrRate(e.target.value)} /></Field>
        <p className="small muted">The old rate is kept in rate changes.</p>
      </div>
    </Modal>
  );
}

function AddModal({ groups, onClose, onDone }) {
  const [f, setF] = useState({ name: '', category: groups[0]?.id || '', unit: 'kg', rate: '', ltrRate: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const [run, busy] = useAction();
  const save = async () => { if (await run(() => api.post('/purchase/materials', f), 'Material added')) onDone(); };
  return (
    <Modal title="Add raw material" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!f.name.trim()} onClick={save}>Add</Button></>}>
      <div className="stack">
        <Field label="Name"><input className="input" value={f.name} onChange={set('name')} autoFocus /></Field>
        <Field label="Group"><select className="input" value={f.category} onChange={set('category')}>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
        <Field label="Unit"><input className="input" value={f.unit} onChange={set('unit')} /></Field>
        <Field label="Rate"><input className="input" type="number" min="0" step="0.01" value={f.rate} onChange={set('rate')} /></Field>
        <Field label="Ltr rate (optional)"><input className="input" type="number" min="0" step="0.01" value={f.ltrRate} onChange={set('ltrRate')} /></Field>
      </div>
    </Modal>
  );
}

function ImportModal({ groups, onClose, onDone }) {
  const [csv, setCsv] = useState('');
  const [asOf, setAsOf] = useState(new Date().toISOString().slice(0, 10));
  const [run, busy] = useAction();
  const readFile = (file) => file && file.text().then(setCsv);
  const save = async () => {
    const out = await run(() => api.post('/purchase/materials/import', { csv, asOf }));
    if (out) { window.alert(`Rate list uploaded: ${out.added} added, ${out.changed} rates changed.`); onDone(); }
  };
  return (
    <Modal title="Upload rate list of raw" wide onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!csv.trim()} onClick={save}>Upload</Button></>}>
      <div className="stack">
        <p className="muted">CSV with a header row: <code>name,category,rate</code>, optionally <code>ltr_rate,unit</code>. Category is one of: {groups.map((g) => g.id).join(', ')}. If any row is wrong, nothing is saved.</p>
        <input type="file" accept=".csv,text/csv" onChange={(e) => readFile(e.target.files[0])} />
        <textarea className="input" rows={8} value={csv} onChange={(e) => setCsv(e.target.value)} placeholder="name,category,rate" />
        <Field label="Rate list as of"><input className="input" type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
