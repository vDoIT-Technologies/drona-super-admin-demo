import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { Panel, Pills, ProductionDialogs, SearchBox, Status } from '../../components/production.jsx';
import { addDays, shortDay, today, weekday } from '../../components/production-utils.js';
import { Async, Button, PageHeader, Table, useAsync } from '../../components/ui.jsx';
import { number } from '../../format.js';
import { production } from '../../services/production.js';

const packText = (packs) => Object.entries(packs).filter(([, n]) => n > 0).map(([size, n]) => `${n}×${size}`).join(', ') || '—';

export default function ProductionRuns() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || 'All';
  const [q, setQ] = useState('');
  const [dialog, setDialog] = useState(null);
  const meta = useAsync(() => production.meta(), []);
  const state = useAsync(() => production.listRuns(), []);
  const all = state.data || [];
  const now = today();
  const words = q.trim().toLowerCase();
  return (
    <div className="pd">
      <PageHeader title="Production" subtitle="Drona Industries · Plant B (Paint & Lab)" />
      <div className="pd-week">{[-1, 0, 1, 2, 3, 4].map((n) => {
        const day = addDays(now, n);
        return <div key={day} className={n ? '' : 'now'}><small>{n ? weekday(day) : 'Today'}</small><span>{shortDay(day)}</span><b>{all.filter((p) => p.date === day).length}</b></div>;
      })}</div>
      <Panel flush>
        <div className="pd-tools">
          <SearchBox value={q} onChange={setQ} placeholder="Search PR-001, B-ENM-0001 or shade" />
          <Button variant="primary" onClick={() => setDialog({ kind: 'newRun' })}><Plus size={16} />New Production</Button>
          <Pills label="Status" value={status} onChange={(s) => setParams(s === 'All' ? {} : { status: s })}
            options={['All', ...(meta.data?.runStatuses || [])].map((s) => [s, s === 'All' ? all.length : all.filter((p) => p.status === s).length])} />
        </div>
        <Async state={state}>{(runs) => (
          <Table empty="No production runs match" onRowClick={(p) => setDialog({ kind: 'run', id: p.id })}
            rows={runs.filter((p) => (status === 'All' || p.status === status) && `${p.id} ${p.cardId} ${p.shade} ${p.operator}`.toLowerCase().includes(words))}
            columns={[
              { label: 'Prod ID', sort: 'id', render: (p) => <span className="pd-id">{p.id}</span> },
              { label: 'Shade / Ref Card', sort: 'shade', render: (p) => <><b>{p.shade}</b><div className="muted small mono">{p.cardId}</div></> },
              { label: 'Date', sort: 'date', render: (p) => (p.date === now ? <b>Today</b> : shortDay(p.date)) },
              { label: 'Qty', sort: 'qty', align: 'right', render: (p) => <b className="nowrap">{number(p.qty)} L</b> },
              { label: 'Containers Packed', render: (p) => packText(p.packs) },
              { label: 'Operator', key: 'operator' },
              { label: 'Status', sort: 'status', render: (p) => <Status>{p.status}</Status> },
            ]} />
        )}</Async>
      </Panel>
      <ProductionDialogs dialog={dialog} setDialog={setDialog} onChanged={state.reload} />
    </div>
  );
}
