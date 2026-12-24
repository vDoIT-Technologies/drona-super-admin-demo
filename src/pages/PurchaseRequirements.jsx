import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Copy, Download, Plus } from 'lucide-react';
import { api, downloadCsv } from '../api.js';
import { DELIVER_TO, OrderForm, statusLabel } from '../components/purchase-order.jsx';
import { Btn, PurchaseForm, Rows, SearchBox, Seg, Stats, Tag, rate, sum, today, useCopyTable } from '../components/purchase.jsx';
import { Async, Badge, Button, Modal, PageHeader, useAction, useAsync, useToast } from '../components/ui.jsx';
import { date, money, nameCase, number } from '../format.js';

// "Purchase requirements" of the Purchase App: what Production and Inventory need, and the orders raised for it.
const n0 = (v) => number(Math.round(v));
const daysTo = (d) => Math.round((Date.parse(d) - Date.parse(today())) / 864e5);
const plural = (n) => `${n} day${n === 1 ? '' : 's'}`;
const shortDay = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const needText = (d) => { if (!d) return 'No date given'; const n = daysTo(d); return n < 0 ? `Overdue by ${plural(-n)}` : n === 0 ? 'Needed today' : n === 1 ? 'Needed tomorrow' : `Needed by ${shortDay(d)}`; };
const dueText = (d) => { if (!d) return 'No delivery date'; const n = daysTo(d); return n < 0 ? `Delivery overdue by ${plural(-n)}` : n === 0 ? 'Delivery due today' : `Delivery by ${shortDay(d)}`; };
const sourceOf = (q) => [...new Set(q.uses.map((u) => (u.kind === 'production' ? 'Production' : 'Inventory')))].join(' · ');
const STATE = { todo: 'To buy', part: 'Part ordered', ok: 'Covered' };
const State = ({ q }) => <span className={`pw-pill ${q.state}`}>{STATE[q.state]}</span>;
const poGroup = (o) => (['Closed Short', 'Cancelled'].includes(o.status) ? 'closed' : o.status === 'Received' ? 'done' : 'open');

export default function PurchaseRequirements() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'po' ? 'po' : 'req';
  const reqs = useAsync(() => api.get('/purchase/requirements'), []);
  const orders = useAsync(() => api.get('/purchase/orders'), []);
  const count = (n) => (n ? ` · ${n}` : '');
  const reload = () => { reqs.reload(); orders.reload(); };
  return (
    <div className="pw">
      <PageHeader title={tab === 'po' ? 'Purchase orders' : 'Incoming purchase requirements'} subtitle={tab === 'po' ? 'Raised against material requirements' : 'From Production and Inventory'}
        actions={tab === 'po' && <Link className="btn" to="/purchase-orders/new">Order several materials</Link>} />
      <div className="pw-panel">
        <Seg label="View" value={tab} onChange={(v) => setParams(v === 'po' ? { tab: 'po' } : {})}
          options={[['req', `Requirements${count(reqs.data?.filter((q) => q.left > 0).length)}`], ['po', `Purchase orders${count(orders.data?.filter((o) => poGroup(o) === 'open').length)}`]]} />
        {tab === 'req' ? <Async state={reqs}>{(rows) => <Requirements rows={rows} opened={params.get('open')} reload={reload} />}</Async>
          : <Async state={orders}>{(rows) => <Orders rows={rows} />}</Async>}
      </div>
    </div>
  );
}

function Summary({ label, value, figures }) {
  return <section className="pw-sum"><div className="pw-month"><span>{label}</span></div><b>{money(value)}</b><div className="figures">{figures.map(([k, v]) => <div key={k}><span>{k}</span><strong>{v}</strong></div>)}</div></section>;
}
function Chips({ items, value, onChange }) {
  return <div className="pw-chips" role="group" aria-label="Show">{items.map(([k, label, n]) => <button type="button" key={k} className={k === value ? 'on' : ''} aria-pressed={k === value} onClick={() => onChange(k)}>{label} {n}</button>)}</div>;
}
function Cover({ q }) {
  const w = (v) => `${Math.max(0, Math.min(100, (v / q.need) * 100))}%`;
  return <div className="pw-cover" aria-hidden="true"><i className="stock" style={{ width: w(q.stock) }} /><i className="got" style={{ width: w(q.received) }} /><i className="due" style={{ width: w(q.onOrder) }} /></div>;
}

