import { useState } from 'react';
import { Info, Lock, Plus } from 'lucide-react';
import { Panel, Pills, ProductionDialogs, SearchBox, Status, Swatch } from '../../components/production.jsx';
import { Async, Button, PageHeader, Table, useAsync } from '../../components/ui.jsx';
import { number } from '../../format.js';
import { production } from '../../services/production.js';

export default function BatchCards() {
  const [status, setStatus] = useState('All');
  const [q, setQ] = useState('');
  const [dialog, setDialog] = useState(null);
  const state = useAsync(() => production.listCards(), []);
  const all = state.data || [];
  const words = q.trim().toLowerCase();
  return (
    <div className="pd">
      <PageHeader title="Batch Cards" subtitle="Drona Industries · Plant B (Paint & Lab)" />
      <div className="pd-info"><Info size={17} aria-hidden="true" /><span>Matches Drona's real <b>RPI Pro Batch Card</b> (<b>CHARGING</b> + <b>LET-DOWN</b> + <b>10 PARAMETERS</b> + <b>ATT/DYNO Timings</b>). Simple ID: <code>B-CAT-0001</code>. Edit freely while <b>In Progress</b>; locked forever once marked <b>Final</b>.</span></div>
      <Panel flush>
        <div className="pd-tools">
          <SearchBox value={q} onChange={setQ} placeholder="Search B-ENM-0001, shade or operator" />
          <Pills label="Status" value={status} onChange={setStatus} options={['All', 'Final', 'In Progress'].map((s) => [s, s === 'All' ? all.length : all.filter((b) => b.status === s).length])} />
          <Button variant="primary" onClick={() => setDialog({ kind: 'cardForm' })}><Plus size={16} />Create Batch Card</Button>
        </div>
        <Async state={state}>{(cards) => (
          <Table empty="No batch cards match" onRowClick={(b) => setDialog({ kind: 'card', id: b.id })}
            rows={cards.filter((b) => (status === 'All' || b.status === status) && `${b.id} ${b.shade} ${b.operator} ${b.remarks}`.toLowerCase().includes(words))}
            columns={[
              { label: 'Batch Card ID', sort: 'id', render: (b) => <span className="pd-id">{b.id}{b.status === 'Final' && <Lock size={12} aria-label="Locked" />}</span> },
              { label: 'Shade', sort: 'shade', render: (b) => <span className="pd-shade"><Swatch color={b.swatch} />{b.shade}</span> },
              { label: 'Batch Qty', sort: 'batchQty', align: 'right', render: (b) => <b className="nowrap">{number(b.batchQty)} {b.unit}</b> },
              { label: 'Charging / Let-Down', align: 'right', render: (b) => `${b.charging.length} / ${b.letDown.length} rows` },
              { label: 'Operator', key: 'operator' },
              { label: 'Prod Date', sort: 'prodDate', key: 'prodDate' },
              { label: 'Status', sort: 'status', render: (b) => <Status>{b.status}</Status> },
            ]} />
        )}</Async>
      </Panel>
      <ProductionDialogs dialog={dialog} setDialog={setDialog} onChanged={state.reload} />
    </div>
  );
}
