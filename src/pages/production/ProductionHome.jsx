import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownToLine, Clipboard, Factory, Plus, SquareText } from 'lucide-react';
import { useAuth } from '../../auth.jsx';
import { Panel, ProductionDialogs, ResetDemo, Status } from '../../components/production.jsx';
import { shortDay, stockStatus, sumQty, today } from '../../components/production-utils.js';
import { Async, useAsync } from '../../components/ui.jsx';
import { date, nameCase, number } from '../../format.js';
import { production } from '../../services/production.js';

const greeting = () => {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
};
const loadAll = async () => {
  const [meta, cards, runs, materials, inward] = await Promise.all([production.meta(), production.listCards(), production.listRuns(), production.listMaterials(), production.listInward()]);
  return { meta, cards, runs, materials, inward };
};

export default function ProductionHome() {
  const { user } = useAuth();
  const [dialog, setDialog] = useState(null);
  const state = useAsync(loadAll, []);
  return (
    <div className="pd">
      <Async state={state}>{({ meta, cards, runs, materials, inward }) => {
        const todays = runs.filter((p) => p.date === today());
        const trials = cards.filter((b) => b.status !== 'Final').length;
        const low = materials.filter((m) => stockStatus(m) !== 'In stock').length;
        const gate = inward.filter((x) => x.status === 'Arrived at Gate').length;
        const tiles = [
          ['Batch Cards (Master)', `${cards.length - trials} Final`, `${trials} In Progress (Lab)`, '/production/batch-cards', 'navy'],
          ["Today's Production", `${todays.length} runs`, `${number(sumQty(todays))} L planned`, '/production/runs', 'blue'],
          ['Low Raw Materials', low, `${gate} waiting at gate`, '/production/raw-materials', low ? 'red' : 'green'],
          ['Sent to Warehouse', runs.filter((p) => p.status === 'Dispatched to Warehouse').length, 'Awaiting receipt', '/production/runs?status=Dispatched+to+Warehouse', ''],
        ];
        return (
          <>
            <section className="pd-hero">
              <div>
                <p className="over">Plant B · Paint manufacturing · {date(today())}</p>
                <h1>{greeting()}, {nameCase(user.name)}</h1>
                <p>{todays.length} run(s) today · {trials} lab card(s) in progress · {gate} inward delivery at gate</p>
              </div>
              <div className="actions">
                <button type="button" onClick={() => setDialog({ kind: 'cardForm' })}><SquareText size={16} />New Batch Card</button>
                <button type="button" className="solid" onClick={() => setDialog({ kind: 'newRun' })}><Plus size={16} />New Production</button>
              </div>
            </section>
            <div className="pd-tiles">{tiles.map(([label, value, hint, to, tone]) => <Link key={label} to={to}><span>{label}</span><b className={tone}>{value}</b><span>{hint}</span></Link>)}</div>
            <div className="pd-side">
              <Panel title="Active Production Runs" action={<Link to="/production/runs">View all →</Link>}>
                <div className="pd-run-list">{runs.filter((p) => p.status !== 'Reached Warehouse').slice(0, 5).map((p) => (
                  <button type="button" key={p.id} onClick={() => setDialog({ kind: 'run', id: p.id })}>
                    <span><span><b className="navy">{p.id}</b> <span className="mono">{p.cardId}</span></span><strong>{p.shade}</strong><span>{shortDay(p.date)} · {number(p.qty)} L · {p.operator}</span></span>
                    <Status>{p.status}</Status>
                  </button>
                ))}</div>
              </Panel>
              <Panel title="Raw Material Sources (Plant B)">
                <p className="muted small">Split discussed in 22 Dec meeting</p>
                <div className="pd-split">{meta.sources.map((s) => <i key={s.name} style={{ width: `${s.share}%` }} />)}</div>
                <div className="pd-sources">{meta.sources.map((s) => <div key={s.name}><b>{s.label} · {s.share}%</b><span>{s.supplies}</span></div>)}</div>
                <h3>Quick Actions</h3>
                <div className="pd-quick">
                  <button type="button" onClick={() => setDialog({ kind: 'cardForm' })}><SquareText size={15} />Batch Card</button>
                  <button type="button" onClick={() => setDialog({ kind: 'newRun' })}><Factory size={15} />Production</button>
                  <Link to="/production/raw-materials?tab=inward"><ArrowDownToLine size={15} />RM Inward</Link>
                  <Link to="/production/raw-materials?tab=requests"><Clipboard size={15} />RM Request</Link>
                </div>
              </Panel>
            </div>
          </>
        );
      }}</Async>
      <ResetDemo onReset={state.reload} />
      <ProductionDialogs dialog={dialog} setDialog={setDialog} onChanged={state.reload} />
    </div>
  );
}
