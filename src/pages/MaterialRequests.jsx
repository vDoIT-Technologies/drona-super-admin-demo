import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, qs } from '../api.js';
import { Async, Badge, Button, Card, PageHeader, Tabs, Table, useAction, useAsync } from '../components/ui.jsx';
import { dateTime, number } from '../format.js';

export default function MaterialRequests() {
  const nav = useNavigate();
  const [status, setStatus] = useState('');
  const meta = useAsync(() => api.get('/purchase/meta'), []);
  const state = useAsync(() => api.get(`/purchase/material-requests${qs({ status })}`), [status]);
  const [run, busy] = useAction();
  const approve = async (m) => { if (await run(() => api.post(`/purchase/material-requests/${m.id}/approve`), 'Approved by Purchase')) state.reload(); };

  return (
    <>
      <PageHeader title="Material requests"
        subtitle="Raised from a batch card when materials are short. Production App → Purchase App: Sent to Purchase → Approved by Purchase → PO Raised → Received." />
      <Tabs value={status} onChange={setStatus} tabs={[{ value: '', label: 'All' }, ...(meta.data?.materialRequestStatuses || []).map((s) => ({ value: s, label: s }))]} />
      <Card pad={false}>
        <Async state={state}>{(rows) => (
          <Table list rows={rows} empty="No material requests" columns={[
            { key: 'id', label: 'Request' },
            { label: 'Plant', sort: 'plant', render: (m) => `Plant ${m.plant}` },
            { label: 'Batch', sort: 'batch_id', render: (m) => (m.batch_id ? <Link to={`/batches/${m.batch_id}`}>{m.batch_id}</Link> : '—') },
            { label: 'Shortage', render: (m) => m.lines.map((l) => <div key={l.id}>{l.name} · {number(l.qty)} {l.unit}</div>) },
            { label: 'Status', sort: 'status', render: (m) => <Badge>{m.status}</Badge> },
            { label: 'PO', sort: 'po_id', render: (m) => (m.po_id ? <Link to={`/purchase-orders/${m.po_id}`}>{m.po_id}</Link> : '—') },
            { label: 'Raised', sort: 'created_at', render: (m) => <>{dateTime(m.created_at)}<div className="muted small">{m.created_by_name}</div></> },
            { label: '', render: (m) => (
              <div className="row gap-sm">
                {m.status === 'Sent to Purchase' && <Button size="sm" loading={busy} onClick={() => approve(m)}>Approve</Button>}
                {['Sent to Purchase', 'Approved by Purchase'].includes(m.status) && <Button size="sm" variant="primary" onClick={() => nav(`/purchase-orders/new?materialRequest=${m.id}`)}>Raise PO</Button>}
              </div>
            ) },
          ]} />
        )}</Async>
      </Card>
    </>
  );
}
