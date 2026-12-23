import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, qs } from '../api.js';
import { Async, Badge, Button, Card, Field, Modal, PageHeader, Tabs, Table, useAction, useAsync } from '../components/ui.jsx';
import { date, dateTime, number } from '../format.js';
import { Picker } from './NewOrder.jsx';

export default function Requirements() {
  const nav = useNavigate();
  const [status, setStatus] = useState('');
  const meta = useAsync(() => api.get('/production/meta'), []);
  const state = useAsync(() => api.get(`/production/requirements${qs({ status })}`), [status]);
  const [run, busy] = useAction();
  const [creating, setCreating] = useState(false);
  const review = async (r) => { if (await run(() => api.post(`/production/requirements/${r.id}/review`), 'Marked under review')) state.reload(); };

  return (
    <>
      <PageHeader title="Production requirements"
        subtitle="What the plants are asked to make: replenishment orders from the Inventory App, dealer demand, forecasts and Plant B resin demand. The manager reviews each one and creates a batch card."
        actions={<Button variant="primary" onClick={() => setCreating(true)}>Raise requirement</Button>} />
      <Tabs value={status} onChange={setStatus} tabs={[{ value: '', label: 'All' }, ...(meta.data?.requirementStatuses || []).map((s) => ({ value: s, label: s }))]} />
      <Card pad={false}>
        <Async state={state}>{(rows) => (
          <Table list rows={rows} empty="No production requirements" columns={[
            { key: 'id', label: 'Requirement' },
            { label: 'Plant', sort: 'plant', render: (r) => `Plant ${r.plant}` },
            { label: 'Product', sort: (r) => (r.product_kind === 'resin' ? r.resin_name : r.item_code), render: (r) => (r.product_kind === 'resin' ? r.resin_name : <><strong>{r.item_code}</strong> {r.shade}<div className="muted small">{r.brand} {r.pack_size ? `· ${r.pack_size}` : ''}</div></>) },
            { label: 'Quantity', sort: 'qty', align: 'right', render: (r) => `${number(r.qty)} ${r.unit}` },
            { key: 'source', label: 'Source' },
            { label: 'Order', sort: 'order_id', render: (r) => (r.order_id ? <Link to={`/orders/${r.order_id}`}>{r.order_id}</Link> : '—') },
            { label: 'Due', sort: 'due_date', render: (r) => date(r.due_date) },
            { label: 'Status', sort: 'status', render: (r) => <Badge>{r.status}</Badge> },
            { label: 'Raised', sort: 'created_at', render: (r) => dateTime(r.created_at) },
            { label: '', render: (r) => (
              <div className="row gap-sm">
                {r.status === 'New' && <Button size="sm" loading={busy} onClick={() => review(r)}>Review</Button>}
                {['New', 'Under Review'].includes(r.status) && <Button size="sm" variant="primary" onClick={() => nav(`/batches/new?requirement=${r.id}`)}>Create batch card</Button>}
                {r.batch_id && <Link to={`/batches/${r.batch_id}`}>{r.batch_id}</Link>}
              </div>
            ) },
          ]} />
        )}</Async>
      </Card>
      {creating && meta.data && <NewRequirement meta={meta.data} onClose={() => setCreating(false)} onDone={() => { setCreating(false); state.reload(); }} />}
    </>
  );
}

function NewRequirement({ meta, onClose, onDone }) {
  const [plant, setPlant] = useState('B');
  const [item, setItem] = useState(null);
  const [shade, setShade] = useState('');
  const [packSize, setPackSize] = useState('');
  const [resin, setResin] = useState(null);
  const [qty, setQty] = useState('');
  const [unit, setUnit] = useState('L');
  const [dueDate, setDueDate] = useState('');
  const [source, setSource] = useState(meta.requirementSources[3]);
  const [run, busy] = useAction();
  const save = async () => {
    const body = { plant, qty: Number(qty), unit: plant === 'A' ? 'kg' : unit, dueDate: dueDate || undefined, source,
      ...(plant === 'B' ? { itemCode: item?.code, shade, packSize: packSize || undefined } : { resinMaterialId: resin?.id }) };
    if (await run(() => api.post('/production/requirements', body), 'Requirement raised')) onDone();
  };
  const ok = Number(qty) > 0 && (plant === 'A' ? resin : item);
  return (
    <Modal title="Raise production requirement" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!ok} onClick={save}>Raise</Button></>}>
      <div className="stack">
        <Field label="Plant"><select className="input" value={plant} onChange={(e) => setPlant(e.target.value)}>{meta.plants.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        {plant === 'B' ? (
          item ? <>
            <div className="row gap"><strong className="grow">{item.code} · {item.brand} {item.range_title}</strong><Button size="sm" onClick={() => setItem(null)}>Change</Button></div>
            <Field label="Shade"><input className="input" list="req-shades" value={shade} onChange={(e) => setShade(e.target.value)} /><datalist id="req-shades">{item.shades.map((s) => <option key={s} value={s} />)}</datalist></Field>
            <Field label="Pack size (optional)"><select className="input" value={packSize} onChange={(e) => { setPackSize(e.target.value); setUnit(e.target.value ? 'packs' : 'L'); }}><option value="">Any (quantity in litres)</option>{item.packs.map((p) => <option key={p.size}>{p.size}</option>)}</select></Field>
          </> : <Field label="Paint"><Picker placeholder="Search item code or brand" load={(q) => api.get(`/catalogue/items${qs({ q })}`)} render={(i) => <><strong>{i.code}</strong> · {i.brand} {i.range_title}</>} onPick={(i) => { setItem(i); setShade(i.shades[0] || ''); }} /></Field>
        ) : (
          resin ? <div className="row gap"><strong className="grow">{resin.name}</strong><Button size="sm" onClick={() => setResin(null)}>Change</Button></div>
            : <Field label="Resin"><Picker placeholder="Search binders & resins" load={(q) => api.get(`/purchase/materials${qs({ q, category: 'binder' })}`).then((d) => d.rows)} render={(m) => m.name} onPick={setResin} /></Field>
        )}
        <Field label={`Quantity (${plant === 'A' ? 'kg' : unit})`}><input className="input" type="number" min="0" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
        <Field label="Needed by"><input className="input" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
        <Field label="Source"><select className="input" value={source} onChange={(e) => setSource(e.target.value)}>{meta.requirementSources.map((s) => <option key={s}>{s}</option>)}</select></Field>
      </div>
    </Modal>
  );
}