function Requirements({ rows, opened, reload }) {
  const [show, setShow] = useState('all');
  const [modal, setModal] = useState(() => (rows.some((q) => q.id === opened) ? { kind: 'view', id: opened } : null));
  const nav = useNavigate();
  const toast = useToast();
  const [run] = useAction();
  const copyTable = useCopyTable();
  const open = rows.filter((q) => q.left > 0);
  const list = rows.filter((q) => show === 'all' || (show === 'todo') === (q.left > 0))
    .sort((a, b) => (a.left > 0 ? 0 : 1) - (b.left > 0 ? 0 : 1) || (a.needed_by || '9').localeCompare(b.needed_by || '9') || a.id.localeCompare(b.id));
  const close = () => setModal(null);
  const start = (kind, id) => run(async () => { setModal({ kind, q: await api.get(`/purchase/requirements/${id}`) }); });
  const copy = () => copyTable([['Requirement', 'Material', 'Unit', 'Required', 'In stock', 'Received', 'On order (PO)', 'To buy', 'Needed by', 'Deliver to', 'Source'],
    ...rows.map((q) => [q.id, q.material, q.unit, q.need, q.stock, q.received, q.onOrder, q.left, q.needed_by, DELIVER_TO[q.plant], sourceOf(q)])]);
  return (
    <>
      <Summary label="Estimated spend to cover" value={sum(open, 'cost')} figures={[['Items needed', rows.length], ['Still to buy', open.length], ['Covered', rows.length - open.length]]} />
      <Chips value={show} onChange={setShow} items={[['all', 'All', rows.length], ['todo', 'To buy', open.length], ['ok', 'Covered', rows.length - open.length]]} />
      {list.length ? list.map((q) => (
        <div className="pw-need" key={q.id}>
          <button type="button" onClick={() => setModal({ kind: 'view', id: q.id })}>
            <span className="h"><Tag name={q.material} group={q.category} />
              <span className="t"><b>{q.material}</b><small>{q.id} · Required {n0(q.need)} {q.unit} · In stock {n0(q.stock)} · Ordered {n0(q.received + q.onOrder)}</small></span>
              <span className="a"><b>{q.left ? `${n0(q.left)} ${q.unit}` : '✓'}</b><State q={q} /></span></span>
            <Cover q={q} />
            <small className={q.left > 0 && q.needed_by && q.needed_by < today() ? 'pw-up' : ''}>{q.left > 0 && `${needText(q.needed_by)} · `}{DELIVER_TO[q.plant]} · {sourceOf(q)}</small>
          </button>
          {q.left > 0 && <button type="button" className="go" onClick={() => start('order', q.id)}><Plus size={16} aria-hidden="true" />Create PO</button>}
        </div>
      )) : <p className="pw-empty">No requirements here.</p>}
      <div className="pw-pair"><Btn kind="ghost" icon={Download} onClick={() => run(() => downloadCsv('/purchase/requirements', 'purchase-requirements.csv'))}>Download</Btn><Btn kind="ghost" icon={Copy} onClick={copy}>Copy list</Btn></div>
      <p className="pw-note">Requirements come from Production material requests and Inventory low-stock alerts. Purchase orders and recorded purchases are counted against each requirement automatically.</p>
      {modal?.kind === 'view' && <RequirementView id={modal.id} onClose={close} onOrder={() => start('order', modal.id)} onDirect={() => start('buy', modal.id)} />}
      {modal?.kind === 'order' && <OrderForm q={modal.q} onClose={close} onSaved={(po) => { toast(`${po.id} created. Approve it to send it.`); nav(`/purchase-orders/${po.id}`); }} />}
      {modal?.kind === 'buy' && <PurchaseForm start={{ requirement: modal.q, material_id: modal.q.material_id, qty: String(modal.q.left), supplier_id: modal.q.last?.supplier_id ?? null }} onClose={close} onSaved={() => { close(); reload(); }} />}
    </>
  );
}

function RequirementView({ id, onClose, onOrder, onDirect }) {
  const state = useAsync(() => api.get(`/purchase/requirements/${id}`), [id]);
  return (
    <Modal className="pw" title={state.data?.material || 'Requirement'} subtitle={id} onClose={onClose}>
      <Async state={state}>{(q) => {
        const u = (v) => `${n0(v)} ${q.unit}`;
        return (
          <>
            <div className="pw-who"><Tag name={q.material} group={q.category} /><span className="t"><b>{q.material}</b><small>{sourceOf(q)}</small></span><State q={q} /></div>
            <div className="pw-big"><b>{q.left ? u(q.left) : '✓'}</b><small>{q.left ? `To buy · ${needText(q.needed_by)}` : 'Fully covered by stock, receipts and orders.'}</small></div>
            <Cover q={q} />
            <div className="pw-legend"><span><i className="stock" />In stock</span><span><i className="got" />Received</span><span><i className="due" />On order (PO)</span><span><i />Still to buy</span></div>
            <div className="pw-four"><Stats items={[['Required', u(q.need)], ['In stock when raised', u(q.stock)], ['Received', u(q.received)], ['On order (PO)', u(q.onOrder)]]} /></div>
            {q.left > 0 && <div className="pw-pair"><Btn kind="ghost" onClick={onDirect}>Record a direct purchase</Btn><Btn kind="ok" icon={Plus} onClick={onOrder}>Create purchase order</Btn></div>}
            <h3 className="pw-sec">Needed for</h3>
            <Rows items={q.uses.map((x, i) => [<span key={i}>{x.kind === 'production' ? x.ref : 'Low stock alert'}<small className="pw-line2">{x.kind === 'production' ? x.label : `Reorder level ${number(x.level)} ${q.unit}`}</small></span>, u(x.qty)])} />
            <h3 className="pw-sec">Purchase orders</h3>
            {q.orders.length ? <Rows items={q.orders.map((o) => [<span key={o.id}><Link to={`/purchase-orders/${o.id}`}>{o.id}</Link> · {nameCase(o.supplier)}<small className="pw-line2">{number(o.qty)} {o.unit} × {rate(o.rate)}</small></span>, <Badge key="s">{statusLabel(o.status)}</Badge>])} /> : <p className="pw-muted">No purchase order yet.</p>}
            <h3 className="pw-sec">Received since request</h3>
            {q.buys.length ? <Rows items={q.buys.map((p) => [<span key={p.id}>{date(p.date)}<small className="pw-line2">{[nameCase(p.supplier), p.bill_no, p.po_id].filter(Boolean).join(' · ') || p.id}</small></span>, `${number(p.qty)} ${p.unit}`])} /> : <p className="pw-muted">Nothing received yet.</p>}
            <h3 className="pw-sec">Details</h3>
            <Rows items={[['Deliver to', DELIVER_TO[q.plant]], ['Last supplier', nameCase(q.last?.name) || '—'], ...(q.left ? [['Estimated cost', money(q.cost)]] : []), ...(q.request_id ? [['Production request', q.request_id]] : [])]} />
          </>
        );
      }}</Async>
    </Modal>
  );
}

