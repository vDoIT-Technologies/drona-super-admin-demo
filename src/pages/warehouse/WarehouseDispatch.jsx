import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Panel, Pills, SourceTag, Status } from '../../components/production.jsx';
import { Async, Button, Empty, Modal, PageHeader, useAction, useAsync } from '../../components/ui.jsx';
import * as warehouse from '../../services/warehouse.js';
import { SUBTITLE } from './shared.js';

const READY = warehouse.DISPATCH_TABS[0];
const loadAll = async () => {
  const [orders, sent] = await Promise.all([warehouse.listOrders(), warehouse.listDispatches()]);
  return { ready: orders.filter((o) => o.status === READY), sent };
};

export default function WarehouseDispatch() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('status') || READY;
  const setTab = (s) => setParams(s === READY ? {} : { status: s });
  const [sending, setSending] = useState(null);
  const state = useAsync(loadAll, []);
  const [run, busy] = useAction();
  const count = (s) => (s === READY ? state.data?.ready : state.data?.sent.filter((d) => d.status === s))?.length ?? 0;
  const advance = async (d, to) => { if (await run(() => warehouse.advanceDispatch(d.id), `${d.id} marked ${to}`)) state.reload(); };
  return (
    <div className="pd">
      <PageHeader title="Dispatch to Dealers" subtitle={SUBTITLE} />
      <Pills label="Status" value={tab} onChange={setTab} options={warehouse.DISPATCH_TABS.map((s) => [s, count(s)])} />
      <Async state={state}>{({ ready, sent }) => {
        const rows = tab === READY ? ready : sent.filter((d) => d.status === tab);
        if (!rows.length) return <Panel><Empty>{tab === READY ? 'No packed orders waiting.' : 'No shipments here.'}</Empty></Panel>;
        return <div className="pd-cards">{rows.map((r) => (tab === READY ? (
          <Panel key={r.id}>
            <div className="pd-between top"><div><b className="navy">{r.id}</b><p><b>{r.dealer} · {r.city}</b></p><p className="muted small">{r.boxes} box(es)</p></div><Status>{r.status}</Status></div>
            <Button variant="primary" onClick={() => setSending(r)}>Dispatch (Own Truck / Dooper Transport)</Button>
          </Panel>
        ) : (
          <Panel key={r.id}>
            <div className="pd-between top"><div><b>{r.id}</b> <SourceTag source={r.carrier === 'Own Truck' ? 'Plant A' : ''}>{r.carrier}</SourceTag><p>{r.dealer} · {r.orderId}</p></div><Status>{r.status}</Status></div>
            <dl className="pd-facts">{[['Vehicle', r.vehicle], ['Driver', r.driver], ['LR / Bilty', r.lrNo], ['Boxes', r.boxes]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            {r.status === 'Dispatched' && <div className="pd-end"><Button size="sm" variant="primary" disabled={busy} onClick={() => advance(r, 'In Transit')}>Mark In Transit</Button></div>}
            {r.status === 'In Transit' && <div className="pd-end"><Button size="sm" variant="ok" disabled={busy} onClick={() => advance(r, 'Delivered')}>Confirm Delivered</Button></div>}
          </Panel>
        )))}</div>;
      }}</Async>
      {sending && <DispatchForm order={sending} onClose={() => setSending(null)} onDone={() => { setSending(null); setTab('Dispatched'); state.reload(); }} />}
    </div>
  );
}

function DispatchForm({ order: o, onClose, onDone }) {
  const [carrier, setCarrier] = useState(warehouse.CARRIERS[0]);
  const [f, setF] = useState({ vehicle: carrier.vehicle, driver: 'Vikram Choudhary', lrNo: '' });
  const [run, busy] = useAction();
  const choose = (c) => { setCarrier(c); setF((old) => ({ ...old, vehicle: c.vehicle, lrNo: '' })); };
  const field = (key, label, more) => <label className="pd-field"><span>{label}</span><input value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} {...more} /></label>;
  const save = async () => { if (await run(() => warehouse.dispatchOrder(o.id, { ...f, carrier: carrier.name }), `${o.id} dispatched via ${carrier.name}`)) onDone(); };
  return (
    <Modal className="pd" title={`Dispatch ${o.id}`} subtitle={`${o.dealer}, ${o.city}`} onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || !f.vehicle.trim() || !f.driver.trim()} onClick={save}>Confirm Dispatch</Button></>}>
      <div className="pd-carriers" role="group" aria-label="Carrier">{warehouse.CARRIERS.map((c) => <button type="button" key={c.name} className={c === carrier ? 'on' : ''} aria-pressed={c === carrier} onClick={() => choose(c)}><b>{c.name}</b><span>{c.hint}</span></button>)}</div>
      <div className="pd-form two">
        {field('vehicle', 'Vehicle No.')}
        {field('driver', 'Driver Name')}
      </div>
      {carrier.lr && field('lrNo', 'Dooper LR / Bilty Number', { placeholder: 'DPR-2612-8899' })}
    </Modal>
  );
}
