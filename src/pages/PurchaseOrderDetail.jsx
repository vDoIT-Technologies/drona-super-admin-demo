import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { Async, Badge, Button, Card, Field, KeyValues, Modal, Note, PageHeader, Table, Timeline, ToConfirm, useAction, useAsync } from '../components/ui.jsx';
import { date, dateTime, money, number } from '../format.js';
import { OrderForm, statusLabel } from '../components/purchase-order.jsx';
import { today } from '../components/purchase.jsx';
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
      <PageHeader crumbs={[{ label: 'Purchase orders', to: '/purchase-requirements?tab=po' }, { label: po.id }]} title={`${po.id} · ${po.supplier_name}`}
        subtitle={`Deliver to ${po.deliver_to} · created ${dateTime(po.created_at)} by ${po.created_by_name || '—'}`}
        actions={<>
          {po.status === 'Created' && <Button variant="primary" loading={busy} onClick={() => act('approve', {}, 'PO approved')}>Approve PO</Button>}
          {po.status === 'Approved' && <Button variant="primary" onClick={() => setModal('send')}>Send to supplier</Button>}
          {['Sent to Supplier', 'Part Received'].includes(po.status) && <Button variant="primary" onClick={() => setModal('receive')}>Receive material</Button>}
          {['Created', 'Approved', 'Sent to Supplier', 'Part Received'].includes(po.status) && <Button onClick={() => setModal('edit')}>Edit</Button>}
          {po.status === 'Part Received' && <Button variant="danger" onClick={() => setModal('close')}>Close PO</Button>}
          {['Created', 'Approved', 'Sent to Supplier'].includes(po.status) && <Button variant="danger" onClick={() => setModal('cancel')}>Cancel PO</Button>}
        </>} />
      <div className="stack">
        {po.aboveListRate && <Note tone="warn">One or more rates are above the current rate list of raw. Check the negotiation notes before approving.</Note>}
        <div className="grid grid-side">
          <Card title="Materials" pad={false} actions={<Badge>{statusLabel(po.status)}</Badge>}>
            <Table rows={po.lines} columns={[
              { key: 'name', label: 'Material' },
              { label: 'Qty', align: 'right', render: (l) => `${number(l.qty)} ${l.unit}` },
              { label: 'Rate', align: 'right', render: (l) => money(l.rate) },
              { label: 'List rate', align: 'right', render: (l) => (l.list_rate ? money(l.list_rate) : '—') },
              { label: 'vs list', align: 'right', render: (l) => (l.vsListPct == null ? '—' : <span className={l.vsListPct > 0 ? 'red-text' : 'green-text'}>{l.vsListPct > 0 ? '+' : ''}{l.vsListPct}%</span>) },
              { label: 'GST', align: 'right', render: (l) => `${l.gst_pct}%` },
              { label: 'Amount', align: 'right', render: (l) => money(l.amount + l.gst) },
              { label: 'Received', align: 'right', render: (l) => (l.accepted_qty == null ? '—' : <>{number(l.accepted_qty)}{l.pending > 0 && <div className="small muted">{number(l.pending)} pending</div>}{l.quality_note && <div className="small muted">{l.quality_note}</div>}</>) },
            ]} footer={(
              <>
                <tr><td colSpan={6} className="right">Subtotal</td><td className="right num">{money(po.subtotal)}</td><td /></tr>
                <tr><td colSpan={6} className="right">GST</td><td className="right num">{money(po.gst)}</td><td /></tr>
                <tr><td colSpan={6} className="right"><strong>Total</strong></td><td className="right num"><strong>{money(po.total)}</strong></td><td /></tr>
              </>
            )} />
          </Card>
          <div className="stack">
            <Card title="Receipts">{po.receipts.length ? po.receipts.map((x) => <div key={x.id} className="row gap"><span className="grow">{date(x.date)}<div className="small muted">{[x.id, x.name, x.bill_no].filter(Boolean).join(' · ')}</div></span><strong>{number(x.qty)} {x.unit}</strong></div>) : <p className="muted">{po.received_at ? `Received ${dateTime(po.received_at)}` : 'Nothing received yet.'}</p>}</Card>
            <Card title="Details">
              <KeyValues items={[
                ['Supplier', `${po.supplier_name}${po.supplier_city ? `, ${po.supplier_city}` : ''}`], ['PO date', date(po.po_date)], ['Expected delivery', po.committed_date ? <span className={po.late ? 'red-text' : ''}>{date(po.committed_date)}{po.late ? ' · overdue' : ''}</span> : null],
                ['Requirement', [...new Set(po.lines.map((l) => l.requirement_id).filter(Boolean))].map((x) => <div key={x}><Link to={`/purchase-requirements?open=${x}`}>{x}</Link></div>)],
                ['Material request', po.material_request_id ? po.material_request_id : null],
                ['Note', po.negotiation_notes], ['Approved by', po.approved_by_name], ['Sent via', po.sent_via],
                ['Bill no.', po.bill_no], ['Received', dateTime(po.received_at)],
              ]} />
            </Card>
            <Card title="History"><Timeline items={po.history} /></Card>
          </div>
        </div>
      </div>
      {modal === 'send' && <SendModal busy={busy} onClose={() => setModal(null)} onSave={(sentVia) => act('send', { sentVia }, 'Sent to supplier')} />}
      {modal === 'cancel' && <NoteModal title="Cancel purchase order" label="Reason" busy={busy} onClose={() => setModal(null)} onSave={(note) => act('cancel', { note }, 'PO cancelled')} />}
      {modal === 'receive' && <ReceiveModal po={po} busy={busy} onClose={() => setModal(null)} onSave={(body) => act('receive', body, 'Receipt saved · stock updated')} />}
      {modal === 'close' && <Modal title="Close this purchase order?" onClose={() => setModal(null)} footer={<><Button onClick={() => setModal(null)}>Keep</Button><Button variant="danger" loading={busy} onClick={() => act('close', {}, 'Purchase order closed')}>Close PO</Button></>}><p>{po.lines.filter((l) => l.pending > 0).map((l) => `${number(l.pending)} ${l.unit} of ${l.name}`).join(', ')} pending will go back to “To buy”.</p></Modal>}
      {modal === 'edit' && <OrderForm po={po} onClose={() => setModal(null)} onSaved={(out) => { setPo(out); setModal(null); }} />}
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
  const [day, setDay] = useState(today());
  const [lines, setLines] = useState(Object.fromEntries(po.lines.map((l) => [l.id, { acceptedQty: String(l.pending), qualityNote: '' }])));
  const set = (id, patch) => setLines({ ...lines, [id]: { ...lines[id], ...patch } });
  return (
    <Modal title={`Receive ${po.id} · ${po.deliver_to}`} wide onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy}
        onClick={() => onSave({ date: day, billNo: billNo || undefined, lines: Object.entries(lines).map(([lineId, v]) => ({ lineId: Number(lineId), acceptedQty: v.acceptedQty, qualityNote: v.qualityNote || undefined })) })}>Confirm receipt</Button></>}>
      <div className="stack">
        <p className="muted">Enter the accepted quantity after checking quantity and quality. Accepted quantities are saved as a purchase and added to stock. If less arrives, the rest stays pending.</p>
        <table className="table line-editor">
          <thead><tr><th>Material</th><th className="right">Pending</th><th className="right">Accepted</th><th>Quality note</th></tr></thead>
          <tbody>{po.lines.map((l) => (
            <tr key={l.id}><td>{l.name}</td><td className="right num">{number(l.pending)} of {number(l.qty)} {l.unit}</td>
              <td className="right"><input className="input qty" type="number" min="0" value={lines[l.id].acceptedQty} onChange={(e) => set(l.id, { acceptedQty: e.target.value })} /></td>
              <td><input className="input" value={lines[l.id].qualityNote} onChange={(e) => set(l.id, { qualityNote: e.target.value })} /></td></tr>
          ))}</tbody>
        </table>
        <Field label="Date received"><input className="input" type="date" min={po.po_date} max={today()} value={day} onChange={(e) => setDay(e.target.value)} /></Field>
        <Field label="Supplier bill no."><input className="input" value={billNo} onChange={(e) => setBillNo(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