function Orders({ rows }) {
  const [show, setShow] = useState('all');
  const [q, setQ] = useState('');
  const nav = useNavigate();
  const [run] = useAction();
  const copyTable = useCopyTable();
  const words = q.trim().toLowerCase();
  const count = (g) => rows.filter((o) => poGroup(o) === g).length;
  const list = rows.filter((o) => (show === 'all' || poGroup(o) === show) && [o.id, o.supplier_name, ...o.lines.flatMap((l) => [l.name, l.requirement_id])].join(' ').toLowerCase().includes(words)).sort((a, b) => b.id.localeCompare(a.id));
  const copy = () => copyTable([['PO no.', 'Requirement', 'PO date', 'Expected delivery', 'Supplier', 'Deliver to', 'Material', 'Qty', 'Unit', 'Rate', 'Amount', 'GST %', 'Total', 'Received', 'Pending', 'Status', 'Note'],
    ...rows.flatMap((o) => o.lines.map((l) => [o.id, l.requirement_id, o.po_date, o.committed_date, o.supplier_name, o.deliver_to, l.name, l.qty, l.unit, l.rate, l.amount.toFixed(2), l.gst_pct, (l.amount + l.gst).toFixed(2), l.received, l.pending, statusLabel(o.status), o.negotiation_notes]))]);
  return (
    <>
      <Summary label="Value pending delivery, incl. GST" value={sum(rows, 'pendingValue')} figures={[['Open', count('open')], ['Delivery overdue', rows.filter((o) => o.late).length], ['Received', count('done')]]} />
      <SearchBox value={q} onChange={setQ} placeholder="Search PO no., material or supplier" />
      <Chips value={show} onChange={setShow} items={[['all', 'All', rows.length], ['open', 'Open', count('open')], ['done', 'Received', count('done')], ['closed', 'Closed', count('closed')]]} />
      {list.length ? list.map((o) => {
        const [l] = o.lines;
        const part = o.lines.reduce((a, x) => a + Math.min(1, x.received / x.qty), 0) / o.lines.length;
        return (
          <div className="pw-need" key={o.id}>
            <button type="button" onClick={() => nav(`/purchase-orders/${o.id}`)}>
              <span className="h"><Tag name={l.name} group={l.category} />
                <span className="t"><b>{o.lines.map((x) => x.name).join(', ')}</b><small>{o.id} · {nameCase(o.supplier_name)} · {o.deliver_to}</small><small>{o.lines.length === 1 ? `${number(l.qty)} ${l.unit} × ${rate(l.rate)}` : `${o.lines.length} materials`}{o.aboveListRate && <span className="pw-up"> · above list rate</span>}</small></span>
                <span className="a"><b>{money(o.total)}</b><Badge>{statusLabel(o.status)}</Badge></span></span>
              <div className="pw-cover" aria-hidden="true"><i className="got" style={{ width: `${part * 100}%` }} /></div>
              <small className={o.late ? 'pw-up' : ''}>{o.pendingValue > 0 && `${dueText(o.committed_date)} · `}{o.lines.length === 1 ? `${number(l.received)} of ${number(l.qty)} ${l.unit} received` : `${o.lines.filter((x) => x.received >= x.qty).length} of ${o.lines.length} materials received`}</small>
            </button>
          </div>
        );
      }) : <p className="pw-empty">{rows.length ? 'No purchase orders match.' : 'No purchase orders yet. Open a requirement and choose Create PO.'}</p>}
      {rows.length > 0 && <div className="pw-pair"><Btn kind="ghost" icon={Download} onClick={() => run(() => downloadCsv('/purchase/orders', 'purchase-orders.csv'))}>Download</Btn><Btn kind="ghost" icon={Copy} onClick={copy}>Copy list</Btn></div>}
      <p className="pw-note">When material arrives, open its order and choose Receive material. That saves the purchase with its bill and updates the order, the requirement and the stock.</p>
    </>
  );
}
