import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, qs } from '../api.js';
import { Async, Badge, Button, Card, Field, Modal, Note, PageHeader, Tabs, Table, ToConfirm, useAction, useAsync } from '../components/ui.jsx';
import { dateTime, money, nameCase } from '../format.js';
import { NoteModal } from './OrderDetail.jsx';

export default function Rewards() {
  const [tab, setTab] = useState('levels');
  return (
    <>
      <PageHeader title="Rewards" subtitle="Dealer App: purchase-based reward levels, the gifts and services each level unlocks, and dealer requests." />
      <Note>Reward levels and benefits come from the Dealer App prototype. Level is based on the dealer's purchases from delivered and closed orders. <ToConfirm>Scheme rules, purchase period and benefit values to confirm with client</ToConfirm></Note>
      <div style={{ height: 12 }} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'levels', label: 'Levels & benefits' }, { value: 'claims', label: 'Dealer requests' }, { value: 'dealers', label: 'Dealer levels' }]} />
      {tab === 'levels' && <Levels />}
      {tab === 'claims' && <Claims />}
      {tab === 'dealers' && <DealerLevels />}
    </>
  );
}

function Levels() {
  const state = useAsync(() => api.get('/rewards/tiers'), []);
  const [modal, setModal] = useState(null);
  const done = () => { setModal(null); state.reload(); };
  return (
    <Async state={state}>{(d) => (
      <>
        <div className="grid grid-3">
          {d.tiers.map((t) => (
            <Card key={t.id} title={t.name} actions={<Button size="sm" variant="ghost" onClick={() => setModal({ kind: 'tier', t })}>Edit</Button>}>
              <p className="muted" style={{ marginBottom: 10 }}>From {money(t.min_purchase)} in purchases</p>
              <div className="stack">
                {t.benefits.length === 0 && <span className="muted small">No benefits</span>}
                {t.benefits.map((b) => (
                  <div key={b.id} className="row gap">
                    <span className="grow"><strong className={b.active ? '' : 'muted'}>{b.name}</strong> <span className="chip">{b.type}</span>{b.detail && <div className="small muted">{b.detail}</div>}</span>
                    {!b.active && <Badge tone="grey">Off</Badge>}
                    <Button size="sm" variant="ghost" onClick={() => setModal({ kind: 'benefit', b, types: d.types })}>Edit</Button>
                  </div>
                ))}
                <Button size="sm" onClick={() => setModal({ kind: 'benefit', b: { tier_id: t.id, active: 1 }, types: d.types })}>Add benefit</Button>
              </div>
            </Card>
          ))}
        </div>
        {modal?.kind === 'tier' && <TierModal t={modal.t} onClose={() => setModal(null)} onDone={done} />}
        {modal?.kind === 'benefit' && <BenefitModal b={modal.b} types={modal.types} onClose={() => setModal(null)} onDone={done} />}
      </>
    )}</Async>
  );
}

