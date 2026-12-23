import { Link } from 'react-router-dom';
import { ClipboardCheck, FlaskConical, Microscope, PackageCheck, PackageX, ReceiptText, ShoppingCart, Truck } from 'lucide-react';
import { api } from '../api.js';
import { Async, Badge, Bars, Card, Empty, PageHeader, Stat, Table, useAsync } from '../components/ui.jsx';
import { crore, dateTime, money, number } from '../format.js';

export default function Dashboard() {
  const state = useAsync(() => api.get('/dashboard'), []);
  return (
    <>
      <PageHeader title="Dashboard" subtitle="Full visibility across sales, production, inventory, warehouse operations and all activities." />
      <Async state={state}>{(d) => <Body d={d} />}</Async>
    </>
  );
}

function Body({ d }) {
  const alerts = d.alerts;
  const alertCount = alerts.lowFinishedGoods.length + alerts.lowRawMaterials.length + alerts.lowBoxes.length + d.purchase.overdue.length;
  const plantStatus = (plant) => d.production.byPlant.filter((x) => x.plant === plant);
  return (
    <div className="stack">
      <div className="grid grid-4">
        <Stat icon={ClipboardCheck} tint="blue" label="Orders waiting for Sales approval" value={d.orders.awaitingApproval} to="/orders?status=Placed" tone={d.orders.awaitingApproval ? 'amber' : undefined} />
        <Stat icon={PackageX} tint="green" label="Approved orders short of stock" value={d.orders.awaitingStock} to="/orders?status=Approved" tone={d.orders.awaitingStock ? 'red' : undefined} />
        <Stat icon={PackageCheck} tint="purple" label="To pack · to dispatch" value={`${d.orders.toPack} · ${d.orders.toDispatch}`} to="/dispatch" />
        <Stat icon={Truck} tint="blue" label="In transit" value={d.orders.inTransit} hint={`${d.orders.deliveredToday} delivered today`} to="/dispatch" />
      </div>
      <div className="grid grid-4">
        <Stat icon={ShoppingCart} tint="green" label="Orders today" value={d.orders.today} hint={money(d.orders.valueToday)} to="/orders" />
        <Stat icon={FlaskConical} tint="purple" label="Batches in production" value={d.production.inProduction} hint={`${d.production.waitingMaterials} waiting for materials`} to="/batches" />
        <Stat icon={Microscope} tint="blue" label="Quality testing · rework" value={`${d.production.qualityTesting} · ${d.production.rework}`} to="/batches?status=Quality Testing" />
        <Stat icon={ReceiptText} tint="purple" label="Purchase orders to approve" value={d.purchase.posToApprove} hint={d.purchase.aboveListRate ? `${d.purchase.aboveListRate} above list rate` : `${d.purchase.openMaterialRequests} open material requests`} to="/purchase-orders?status=Created" />
      </div>

      <div className="grid grid-side">
        <div className="stack">
          <Card title={`Alerts (${alertCount})`}>
            {alertCount === 0 ? <Empty>No stock or purchase alerts</Empty> : (
              <div className="stack">
                {alerts.lowFinishedGoods.length > 0 && (
                  <div><p className="section-title">Finished goods at or below reorder level</p>
                    {alerts.lowFinishedGoods.map((x) => <div key={`${x.item_code}${x.shade}${x.pack_size}`} className="row gap wrap"><Link to="/inventory">{x.item_code} {x.shade} · {x.pack_size}</Link><span className="red-text">{x.available} available (reorder at {x.reorder_level})</span></div>)}
                  </div>
                )}
                {alerts.lowRawMaterials.length > 0 && (
                  <div><p className="section-title">Raw materials low</p>
                    {alerts.lowRawMaterials.map((x) => <div key={x.plant + x.name}><Link to="/inventory?tab=raw">Plant {x.plant} · {x.name}</Link> <span className="red-text">{number(x.qty)} {x.unit} (reorder at {number(x.reorder_level)})</span></div>)}
                  </div>
                )}
                {alerts.lowBoxes.length > 0 && (
                  <div><p className="section-title">Packaging boxes low</p>
                    {alerts.lowBoxes.map((x) => <div key={x.size}><Link to="/inventory?tab=boxes">{x.size} boxes</Link> <span className="red-text">{x.qty} left (reorder at {x.reorder_level})</span></div>)}
                  </div>
                )}
                {d.purchase.overdue.length > 0 && (
                  <div><p className="section-title">Purchase orders past committed date</p>
                    {d.purchase.overdue.map((x) => <div key={x.id}><Link to={`/purchase-orders/${x.id}`}>{x.id}</Link> · {x.supplier} · due {x.committed_date}</div>)}
                  </div>
                )}
              </div>
            )}
          </Card>

          <div className="grid grid-2">
            {['A', 'B'].map((p) => (
              <Card key={p} title={p === 'A' ? 'Plant A · Resin' : 'Plant B · Paint'} actions={<Link to={`/batches?plant=${p}`} className="small">Batch cards</Link>}>
                {plantStatus(p).length === 0 ? <Empty>No open batches</Empty> : (
                  <div className="stack">{plantStatus(p).map((x) => <div key={x.status} className="row gap"><Badge>{x.status}</Badge><span className="grow" /><strong>{x.n}</strong></div>)}</div>
                )}
              </Card>
            ))}
          </div>

          <Card title="Transfers in transit" actions={<Link to="/transfers" className="small">All transfers</Link>} pad={false}>
            <Table rows={d.transfers.inTransit} empty="Nothing in transit"
              columns={[
                { key: 'id', label: 'Transfer' }, { label: 'Route', render: (t) => (t.type === 'A2B' ? 'Plant A → Plant B' : 'Plant B → Warehouse') },
                { label: 'Quantity', render: (t) => `${number(t.qty)} ${t.unit}`, align: 'right' }, { key: 'vehicle', label: 'Vehicle' },
                { label: 'Dispatched', render: (t) => dateTime(t.dispatched_at) },
              ]} />
          </Card>
        </div>

        <div className="stack">
          <Card title="Nett sales by year" actions={<Link to="/reports" className="small">Reports</Link>}>
            <Bars rows={d.salesHistory} value={(x) => x.total} label={(x) => `FY ${x.fy}`} format={crore} />
            <p className="muted small" style={{ marginTop: 10 }}>From “DRONA Sales Analysis FY 23-26”.</p>
          </Card>
          <Card title="Dealers">
            <div className="stack">
              <div className="row"><span className="grow">Dealer accounts</span><strong>{number(d.dealers.total)}</strong></div>
              <div className="row"><span className="grow">Dealer App access active</span><strong>{number(d.dealers.active)}</strong></div>
              <div className="row"><span className="grow">New dealers waiting for review / activation</span><strong>{d.dealers.pendingOnboarding}</strong></div>
              <div className="row"><span className="grow">Reward requests to decide</span><Link to="/rewards"><strong>{d.rewards.claimsPending}</strong></Link></div>
              <div className="row"><span className="grow">Open production requirements</span><Link to="/requirements"><strong>{d.production.openRequirements}</strong></Link></div>
            </div>
          </Card>
          <Card title="Recent activity" actions={<Link to="/audit" className="small">Audit log</Link>}>
            {d.recentActivity.length === 0 ? <Empty>No activity yet</Empty> : (
              <div className="stack">
                {d.recentActivity.map((a) => (
                  <div key={a.id}>
                    <div><strong>{a.action}</strong> {a.entity_id && <span className="muted">· {a.entity_id}</span>}</div>
                    <div className="muted small">{a.user_name || 'System'} · {a.app} · {dateTime(a.created_at)}</div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
