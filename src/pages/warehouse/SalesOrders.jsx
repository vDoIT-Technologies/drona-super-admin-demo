import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { Panel, Pills, Status } from '../../components/production.jsx';
import { Async, Button, Modal, PageHeader, Table, useAction, useAsync } from '../../components/ui.jsx';
import { number } from '../../format.js';
import * as warehouse from '../../services/warehouse.js';
import { SUBTITLE } from './shared.js';

export default function SalesOrders() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('status') || 'Pending';
  const setTab = (s) => setParams(s === 'Pending' ? {} : { status: s });
  const [openId, setOpenId] = useState(null);
  const navigate = useNavigate();
  const state = useAsync(warehouse.listOrders, []);
  const [run, busy] = useAction();
  const all = state.data || [];
  const order = all.find((o) => o.id === openId);

  const simulate = async () => { if (await run(warehouse.simulateOrder, 'New sales order received')) { setTab('Pending'); state.reload(); } };
  const reserve = async () => { if (await run(() => warehouse.reserveOrder(order.id), `Stock reserved for ${order.id}`)) { setOpenId(null); setTab('Reserved'); state.reload(); } };
  const pack = () => navigate(`/warehouse/packing?order=${order.id}`);
  const pick = async () => { if (await run(() => warehouse.startPicking(order.id), `Picking started for ${order.id}`)) pack(); };
  return (
    <div className="pd">
      <PageHeader title="Sales Orders" subtitle={SUBTITLE} actions={<Button variant="primary" disabled={busy} onClick={simulate}><Plus size={14} />Simulate Order</Button>} />
      <Pills label="Status" value={tab} onChange={setTab} options={warehouse.ORDER_STATUSES.map((s) => [s, all.filter((o) => o.status === s).length])} />
      <Panel flush><Async state={state}>{(rows) => (
        <Table rows={rows.filter((o) => o.status === tab)} empty={`No orders in ${tab}.`} columns={[
          { label: 'Order', sort: 'id', render: (o) => <b className="navy nowrap">{o.id}</b> },
          { label: 'Dealer', sort: 'dealer', render: (o) => <><b>{o.dealer}</b><div className="muted small">{o.city}</div></> },
          { label: 'Items', render: (o) => o.items.map((i) => <div key={i.sku} className="small">{number(i.qty)}× {i.name} {i.pack}</div>) },
          { label: 'Status', render: (o) => <Status>{o.status}</Status> },
          { label: 'Action', align: 'right', render: (o) => <Button size="sm" onClick={() => setOpenId(o.id)}>Open</Button> },
        ]} />
      )}</Async></Panel>
      {order && (
        <Modal className="pd" title={`${order.id} — ${order.dealer}`} subtitle={`${order.city} · ${order.status}`} onClose={() => setOpenId(null)}
          footer={<>
            <Button onClick={() => setOpenId(null)}>Close</Button>
            {['Pending', 'Stock Shortage'].includes(order.status) && order.items.every((i) => i.avail >= i.qty) && <Button variant="primary" disabled={busy} onClick={reserve}>Map &amp; Reserve Stock</Button>}
            {order.status === 'Reserved' && <Button variant="primary" disabled={busy} onClick={pick}>Start Picking &amp; Packing</Button>}
            {['Picking', 'Packing'].includes(order.status) && <Button variant="primary" onClick={pack}>Open Packing</Button>}
          </>}>
          <Table rows={order.items} rowKey={(i) => i.sku} columns={[
            { label: 'Product', render: (i) => <b>{i.name} {i.pack}</b> },
            { label: 'Ordered', align: 'right', render: (i) => number(i.qty) },
            { label: 'In Stock', align: 'right', render: (i) => <b className={i.avail >= i.qty ? 'green-text' : 'red-text'}>{number(i.avail)}</b> },
          ]} />
        </Modal>
      )}
    </div>
  );
}