function TierModal({ t, onClose, onDone }) {
  const [name, setName] = useState(t.name);
  const [min, setMin] = useState(String(t.min_purchase));
  const [run, busy] = useAction();
  const save = async () => { if (await run(() => api.put(`/rewards/tiers/${t.id}`, { name, minPurchase: Number(min) }), 'Level saved')) onDone(); };
  return (
    <Modal title={`Edit ${t.name}`} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Save</Button></>}>
      <div className="stack">
        <Field label="Level name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Minimum purchases (₹)"><input className="input" type="number" min="0" value={min} onChange={(e) => setMin(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function BenefitModal({ b, types, onClose, onDone }) {
  const [f, setF] = useState({ type: b.type || types[0], name: b.name || '', detail: b.detail || '', active: !!b.active });
  const [run, busy] = useAction();
  const save = async () => {
    const fn = b.id ? () => api.patch(`/rewards/benefits/${b.id}`, f) : () => api.post('/rewards/benefits', { ...f, tierId: b.tier_id });
    if (await run(fn, 'Benefit saved')) onDone();
  };
  return (
    <Modal title={b.id ? 'Edit benefit' : 'Add benefit'} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!f.name.trim()} onClick={save}>Save</Button></>}>
      <div className="stack">
        <Field label="Type"><select className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{types.map((t) => <option key={t}>{t}</option>)}</select></Field>
        <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Detail"><input className="input" value={f.detail} onChange={(e) => setF({ ...f, detail: e.target.value })} /></Field>
        {b.id && <label className="row gap-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Shown to dealers</label>}
      </div>
    </Modal>
  );
}

function Claims() {
  const [status, setStatus] = useState('Requested');
  const state = useAsync(() => api.get(`/rewards/claims${qs({ status })}`), [status]);
  const [run, busy] = useAction();
  const [rejecting, setRejecting] = useState(null);
  const act = async (c, action, body, msg) => { if (await run(() => api.post(`/rewards/claims/${c.id}/${action}`, body), msg)) { setRejecting(null); state.reload(); } };
  return (
    <>
      <Tabs value={status} onChange={setStatus} tabs={['Requested', 'Approved', 'Delivered', 'Rejected', ''].map((s) => ({ value: s, label: s || 'All' }))} />
      <Card pad={false}>
        <Async state={state}>{(rows) => (
          <Table list rows={rows} empty="No requests" columns={[
            { label: 'Dealer', sort: 'dealer_name', render: (c) => <Link to={`/dealers/${c.dealer_id}`}>{c.dealer_name}</Link> },
            { label: 'Benefit', sort: 'benefit_name', render: (c) => <>{c.benefit_name} <span className="chip">{c.type}</span></> },
            { key: 'tier_name', label: 'Level' },
            { label: 'Requested', sort: 'requested_at', render: (c) => dateTime(c.requested_at) },
            { label: 'Status', sort: 'status', render: (c) => <Badge>{c.status}</Badge> },
            { key: 'note', label: 'Note' },
            { label: 'Decided', sort: 'decided_at', render: (c) => (c.decided_at ? <>{dateTime(c.decided_at)}<div className="small muted">{c.decided_by_name}</div></> : '—') },
            { label: '', render: (c) => (
              <div className="row gap-sm">
                {c.status === 'Requested' && <><Button size="sm" variant="primary" loading={busy} onClick={() => act(c, 'approve', {}, 'Approved')}>Approve</Button><Button size="sm" variant="danger" onClick={() => setRejecting(c)}>Reject</Button></>}
                {c.status === 'Approved' && <Button size="sm" loading={busy} onClick={() => act(c, 'deliver', {}, 'Marked delivered')}>Record delivery</Button>}
              </div>
            ) },
          ]} />
        )}</Async>
      </Card>
      {rejecting && <NoteModal title="Reject request" label="Reason" busy={busy} onClose={() => setRejecting(null)} onSave={(note) => act(rejecting, 'reject', { note }, 'Rejected')} />}
    </>
  );
}

function DealerLevels() {
  const state = useAsync(() => api.get('/rewards/dealers'), []);
  return (
    <Card pad={false}>
      <Async state={state}>{(rows) => (
        <Table list rows={rows} empty="No dealer has a delivered order yet" columns={[
          { label: 'Dealer', sort: 'account_name', render: (d) => <Link to={`/dealers/${d.id}`}>{d.account_name}</Link> }, { key: 'group_name', label: 'Salesperson', render: (r) => nameCase(r.group_name) || '—' },
          { label: 'Purchases', sort: 'purchases', align: 'right', render: (d) => money(d.purchases) },
          { label: 'Level', sort: (d) => d.tier?.name, render: (d) => (d.tier ? <Badge>{d.tier.name}</Badge> : '—') },
          { label: 'To next level', sort: (d) => (d.next ? d.toNext : null), render: (d) => (d.next ? `${money(d.toNext)} to ${d.next.name}` : 'Top level') },
        ]} />
      )}</Async>
    </Card>
  );
}
