import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, qs } from '../api.js';
import { Async, Badge, Button, Card, PageHeader, SearchInput, Tabs, Table, useAsync } from '../components/ui.jsx';
import { date, number } from '../format.js';

export default function Batches() {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const f = { status: params.get('status') || '', plant: params.get('plant') || '', q: params.get('q') || '' };
  const set = (patch) => setParams(Object.fromEntries(Object.entries({ ...f, ...patch }).filter(([, v]) => v)));
  const meta = useAsync(() => api.get('/production/meta'), []);
  const state = useAsync(() => api.get(`/production/batches${qs(f)}`), [f.status, f.plant, f.q]);

  return (
    <>
      <PageHeader title="Batch cards"
        subtitle="Production App: Plant A resin batches and Plant B paint batches — batch card, manufacture, quality check, packing and transfer."
        actions={<Button variant="primary" onClick={() => nav('/batches/new')}>Create batch card</Button>} />
      <Tabs value={f.status} onChange={(v) => set({ status: v })}
        tabs={[{ value: '', label: 'All' }, ...(meta.data?.statuses || []).map((s) => ({ value: s, label: s, count: state.data?.counts?.[s] ?? 0 }))]} />
      <div className="toolbar">
        <select className="input inline" value={f.plant} onChange={(e) => set({ plant: e.target.value })}><option value="">Both plants</option><option value="A">Plant A · Resin</option><option value="B">Plant B · Paint</option></select>
        <SearchInput value={f.q} onChange={(v) => set({ q: v })} placeholder="Search batch, shade or product" />
      </div>
      <Card pad={false}>
        <Async state={state}>{(d) => (
          <Table list rows={d.rows} onRowClick={(b) => nav(`/batches/${b.id}`)} empty="No batch cards" columns={[
            { key: 'id', label: 'Batch' },
            { label: 'Plant', sort: 'plant', render: (b) => `Plant ${b.plant}` },
            { label: 'Product / shade', sort: (b) => (b.product_kind === 'resin' ? b.resin_name : b.item_code), render: (b) => (b.product_kind === 'resin' ? b.resin_name : <><strong>{b.item_code}</strong> {b.shade}<div className="muted small">{b.brand}</div></>) },
            { label: 'Batch qty', sort: 'target_qty', align: 'right', render: (b) => `${number(b.target_qty)} ${b.unit}` },
            { label: 'Output', sort: 'actual_output', align: 'right', render: (b) => (b.actual_output == null ? '—' : `${number(b.actual_output)} ${b.unit}`) },
            { key: 'operator_name', label: 'Operator' },
            { label: 'Status', sort: 'status', render: (b) => <Badge>{b.status}</Badge> },
            { label: 'Start', sort: 'start_date', render: (b) => date(b.start_date) },
            { label: 'Expected', sort: 'expected_date', render: (b) => date(b.expected_date) },
          ]} />
        )}</Async>
      </Card>
    </>
  );
}
