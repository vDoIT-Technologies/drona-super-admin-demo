import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, qs } from '../api.js';
import { Async, Badge, Card, Note, PageHeader, Tabs, Table, ToConfirm, useAsync } from '../components/ui.jsx';
import { dateTime, money } from '../format.js';

const STAGES = [
  { value: 'Approved', label: 'Check & reserve' },
  { value: 'Reserved', label: 'Pick, pack & label' },
  { value: 'Packed', label: 'Ready to dispatch' },
  { value: 'Dispatched', label: 'Dispatched' },
  { value: 'In Transit', label: 'In transit' },
  { value: 'Delivered', label: 'Delivered · to close' },
];

export default function Dispatch() {
  const nav = useNavigate();
  const [stage, setStage] = useState('Reserved');
  const state = useAsync(() => api.get(`/orders${qs({ status: stage, pageSize: 200 })}`), [stage]);
  return (
    <>
      <PageHeader title="Dispatch & delivery"
        subtitle="Warehouse fulfilment and logistics: reserve stock, pack and label, assign transport, dispatch documents, track in transit, record proof of delivery and close the order." />
      <Note>Open an order to act on it. Each step updates the ERP, the Sales App and the Dealer App. <ToConfirm>Transport, tracking, split shipments and returns: to confirm</ToConfirm></Note>
      <div style={{ height: 12 }} />
      <Tabs value={stage} onChange={setStage} tabs={STAGES.map((s) => ({ ...s, count: state.data?.counts?.[s.value] ?? undefined }))} />
      <Card pad={false}>
        <Async state={state}>{(d) => (
          <Table list rows={d.rows} onRowClick={(o) => nav(`/orders/${o.id}`)} empty="No orders at this step" columns={[
            { key: 'id', label: 'Order' }, { key: 'dealer_name', label: 'Dealer' },
            { label: 'Status', sort: 'status', render: (o) => <div className="row gap-sm"><Badge>{o.status}</Badge>{o.status === 'Approved' && o.short_lines > 0 && <Badge tone="red">Short of stock</Badge>}</div> },
            { key: 'line_count', label: 'Products', align: 'right' }, { label: 'Total', sort: 'total', render: (o) => money(o.total), align: 'right' },
            { label: 'Last update', sort: 'updated_at', render: (o) => dateTime(o.updated_at) },
          ]} />
        )}</Async>
      </Card>
    </>
  );
}
