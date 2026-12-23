import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { Async, useAsync } from '../../components/ui.jsx';
import { Blob, Chevron, DealerPage, Icon, dayMonth, round, rupees, sqlDate, useReorder } from './shared.jsx';
import { ICONS, PAYMENTS } from './text.js';

// The ERP has more order steps than a dealer needs: they see Placed → On the way → Delivered.
const stepOf = (o) => (['Delivered', 'Closed'].includes(o.status) ? 2 : ['Dispatched', 'In Transit'].includes(o.status) ? 1 : 0);
const STEPS = [['placed', ICONS.box], ['dispatched', ICONS.truck], ['delivered', ICONS.check]];
const ATTENTION = { 'On Hold': 'onHold', 'Changes Requested': 'changes', Rejected: 'rejected' };

// Payments are not recorded in the ERP yet. As in the prototype, UPI is paid when ordering; the rest is due until
// the order is closed (cash or cheque: until it is delivered).
export function paymentOf(o) {
  if (!o.payment_mode || o.status === 'Rejected') return null;
  if (o.payment_mode === 'UPI' || o.status === 'Closed' || (o.payment_mode === 'Cash on delivery' && o.status === 'Delivered')) return { paid: true };
  const days = { 'Dealer credit': 30, 'Bank transfer': 3 }[o.payment_mode];
  return { paid: false, by: days ? new Date(sqlDate(o.created_at).getTime() + days * 864e5) : null };
}
export function PayPill({ o, t }) {
  const p = paymentOf(o);
  return p && <span className={`dl-pill ${p.paid ? 'done' : 'due'}`}>{p.paid ? t.paid : t.due}</span>;
}
const StatusPill = ({ o, t }) => (ATTENTION[o.status] ? <span className="dl-pill warn">{t[ATTENTION[o.status]]}</span> : <span className={`dl-pill s${stepOf(o)}`}>{t[STEPS[stepOf(o)][0]]}</span>);

const FILTERS = [['all', () => true], ['onWay', (o) => o.status !== 'Rejected' && stepOf(o) < 2], ['delivered', (o) => stepOf(o) === 2], ['dueF', (o) => paymentOf(o)?.paid === false]];

export default function DealerOrders() {
  const [filter, setFilter] = useState('all');
  return (
    <DealerPage title={({ t }) => t.orders}>{({ t, lang, orders }) => {
      if (!orders.length) return <p className="dl-empty">{t.noOrders}</p>;
      const rows = orders.filter(FILTERS.find(([k]) => k === filter)[1]);
      return (
        <>
          <div className="dl-chips">{FILTERS.map(([k, test]) => <button type="button" key={k} className={k === filter ? 'on' : ''} aria-pressed={k === filter} onClick={() => setFilter(k)}>{t[k]} <span>{orders.filter(test).length}</span></button>)}</div>
          {!rows.length && <p className="dl-empty">{t.noneF}</p>}
          {rows.map((o) => (
            <Link className="dl-row" key={o.id} to={`/dealer/orders/${o.id}`}>
              <span className={`dl-sti s${stepOf(o)}`}><Icon d={STEPS[stepOf(o)][1]} /></span>
              <span className="t"><b>{round(o.subtotal)}</b><small>{o.id} · {dayMonth(sqlDate(o.created_at), lang)} · {t.items(o.line_count)}</small><span className="dl-pills"><StatusPill o={o} t={t} /><PayPill o={o} t={t} /></span></span>
              <Chevron />
            </Link>
          ))}
        </>
      );
    }}</DealerPage>
  );
}

export function DealerOrder() {
  const { id } = useParams();
  const state = useAsync(() => api.get(`/orders/${id}`), [id]);
  return (
    <DealerPage title={() => id} back="/dealer/orders">{(d) => (
      <Async state={state}>{(o) => (o.dealer_id === d.dealer.id ? <Order d={d} o={o} /> : <p className="dl-empty">{d.t.noneF}</p>)}</Async>
    )}</DealerPage>
  );
}

function Order({ d, o }) {
  const { t, lang } = d;
  const reorder = useReorder(d);
  const pay = paymentOf(o); const look = PAYMENTS[o.payment_mode];
  const note = ATTENTION[o.status] && [...o.events].reverse().find((e) => e.status === o.status)?.note;
  return (
    <>
      {ATTENTION[o.status] ? <div className="dl-warn"><b>{t[ATTENTION[o.status]]}</b>{note && <p>{note}</p>}</div>
        : <div className="dl-track">{STEPS.map(([k, icon], i) => <div key={k} className={i <= stepOf(o) ? 'on' : ''}><Icon d={icon} />{t[k]}</div>)}</div>}
      {o.lines.map((l) => (
        <div className="dl-item" key={l.id}><Blob name={l.shade || l.item_name} />
          <div className="t"><b>{l.shade || l.item_name}</b><p>{l.brand} · <b>{l.pack_size}</b> · {l.qty} × {rupees(l.unit_price)}</p><strong>{rupees(l.amount)}</strong></div></div>
      ))}
      <dl className="dl-bill">
        <div><dt>{t.price}</dt><dd>{rupees(o.subtotal)}</dd></div><div><dt>{t.gst}</dt><dd>{rupees(o.gst)}</dd></div>
        <div className="big"><dt>{t.total}</dt><dd>{round(o.total)}</dd></div>
      </dl>
      {pay && look && (
        <div className="dl-payrow"><span className="pi" style={{ background: look.color }}><Icon d={look.icon} w={2} /></span>
          <span className="t"><b>{t.payment}: {t[look.text]}</b><small>{pay.paid ? t.paid : pay.by ? t.dueOn(dayMonth(pay.by, lang)) : t.onDelivery}</small></span><PayPill o={o} t={t} /></div>
      )}
      <button type="button" className="dl-btn ghost" onClick={() => reorder(o.id)}><Icon d={ICONS.repeat} />{t.repeatBtn}</button>
    </>
  );
}
