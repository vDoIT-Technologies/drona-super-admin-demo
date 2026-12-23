import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { Async, Badge, Button, Card, Field, KeyValues, Modal, Note, PageHeader, Table, Timeline, ToConfirm, useAction, useAsync } from '../components/ui.jsx';
import { date, dateTime, money, number } from '../format.js';
import { NoteModal } from './OrderDetail.jsx';

export default function PurchaseOrderDetail() {
  const { id } = useParams();
  const state = useAsync(() => api.get(`/purchase/orders/${id}`), [id]);
  return <Async state={state}>{(po) => <Body po={po} setPo={state.setData} />}</Async>;
}

function Body({ po, setPo }) {
  const [run, busy] = useAction();
  const [modal, setModal] = useState(null);
  const act = async (path, body, msg) => {
    const out = await run(() => api.post(`/purchase/orders/${po.id}/${path}`, body), msg);
    if (out) { setPo(out); setModal(null); }
  };
  return (
    <>
      <PageHeader crumbs={[{ label: 'Purchase orders', to: '/purchase-orders' }, { label: po.id }]} title={`${po.id} · ${po.supplier_name}`}
        subtitle={`Deliver to Plant ${po.plant} · created ${dateTime(po.created_at)} by ${po.created_by_name || '—'}`}
        actions={<>
          {po.status === 'Created' && <Button variant="primary" loading={busy} onClick={() => act('approve', {}, 'PO approved')}>Approve PO</Button>}
          {po.status === 'Approved' && <Button variant="primary" onClick={() => setModal('send')}>Send to supplier</Button>}
          {po.status === 'Sent to Supplier' && <Button variant="primary" onClick={() => setModal('receive')}>Receive & verify</Button>}
          {['Created', 'Approved', 'Sent to Supplier'].includes(po.status) && <Button variant="danger" onClick={() => setModal('cancel')}>Cancel PO</Button>}
        </>} />
      <div className="stack">
        {po.aboveListRate && <Note tone="warn">One or more rates are above the current rate list of raw. Check the negotiation notes before approving.</Note>}
        <div className="grid grid-side">
          <Card title="Materials" pad={false} actions={<Badge>{po.status}</Badge>}>
            <Table rows={po.lines} columns={[
              { key: 'name', label: 'Material' },
              { label: 'Qty', align: 'right', render: (l) => `${number(l.qty)} ${l.unit}` },
              { label: 'Rate', align: 'right', render: (l) => money(l.rate) },
              { label: 'List rate', align: 'right', render: (l) => (l.list_rate ? money(l.list_rate) : '—') },
              { label: 'vs list', align: 'right', render: (l) => (l.vsListPct == null ? '—' : <span className={l.vsListPct > 0 ? 'red-text' : 'green-text'}>{l.vsListPct > 0 ? '+' : ''}{l.vsListPct}%</span>) },
              { label: 'GST', align: 'right', render: (l) => `${l.gst_pct}%` },
              { label: 'Amount', align: 'right', render: (l) => money(l.amount + l.gst) },
              { label: 'Accepted', align: 'right', render: (l) => (l.accepted_qty == null ? '—' : <>{number(l.accepted_qty)}{l.quality_note && <div className="small muted">{l.quality_note}</div>}</>) },
            ]} footer={(
              <>
                <tr><td colSpan={6} className="right">Subtotal</td><td className="right num">{money(po.subtotal)}</td><td /></tr>
                <tr><td colSpan={6} className="right">GST</td><td className="right num">{money(po.gst)}</td><td /></tr>
                <tr><td colSpan={6} className="right"><strong>Total</strong></td><td className="right num"><strong>{money(po.total)}</strong></td><td /></tr>
              </>
            )} />
          </Card>
          <div className="stack">
            <Card title="Details">
              <KeyValues items={[
                ['Supplier', `${po.supplier_name}${po.supplier_city ? `, ${po.supplier_city}` : ''}`], ['Committed date', date(po.committed_date)],
                ['Material request', po.material_request_id ? <Link to="/material-requests">{po.material_request_id}</Link> : null],
                ['Negotiation notes', po.negotiation_notes], ['Approved by', po.approved_by_name], ['Sent via', po.sent_via],
                ['Bill no.', po.bill_no], ['Received', dateTime(po.received_at)],
              ]} />
            </Card>
            <Card title="History"><Timeline items={po.history} /></Card>
          </div>
        </div>
      </div>
      {modal === 'send' && <SendModal busy={busy} onClose={() => setModal(null)} onSave={(sentVia) => act('send', { sentVia }, 'Sent to supplier')} />}
      {modal === 'cancel' && <NoteModal title="Cancel purchase order" label="Reason" busy={busy} onClose={() => setModal(null)} onSave={(note) => act('cancel', { note }, 'PO cancelled')} />}
      {modal === 'receive' && <ReceiveModal po={po} busy={busy} onClose={() => setModal(null)} onSave={(body) => act('receive', body, 'Received · plant stock updated')} />}
    </>
  );
}

function SendModal({ onSave, onClose, busy }) {
  const [via, setVia] = useState('');
  return (
    <Modal title="Send to supplier" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!via.trim()} onClick={() => onSave(via.trim())}>Mark as sent</Button></>}>
      <Field label="Sent via" hint="The approved channel used to send the PO"><input className="input" value={via} onChange={(e) => setVia(e.target.value)} autoFocus /></Field>
      <p className="small muted" style={{ marginTop: 10 }}><ToConfirm>Approved channels to confirm with client</ToConfirm></p>
    </Modal>
  );
}

function ReceiveModal({ po, onSave, onClose, busy }) {
  const [billNo, setBillNo] = useState('');
  const [lines, setLines] = useState(Object.fromEntries(po.lines.map((l) => [l.id, { acceptedQty: String(l.qty), qualityNote: '' }])));
  const set = (id, patch) => setLines({ ...lines, [id]: { ...lines[id], ...patch } });
  return (
    <Modal title={`Receive ${po.id} at Plant ${po.plant}`} wide onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy}
        onClick={() => onSave({ billNo: billNo || undefined, lines: Object.entries(lines).map(([lineId, v]) => ({ lineId: Number(lineId), acceptedQty: v.acceptedQty, qualityNote: v.qualityNote || undefined })) })}>Confirm receipt</Button></>}>
      <div className="stack">
        <p className="muted">Enter the accepted quantity after checking quantity and quality. Accepted quantities are added to Plant {po.plant} stock.</p>
        <table className="table line-editor">
          <thead><tr><th>Material</th><th className="right">Ordered</th><th className="right">Accepted</th><th>Quality note</th></tr></thead>
          <tbody>{po.lines.map((l) => (
            <tr key={l.id}><td>{l.name}</td><td className="right num">{number(l.qty)} {l.unit}</td>
              <td className="right"><input className="input qty" type="number" min="0" value={lines[l.id].acceptedQty} onChange={(e) => set(l.id, { acceptedQty: e.target.value })} /></td>
              <td><input className="input" value={lines[l.id].qualityNote} onChange={(e) => set(l.id, { qualityNote: e.target.value })} /></td></tr>
          ))}</tbody>
        </table>
        <Field label="Supplier bill no."><input className="input" value={billNo} onChange={(e) => setBillNo(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
