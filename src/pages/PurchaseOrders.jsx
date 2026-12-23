import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, qs } from '../api.js';
import { Async, Badge, Button, Card, PageHeader, Stat, Tabs, Table, useAsync } from '../components/ui.jsx';
import { date, money, nameCase } from '../format.js';

export default function PurchaseOrders() {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const meta = useAsync(() => api.get('/purchase/meta'), []);
  const state = useAsync(() => api.get(`/purchase/orders${qs({ status })}`), [status]);
  const all = useAsync(() => api.get('/purchase/orders'), []);
  const count = (s) => (all.data || []).filter((p) => p.status === s).length;

  return (
    <>
      <PageHeader title="Purchase orders"
        actions={<Button variant="primary" onClick={() => nav('/purchase-orders/new')}>Create purchase order</Button>} />
      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        <Stat tint="blue" label="Awaiting approval" value={count('Created')} />
        <Stat tint="green" label="Approved, not sent" value={count('Approved')} />
        <Stat tint="purple" label="With supplier" value={count('Sent to Supplier')} />
        <Stat label="Paid above list rate" value={(all.data || []).filter((p) => p.aboveListRate && p.status !== 'Cancelled').length} tone="warn" />
      </div>
      <Tabs value={status} onChange={(v) => setParams(v ? { status: v } : {})}
        tabs={[{ value: '', label: 'All' }, ...(meta.data?.poStatuses || []).map((s) => ({ value: s, label: s, count: count(s) }))]} />
      <Card pad={false}>
        <Async state={state}>{(rows) => (
          <Table list rows={rows} onRowClick={(p) => nav(`/purchase-orders/${p.id}`)} empty="No purchase orders" columns={[
            { key: 'id', label: 'PO' }, { label: 'Supplier', sort: 'supplier_name', render: (p) => nameCase(p.supplier_name) }, { label: 'Deliver to', sort: 'plant', render: (p) => `Plant ${p.plant}` },
            { label: 'Materials', render: (p) => p.lines.map((l) => l.name).join(', ') },
            { label: 'Total', sort: 'total', align: 'right', render: (p) => money(p.total) },
            { label: 'vs list rate', sort: (p) => (p.aboveListRate ? 1 : 0), render: (p) => (p.aboveListRate ? <Badge tone="amber">Above list</Badge> : '—') },
            { label: 'Committed date', sort: 'committed_date', render: (p) => date(p.committed_date) },
            { label: 'Request', sort: 'material_request_id', render: (p) => p.material_request_id || '—' },
            { label: 'Status', sort: 'status', render: (p) => <Badge>{p.status}</Badge> },
          ]} />
        )}</Async>
      </Card>
    </>
  );
}
