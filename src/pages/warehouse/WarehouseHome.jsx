import { Link, useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useAuth } from '../../auth.jsx';
import { Panel, Status } from '../../components/production.jsx';
import { greeting, stockStatus, today } from '../../components/production-utils.js';
import { Async, useAction, useAsync } from '../../components/ui.jsx';
import { date, nameCase, number } from '../../format.js';
import * as warehouse from '../../services/warehouse.js';

const loadAll = async () => {
  const [goods, boxes, inward, orders] = await Promise.all([warehouse.listGoods(), warehouse.listBoxes(), warehouse.listInward(), warehouse.listOrders()]);
  return { goods, boxes, inward, orders };
};

export default function WarehouseHome() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const state = useAsync(loadAll, []);
  const [run, busy] = useAction();
  const simulate = async () => { const o = await run(warehouse.simulateOrder, 'New sales order received'); if (o) navigate('/warehouse/orders'); };
  return (
    <div className="pd">
      <Async state={state}>{({ goods, boxes, inward, orders }) => {
        const total = (key) => number(goods.reduce((a, g) => a + g[key], 0));
        const atDock = inward.filter((x) => x.status === 'Awaiting Receipt').length;
        const waiting = orders.filter((o) => ['Pending', 'Stock Shortage'].includes(o.status)).length;
        const ready = orders.filter((o) => o.status === 'Ready for Dispatch').length;
        const tiles = [
          ['Finished Stock Free', total('avail'), `${total('reserved')} reserved`, '/warehouse/finished-goods', 'navy'],
          ['Incoming (Plant B Only)', atDock, 'Awaiting dock receipt', '/warehouse/inward', 'amber'],
          ['Pending Sales Orders', waiting, 'Incl. stock shortages', '/warehouse/orders', 'blue'],
          ['Ready for Dispatch', ready, 'Own Truck / Dooper', '/warehouse/dispatch', 'green'],
        ];
        return (
          <>
            <section className="pd-hero">
              <div>
                <p className="over">Main Warehouse · Finished Goods Only · {date(today())}</p>
                <h1>{greeting()}, {nameCase(user.name)}</h1>
                <p>{atDock} Plant B delivery(ies) at dock · {waiting} order(s) waiting · {ready} ready for dispatch.</p>
              </div>
              <div className="actions">
                <button type="button" onClick={() => navigate('/warehouse/inward')}>Receive from Plant B</button>
                <button type="button" className="solid" disabled={busy} onClick={simulate}><Plus size={16} />Simulate Sales Order</button>
              </div>
            </section>
            <div className="pd-tiles">{tiles.map(([label, value, hint, to, tone]) => <Link key={label} to={to}><span>{label}</span><b className={tone}>{value}</b><span>{hint}</span></Link>)}</div>
            <Panel title="Low Cardboard Boxes (Kept at Warehouse)">
              <div className="pd-boxes">{boxes.map((b) => <div key={b.id}><span>{b.name}</span><div className="pd-between"><b>{number(b.stock)}</b><Status>{stockStatus(b)}</Status></div></div>)}</div>
            </Panel>
          </>
        );
      }}</Async>
    </div>
  );
}
