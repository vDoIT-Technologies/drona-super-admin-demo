import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, downloadCsv, qs } from '../api.js';
import { Async, Badge, Button, Card, PageHeader, SearchInput, Table, useAsync } from '../components/ui.jsx';
import { dateTime, money, nameCase } from '../format.js';

const STATUSES = ['Placed', 'On Hold', 'Changes Requested', 'Approved', 'Reserved', 'Packed', 'Dispatched', 'In Transit', 'Delivered', 'Closed', 'Rejected'];

export default function Orders() {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const q = params.get('q') || '';
  const page = Number(params.get('page') || 1);
  const pageSize = params.get('pageSize') || '';
  const sort = params.get('sort') || '';
  const dir = params.get('dir') || '';
  const set = (patch) => setParams(Object.fromEntries(Object.entries({ status, q, page, pageSize, sort, dir, ...patch }).filter(([, v]) => v)));
  const state = useAsync(() => api.get(`/orders${qs({ status, q, page, pageSize: pageSize || 10, sort, dir })}`), [status, q, page, pageSize, sort, dir]);
  const counts = state.data?.counts;

  return (
    <>
      <PageHeader
        title="Orders"
        actions={<>
          <Button onClick={() => downloadCsv(`/orders${qs({ status, q, sort, dir })}`, 'orders.csv')}>Export CSV</Button>
          <Button variant="primary" onClick={() => nav('/orders/new')}>Record an order</Button>
        </>}
      />
      <div className="toolbar">
        <SearchInput value={q} onChange={(v) => set({ q: v, page: 1 })} placeholder="Search order no. or dealer" />
        <select className="input inline" value={status} onChange={(e) => set({ status: e.target.value, page: 1 })} aria-label="Filter by status">
          <option value="">All statuses{counts ? ` (${Object.values(counts).reduce((a, n) => a + n, 0)})` : ''}</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s}{counts ? ` (${counts[s] ?? 0})` : ''}</option>)}
        </select>
      </div>
      <Card pad={false}>
        <Async state={state}>{(d) => (
          <>
            <Table list server={{ page: d.page, pageSize: d.pageSize, total: d.total, sort: sort, dir: dir, onChange: set }} rows={d.rows} onRowClick={(o) => nav(`/orders/${o.id}`)} empty="No orders match"
              columns={[
                { key: 'id', label: 'Order' },
                { key: 'dealer_name', label: 'Dealer' },
                { key: 'group_name', label: 'Salesperson', render: (r) => nameCase(r.group_name) || '—' },
                { label: 'Status', sort: 'status', render: (o) => <div className="row gap-sm wrap"><Badge>{o.status}</Badge>{o.status === 'Approved' && o.short_lines > 0 && <Badge tone="red">Short of stock</Badge>}</div> },
                { label: 'Products', key: 'line_count', align: 'right' },
                { label: 'Payment', sort: 'payment_mode', render: (o) => o.payment_mode || '—' },
                { label: 'Total (incl. GST)', sort: 'total', render: (o) => money(o.total), align: 'right' },
                { label: 'Placed', sort: 'created_at', render: (o) => dateTime(o.created_at) },
              ]} />
          </>
        )}</Async>
      </Card>
    </>
  );
}
