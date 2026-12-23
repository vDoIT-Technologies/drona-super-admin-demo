import { useNavigate, useSearchParams } from 'react-router-dom';
import { Panel, Status } from '../../components/production.jsx';
import { Async, Button, Empty, PageHeader, useAction, useAsync } from '../../components/ui.jsx';
import { number } from '../../format.js';
import * as warehouse from '../../services/warehouse.js';
import { SUBTITLE } from './shared.js';

// Bars drawn from the number, as in the Warehouse App. A picture for the label, not a scannable code.
function Barcode({ code }) {
  let h = 7;
  for (const ch of code) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  let x = 0;
  const bars = [];
  for (let i = 0; i < 42; i += 1) {
    h = (h * 1103515245 + 12345) >>> 0;
    const width = 1 + ((h >>> 28) % 3);
    if (i % 2 === 0) bars.push(<rect key={i} x={x} width={width} height="36" />);
    x += width;
  }
  return <svg viewBox={`0 0 ${x} 36`} preserveAspectRatio="none" aria-hidden="true">{bars}</svg>;
}

export default function Packing() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const state = useAsync(warehouse.listOrders, []);
  const [run, busy] = useAction();
  const act = async (fn, message) => { const ok = await run(fn, message); if (ok) state.reload(); return ok; };
  return (
    <div className="pd">
      <PageHeader title="Packing & Labelling" subtitle={SUBTITLE} />
      <Async state={state}>{(orders) => {
        const open = orders.filter((o) => ['Picking', 'Packing'].includes(o.status));
        const o = open.find((x) => x.id === params.get('order')) || open[0];
        if (!o) return <Panel><Empty>No orders in Picking or Packing right now. Reserve a Sales Order first.</Empty></Panel>;
        const picking = o.status === 'Picking';
        const boxes = o.items.reduce((a, i) => a + i.boxes, 0);
        const code = `${o.id.replace(/\D/g, '')}0${boxes}`;
        const finish = async () => { if (await run(() => warehouse.finishPacking(o.id), `${o.id} packed (${boxes} boxes)`)) navigate('/warehouse/dispatch'); };
        return (
          <div className="pd-pack">
            <Panel>
              <div className="pd-between top"><div><b>{o.id} · {o.dealer}</b><p className="muted small">{o.city}</p></div><Status>{o.status}</Status></div>
              <div className="pd-picks">{o.items.map((i) => {
                const on = o.picked.includes(i.sku);
                return (
                  <label key={i.sku} className={on ? 'on' : ''}>
                    <input type="checkbox" checked={on} disabled={!picking || busy} onChange={(e) => act(() => warehouse.setPicked(o.id, i.sku, e.target.checked))} />
                    <span><b>{i.name} · {i.pack}</b><small>Rack {i.loc} · Qty: {number(i.qty)} · Batch {i.batch}</small></span>
                  </label>
                );
              })}</div>
              {picking && <Button variant="primary" disabled={busy || o.picked.length < o.items.length} onClick={() => act(() => warehouse.finishPicking(o.id), `Picking completed for ${o.id}`)}>Confirm Picking Complete</Button>}
            </Panel>
            <Panel title="Cardboard Boxes & Shipping Label">
              <ul className="pd-box-list">{o.items.map((i) => <li key={i.sku}><span><b>{i.pack}</b> ({number(i.qty)} pcs)<small>{i.boxName}</small></span><b className="navy">{i.boxes} box</b></li>)}</ul>
              <div className="pd-label">
                <div className="pd-between"><small>DRONA INDUSTRIES</small><small>{boxes} BOX(ES)</small></div>
                <b>{o.dealer}</b>
                <p className="muted small">{o.city} · {o.id}</p>
                <Barcode code={code} />
                <p className="mono code">{code}</p>
              </div>
              <Button variant="ok" disabled={busy || picking} onClick={finish}>Mark Packed &amp; Ready for Dispatch</Button>
            </Panel>
          </div>
        );
      }}</Async>
    </div>
  );
}
