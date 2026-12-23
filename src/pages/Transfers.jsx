import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, qs } from '../api.js';
import { Async, Badge, Button, Card, Field, Modal, PageHeader, Tabs, Table, useAction, useAsync } from '../components/ui.jsx';
import { dateTime, number } from '../format.js';

export default function Transfers() {
  const [type, setType] = useState('');
  const meta = useAsync(() => api.get('/transfers/meta'), []);
  const state = useAsync(() => api.get(`/transfers${qs({ type })}`), [type]);
  const [modal, setModal] = useState(null);
  return (
    <>
      <PageHeader title="Transfers"
        subtitle="Inter-plant resin transfer (Plant A → Plant B) and finished goods from Plant B to the Finished Goods Warehouse. Create from a batch card; dispatch with vehicle and gate pass / e-way bill; receive and verify." />
      <Tabs value={type} onChange={setType} tabs={[{ value: '', label: 'All' }, ...Object.entries(meta.data?.types || {}).map(([k, v]) => ({ value: k, label: v }))]} />
      <Card pad={false}>
        <Async state={state}>{(rows) => (
          <Table list rows={rows} empty="No transfers yet. Create one from a packed batch card." columns={[
            { key: 'id', label: 'Transfer' },
            { label: 'Route', sort: 'from', render: (t) => `${t.from} → ${t.to}` },
            { label: 'Batch', sort: 'batch_id', render: (t) => <Link to={`/batches/${t.batch_id}`}>{t.batch_id}</Link> },
            { label: 'Product', sort: (t) => (t.product_kind === 'resin' ? t.resin_name : t.item_code), render: (t) => (t.product_kind === 'resin' ? t.resin_name : `${t.item_code} ${t.shade}`) },
            { label: 'Quantity', sort: 'qty', render: (t) => <>{number(t.qty)} {t.unit}{t.packs.length > 0 && <div className="muted small">{t.packs.map((p) => `${p.count} × ${p.packSize}`).join(', ')}</div>}</> },
            { label: 'Vehicle · doc', sort: 'vehicle', render: (t) => (t.vehicle ? `${t.vehicle} · ${t.doc_no}` : '—') },
            { label: 'Status', sort: 'status', render: (t) => <Badge>{t.status}</Badge> },
            { label: 'Received', sort: 'received_qty', render: (t) => (t.received_qty == null ? '—' : <>{number(t.received_qty)} {t.unit}{t.discrepancy_note && <div className="red-text small">{t.discrepancy_note}</div>}</>) },
            { label: 'Created', sort: 'created_at', render: (t) => dateTime(t.created_at) },
            { label: '', render: (t) => (
              <>
                {t.status === 'Requested' && <Button size="sm" variant="primary" onClick={() => setModal({ kind: 'dispatch', t })}>Dispatch</Button>}
                {t.status === 'In Transit' && <Button size="sm" variant="primary" onClick={() => setModal({ kind: 'receive', t })}>Receive</Button>}
              </>
            ) },
          ]} />
        )}</Async>
      </Card>
      {modal?.kind === 'dispatch' && <DispatchModal t={modal.t} onClose={() => setModal(null)} onDone={() => { setModal(null); state.reload(); }} />}
      {modal?.kind === 'receive' && <ReceiveModal t={modal.t} onClose={() => setModal(null)} onDone={() => { setModal(null); state.reload(); }} />}
    </>
  );
}

function DispatchModal({ t, onClose, onDone }) {
  const [vehicle, setVehicle] = useState('');
  const [docNo, setDocNo] = useState('');
  const [run, busy] = useAction();
  const save = async () => { if (await run(() => api.post(`/transfers/${t.id}/dispatch`, { vehicle, docNo }), 'Transfer in transit')) onDone(); };
  return (
    <Modal title={`Dispatch ${t.id}`} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!vehicle.trim() || !docNo.trim()} onClick={save}>Dispatch</Button></>}>
      <div className="stack">
        <p>{t.from} → {t.to} · {number(t.qty)} {t.unit}</p>
        <Field label="Vehicle"><input className="input" value={vehicle} onChange={(e) => setVehicle(e.target.value)} autoFocus /></Field>
        <Field label="Gate pass / e-way bill no."><input className="input" value={docNo} onChange={(e) => setDocNo(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function ReceiveModal({ t, onClose, onDone }) {
  const byPacks = t.packs.length > 0;
  const [packs, setPacks] = useState(Object.fromEntries(t.packs.map((p) => [p.packSize, String(p.count)])));
  const [qty, setQty] = useState(String(t.qty));
  const [note, setNote] = useState('');
  const [run, busy] = useAction();
  const short = byPacks ? t.packs.some((p) => Number(packs[p.packSize]) < p.count) : Number(qty) < t.qty;
  const save = async () => {
    const body = byPacks
      ? { packs: Object.entries(packs).map(([packSize, count]) => ({ packSize, count: Number(count) })), discrepancyNote: note || undefined }
      : { receivedQty: Number(qty), discrepancyNote: note || undefined };
    if (await run(() => api.post(`/transfers/${t.id}/receive`, body), 'Received and stock updated')) onDone();
  };
  return (
    <Modal title={`Receive ${t.id} at ${t.to}`} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={short && !note.trim()} onClick={save}>Confirm receipt</Button></>}>
      <div className="stack">
        <p className="muted">Verify the quantity and condition received.</p>
        {byPacks ? t.packs.map((p) => (
          <div key={p.packSize} className="row gap"><span className="grow">{p.packSize} <span className="muted small">(sent {p.count})</span></span>
            <input className="input qty" type="number" min="0" max={p.count} value={packs[p.packSize]} onChange={(e) => setPacks({ ...packs, [p.packSize]: e.target.value })} /></div>
        )) : <Field label={`Quantity received (${t.unit})`} hint={`Sent ${number(t.qty)} ${t.unit}`}><input className="input" type="number" min="0" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>}
        <Field label="Discrepancy note" hint={short ? 'Required: record the shortage or damage' : 'Only if something is short or damaged'}><textarea className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
