import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, qs } from '../api.js';
import SupplierLedger from '../components/SupplierLedger.jsx';
import { GST_RATES, rate as price } from '../components/purchase.jsx';
import { Async, Badge, Button, Card, Field, KeyValues, Note, PageHeader, Table, useAction, useAsync } from '../components/ui.jsx';
import { date, money, nameCase, number } from '../format.js';
import { Picker } from './NewOrder.jsx';
import { SupplierModal } from './Suppliers.jsx';

export default function SupplierDetail() {
  const { id } = useParams();
  const state = useAsync(() => api.get(`/purchase/suppliers/${id}`), [id]);
  return <Async state={state}>{(s) => <Body key={s.id} s={s} reload={state.reload} />}</Async>;
}

function Body({ s, reload }) {
  const nav = useNavigate();
  const [editing, setEditing] = useState(false);
  const [q, setQ] = useState('');
  const [added, setAdded] = useState([]); // from the rate list, not bought from this supplier before
  const [picked, setPicked] = useState({}); // material id → { qty, rate, gst } as typed
  const [f, setF] = useState({ plant: 'B', committedDate: '', notes: '' });
  const [mr, setMr] = useState(null); // the Production request being filled
  const [run, busy] = useAction();
  const name = nameCase(s.name);
  const materials = [...s.materials, ...added];

  const start = (m) => ({ qty: '', rate: String(m.last_rate ?? m.rate ?? ''), gst: m.last_gst ?? 0 });
  const change = (m, patch) => setPicked((old) => ({ ...old, [m.id]: { ...(old[m.id] || start(m)), ...patch } }));
  const drop = (m) => setPicked(({ [m.id]: _, ...rest }) => rest);
  const add = (m) => { if (!materials.some((x) => x.id === m.id)) setAdded((old) => [...old, m]); setQ(''); change(m, {}); };

  const fill = (r) => {
    const all = [...materials];
    for (const l of r.lines) if (!all.some((m) => m.id === l.material_id)) all.push(l.material);
    setAdded(all.slice(s.materials.length));
    setPicked((old) => ({ ...old, ...Object.fromEntries(r.lines.map((l) => [l.material_id, { ...(old[l.material_id] || start(all.find((m) => m.id === l.material_id))), qty: String(l.qty) }])) }));
    setF((old) => ({ ...old, plant: r.plant }));
    setMr(r);
  };

  const lines = materials.filter((m) => picked[m.id]).map((m) => {
    const p = picked[m.id];
    const amount = Number(p.qty) * Number(p.rate);
    return { m, ...p, amount, tax: (amount * p.gst) / 100, ok: Number(p.qty) > 0 && Number(p.rate) > 0, above: m.rate && Number(p.rate) > m.rate ? Number(p.rate) - m.rate : 0 };
  });
  const subtotal = lines.reduce((a, l) => a + l.amount, 0);
  const gst = lines.reduce((a, l) => a + l.tax, 0);
  // The Production request is closed by this order only when every material in it is ordered.
  const covered = mr && mr.lines.every((l) => picked[l.material_id]);
  const ready = s.active && lines.length > 0 && lines.every((l) => l.ok);
  const request = async () => {
    const po = await run(() => api.post('/purchase/orders', {
      supplierId: s.id, plant: f.plant, committedDate: f.committedDate || undefined, negotiationNotes: f.notes.trim() || undefined, materialRequestId: covered ? mr.id : undefined,
      lines: lines.map((l) => ({ materialId: l.m.id, qty: Number(l.qty), rate: Number(l.rate), gstPct: l.gst })),
    }), `Request sent for approval · ${name}`);
    if (po) nav(`/purchase-orders/${po.id}`);
  };

  const short = s.shortages[f.plant] || {};
  const words = q.trim().toLowerCase();
  const input = (m, key, label, step) => (
    <input className="input qty" type="number" min="0" step={step} aria-label={`${label} of ${m.name}`} disabled={!s.active}
      value={(picked[m.id] || start(m))[key]} onChange={(e) => change(m, { [key]: e.target.value })} />
  );
  return (
    <>
      <PageHeader crumbs={[{ label: 'Suppliers', to: '/suppliers' }, { label: name }]} title={name}
        subtitle="Compare the price, select raw materials, enter the quantity and request them." actions={<Button onClick={() => setEditing(true)}>Edit details</Button>} />
      <div className="stack">
        {!s.active && <Note tone="warn">This supplier is inactive. Edit the details and make it active to request materials.</Note>}
        <Card title="Supplier details" actions={<Badge tone={s.active ? 'green' : 'grey'}>{s.active ? 'Active' : 'Inactive'}</Badge>}>
          <KeyValues items={[['City', s.city], ['Contact person', s.contact], ['Phone', s.phone], ['Purchase orders', s.po_count], ['Raw materials', s.materials.length]]} />
        </Card>
        {s.requests.length > 0 && (
          <Card title="Requests from Production" pad={false}>
            <Table rows={s.requests} columns={[
              { key: 'id', label: 'Request' },
              { label: 'Plant', render: (r) => `Plant ${r.plant}` },
              { label: 'Materials needed', render: (r) => r.lines.map((l) => <div key={l.id}>{l.name} · {number(l.qty)} {l.unit}{!l.sold && <span className="muted small"> · not bought here before</span>}</div>) },
              { label: 'Status', render: (r) => <Badge>{r.status}</Badge> },
              { label: '', align: 'right', render: (r) => (mr?.id === r.id ? <Button size="sm" onClick={() => setMr(null)}>Unlink</Button> : <Button size="sm" disabled={!s.active} onClick={() => fill(r)}>Add to request</Button>) },
            ]} />
          </Card>
        )}
        <div className="grid grid-side">
          <Card title={`Raw materials (${materials.length})`} pad={false}
            actions={<input className="input search" type="search" placeholder="Search material or group" aria-label="Search material or group" value={q} onChange={(e) => setQ(e.target.value)} />}>
            <Table rows={materials.filter((m) => `${m.name} ${m.group_name}`.toLowerCase().includes(words))}
              empty={materials.length ? 'No material matches' : 'Nothing bought from this supplier yet. Add a material from the rate list below.'} columns={[
                { label: '', key: 'pick', width: 36, render: (m) => <input type="checkbox" aria-label={`Select ${m.name}`} disabled={!s.active} checked={!!picked[m.id]} onChange={(e) => (e.target.checked ? change(m, {}) : drop(m))} /> },
                { label: 'Material', render: (m) => <><strong>{m.name}</strong><div className="muted small">{m.group_name} · Stock A {number(m.stock_a ?? 0)} / B {number(m.stock_b ?? 0)} {m.unit}{short[m.id] > 0 && <div className="red-text">Short {number(short[m.id])} {m.unit} at Plant {f.plant}</div>}</div></> },
                { label: 'Last price', align: 'right', render: (m) => <>{m.last_rate == null ? '—' : `${price(m.last_rate)}/${m.unit}`}<div className="muted small">{m.last_bought ? date(m.last_bought) : 'Not bought yet'}</div></> },
                { label: 'List rate', align: 'right', render: (m) => (m.rate == null ? '—' : `${price(m.rate)}/${m.unit}`) },
                { label: 'Best elsewhere', align: 'right', render: (m) => { const o = s.otherPrices[m.id]; return o ? <><span className={o.rate < Number((picked[m.id] || start(m)).rate) ? 'red-text' : ''}>{price(o.rate)}/{m.unit}</span><div className="muted small">{nameCase(o.supplier)}</div></> : '—'; } },
                { label: 'Price (₹)', align: 'right', render: (m) => input(m, 'rate', 'Price', '0.01') },
                { label: 'Qty', align: 'right', render: (m) => <span className="supplier-qty">{input(m, 'qty', 'Quantity', 'any')} {m.unit}</span> },
              ]} />
            <div className="supplier-add">
              {s.active ? <Picker placeholder="Add another material from the rate list of raw" load={(text) => api.get(`/purchase/materials${qs({ q: text })}`).then((d) => {
                const groups = Object.fromEntries(d.groups.map((g) => [g.id, g.name]));
                return d.rows.filter((m) => !materials.some((x) => x.id === m.id)).slice(0, 30).map((m) => ({ ...m, group_name: groups[m.category] || m.category, last_bought: null }));
              })} render={(m) => <>{m.name} <span className="muted small">{m.group_name} · list {price(m.rate)}</span></>} onPick={add} /> : null}
            </div>
          </Card>
          <Card title="Request">
            <div className="stack">
              {!lines.length && <p className="muted">Select a material, or type its quantity, to add it here.</p>}
              {lines.map((l) => (
                <div key={l.m.id} className="supplier-line">
                  <div><strong>{l.m.name}</strong><div className="muted small">{l.ok ? `${number(Number(l.qty))} ${l.m.unit} × ${price(Number(l.rate))}` : <span className="red-text">{Number(l.qty) > 0 ? 'Enter the price' : 'Enter the quantity'}</span>}{l.above > 0 && <div className="red-text">{price(l.above)} above list rate</div>}</div></div>
                  <label className="small muted">GST <select className="input inline" aria-label={`GST on ${l.m.name}`} value={l.gst} onChange={(e) => change(l.m, { gst: Number(e.target.value) })}>{[...new Set([...GST_RATES, l.gst])].map((g) => <option key={g} value={g}>{g}%</option>)}</select></label>
                  <strong className="num">{money(l.amount)}</strong>
                </div>
              ))}
              {mr && <Note tone={covered ? 'info' : 'warn'}>{covered ? `For Production request ${mr.id}.` : `${mr.id} stays open: not all of its materials are in this order.`}</Note>}
              <Field label="Deliver to"><select className="input" disabled={!!mr} value={f.plant} onChange={(e) => setF({ ...f, plant: e.target.value })}><option value="A">Plant A · Resin</option><option value="B">Plant B · Paint</option><option value="W">Warehouse · Boxes</option></select></Field>
              <Field label="Committed date"><input className="input" type="date" value={f.committedDate} onChange={(e) => setF({ ...f, committedDate: e.target.value })} /></Field>
              <Field label="Negotiation notes"><input className="input" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
              <div>
                <div className="row"><span className="grow">Subtotal</span><span className="num">{money(subtotal)}</span></div>
                <div className="row"><span className="grow">GST</span><span className="num">{money(gst)}</span></div>
                <div className="row"><strong className="grow">Total</strong><strong className="num">{money(subtotal + gst)}</strong></div>
              </div>
              <Button variant="primary" style={{ width: '100%' }} loading={busy} disabled={!ready} onClick={request}>Request materials</Button>
              <p className="small muted">Creates a purchase order that waits for approval.{lines.some((l) => l.above > 0) && ' The approver will see that a rate is above the list rate.'}</p>
            </div>
          </Card>
        </div>
        <SupplierLedger s={s} reload={reload} />
        <Card title="Purchase orders" pad={false}>
          <Table rows={s.orders} empty="No purchase orders yet" columns={[
            { label: 'PO', render: (o) => <Link to={`/purchase-orders/${o.id}`}>{o.id}</Link> },
            { key: 'materials', label: 'Materials' },
            { label: 'Total', align: 'right', render: (o) => money(o.total) },
            { label: 'Created', render: (o) => date(o.created_at) },
            { label: 'Status', render: (o) => <Badge>{o.status}</Badge> },
          ]} />
        </Card>
      </div>
      {editing && <SupplierModal s={s} onClose={() => setEditing(false)} onDone={() => { setEditing(false); reload(); }} />}
    </>
  );
}
