import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { Async, Badge, Bars, Button, Card, KeyValues, Note, PageHeader, Table, ToConfirm, useAction, useAsync } from '../components/ui.jsx';
import { crore, date, dateTime, money, nameCase } from '../format.js';
import { DealerForm } from './Dealers.jsx';

export default function DealerDetail() {
  const { id } = useParams();
  const state = useAsync(() => api.get(`/dealers/${id}`), [id]);
  const meta = useAsync(() => api.get('/dealers/meta'), []);
  return <Async state={state}>{(d) => <Body d={d} meta={meta.data} setDealer={state.setData} />}</Async>;
}

function Body({ d, meta, setDealer }) {
  const [editing, setEditing] = useState(false);
  const [run, busy] = useAction();
  const step = async (action, msg) => { const out = await run(() => api.post(`/dealers/${d.id}/${action}`), msg); if (out) setDealer(out); };
  return (
    <>
      <PageHeader crumbs={[{ label: 'Dealers', to: '/dealers' }, { label: d.account_name }]} title={d.account_name}
        subtitle={[d.city, nameCase(d.state), nameCase(d.group_name)].filter(Boolean).join(' · ')}
        actions={<>
          <Button onClick={() => setEditing(true)}>Edit details</Button>
          {d.status === 'Created' && <Button variant="primary" loading={busy} onClick={() => step('review', 'Account reviewed')}>Mark reviewed</Button>}
          {['Reviewed', 'Access Disabled'].includes(d.status) && <Button variant="primary" loading={busy} onClick={() => step('activate', 'Dealer App access activated')}>Activate Dealer App access</Button>}
          {d.status === 'Active' && <Button variant="danger" loading={busy} onClick={() => step('disable', 'Dealer App access disabled')}>Disable access</Button>}
        </>} />
      <div className="stack">
        {d.stateNeedsCorrection && <Note tone="warn">The State field holds “{nameCase(d.state) || 'nothing'}”, which came from the sales analysis sheet. Edit the dealer to set the correct state.</Note>}
        <div className="grid grid-side">
          <div className="stack">
            <Card title="Dealer details" actions={<Badge>{d.status}</Badge>}>
              <KeyValues items={[
                ['Contact person', d.contact_person], ['Phone', d.phone], ['Email', d.email], ['Address', d.address], ['GSTIN', d.gstin],
                ['City', d.city], ['State', nameCase(d.state)], ['Salesperson', nameCase(d.group_name)], ['CAT', d.cat],
                ['Credit limit', d.credit_limit != null ? money(d.credit_limit) : null], ['Credit in use', money(d.creditUsed)],
                ['Reviewed', dateTime(d.reviewed_at)], ['Access activated', dateTime(d.activated_at)],
              ]} />
            </Card>
            <Card title="Orders in the ERP" pad={false}>
              <Table rows={d.orders} empty="No orders yet" columns={[
                { label: 'Order', render: (o) => <Link to={`/orders/${o.id}`}>{o.id}</Link> }, { label: 'Status', render: (o) => <Badge>{o.status}</Badge> },
                { key: 'payment_mode', label: 'Payment' }, { label: 'Total', render: (o) => money(o.total), align: 'right' }, { label: 'Placed', render: (o) => date(o.created_at) },
              ]} />
            </Card>
          </div>
          <div className="stack">
            <Card title="Nett Sale Amt (FY 23-26)">
              {d.salesHistory.length ? <Bars rows={d.salesHistory} value={(x) => x.nett_sale_amt} label={(x) => `FY ${x.fy}`} format={crore} /> : <p className="muted">No sales in the sheet</p>}
              <p className="muted small" style={{ marginTop: 10 }}>Total {crore(d.total_sales)} · from the sales analysis sheet</p>
            </Card>
            <Card title="Reward level" actions={<ToConfirm>Rules to confirm</ToConfirm>}>
              <div className="stack">
                <div className="row"><span className="grow">Level</span><strong>{d.reward.tier?.name || '—'}</strong></div>
                <div className="row"><span className="grow">Eligible purchases (delivered orders)</span><strong>{money(d.reward.purchases)}</strong></div>
                {d.reward.next && <div className="row"><span className="grow">To reach {d.reward.next.name}</span><strong>{money(d.reward.toNext)}</strong></div>}
                {d.claims.map((c) => <div key={c.id} className="row gap"><span className="grow">{c.benefit_name}</span><Badge>{c.status}</Badge></div>)}
              </div>
            </Card>
          </div>
        </div>
      </div>
      {editing && <DealerForm dealer={d} meta={meta} onClose={() => setEditing(false)} onSaved={(out) => { setDealer(out); setEditing(false); }} />}
    </>
  );
}
