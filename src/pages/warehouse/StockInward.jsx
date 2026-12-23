import { Lines, Panel, Status } from '../../components/production.jsx';
import { shortDay } from '../../components/production-utils.js';
import { Async, Button, PageHeader, useAction, useAsync } from '../../components/ui.jsx';
import * as warehouse from '../../services/warehouse.js';
import { SUBTITLE } from './shared.js';

export default function StockInward() {
  const state = useAsync(warehouse.listInward, []);
  const [run, busy] = useAction();
  const act = async (fn, message) => { if (await run(fn, message)) state.reload(); };
  return (
    <div className="pd">
      <PageHeader title="Stock Inward (Plant B Only)" subtitle={SUBTITLE} />
      <Async state={state}>{(rows) => (
        <>
          <div className="pd-info"><span><b>Single Source:</b> Incoming finished goods arrive <b>ONLY from Plant B</b> (matched to Production IDs {rows.map((x, i) => <span key={x.id}>{i > 0 && ', '}<code className="mono">{x.id}</code></span>)}). Zero raw materials.</span></div>
          <div className="pd-cards three">{rows.map((x) => (
            <Panel key={x.id}>
              <div className="pd-between top"><div><b className="navy">{x.id}</b><p className="muted small mono">Ref: {x.batch} · {x.vehicle}</p></div><Status>{x.status}</Status></div>
              <Lines lines={x.lines.map((l) => ({ rmId: l.sku, name: `${l.name} (${l.pack})`, qty: l.qty }))} />
              {x.status === 'Awaiting Receipt' && <Button variant="primary" disabled={busy} onClick={() => act(() => warehouse.receiveInward(x.id), `${x.id} received from Plant B`)}>Confirm Received (Add to Stock)</Button>}
              {x.status === 'In Transit from Plant B' && <Button disabled={busy} onClick={() => act(() => warehouse.markArrived(x.id), `${x.id} arrived at dock`)}>Mark Arrived at Dock</Button>}
              {x.status === 'Received' && <p className="green-text small"><b>✓ Received {shortDay(x.receivedAt)}</b></p>}
            </Panel>
          ))}</div>
        </>
      )}</Async>
    </div>
  );
}
