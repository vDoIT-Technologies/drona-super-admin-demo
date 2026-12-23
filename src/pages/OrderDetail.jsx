import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import {
  Async, Badge, Button, Card, Field, KeyValues, Modal, Note, PageHeader, Table, Timeline, ToConfirm, useAction, useAsync,
} from '../components/ui.jsx';
import { dateTime, money, nameCase } from '../format.js';

const FLOW = ['Placed', 'Approved', 'Reserved', 'Packed', 'Dispatched', 'In Transit', 'Delivered', 'Closed'];

export function StatusFlow({ status }) {
  const off = ['On Hold', 'Changes Requested', 'Rejected'].includes(status);
  const idx = FLOW.indexOf(status);
  return (
    <div className="status-flow">
      {FLOW.map((s, i) => (
        <span key={s} className="row gap-sm">
          <span className={`step${!off && i < idx ? ' done' : ''}${s === status ? ' current' : ''}`}>{s}</span>
          {i < FLOW.length - 1 && <span className="arrow">›</span>}
        </span>
      ))}
      {off && <Badge>{status}</Badge>}
    </div>
  );
}

export default function OrderDetail() {
  const { id } = useParams();
  const state = useAsync(() => api.get(`/orders/${id}`), [id]);
  return (
    <>
      <Async state={state}>{(o) => <Body o={o} setOrder={state.setData} />}</Async>
    </>
  );
}

function Body({ o, setOrder }) {
  const [run, busy] = useAction();
  const [modal, setModal] = useState(null);
  const act = async (path, body, msg) => {
    const out = await run(() => api.post(`/orders/${o.id}/${path}`, body), msg);
    if (out) { setOrder(out.order || out); setModal(null); }
  };

  const decisionOpen = ['Placed', 'On Hold', 'Changes Requested'].includes(o.status);
  return (
    <>
      <PageHeader
        crumbs={[{ label: 'Orders', to: '/orders' }, { label: o.id }]}
        title={`${o.id} · ${o.dealer_name}`}
        subtitle={`Placed ${dateTime(o.created_at)} · ${nameCase(o.group_name) || 'No salesperson'}`}
        actions={<>
          {decisionOpen && <>
            <Button variant="primary" loading={busy} onClick={() => act('decision', { decision: 'approve' }, 'Approved and forwarded to the Inventory App')}>Approve</Button>
            <Button onClick={() => setModal({ kind: 'decision', decision: 'hold', title: 'Put order on hold' })}>Hold</Button>
            <Button onClick={() => setModal({ kind: 'decision', decision: 'request_changes', title: 'Request changes from the dealer' })}>Request changes</Button>
            <Button variant="danger" onClick={() => setModal({ kind: 'decision', decision: 'reject', title: 'Reject order' })}>Reject</Button>
          </>}
          {o.status === 'Approved' && <Button variant="primary" loading={busy} onClick={() => act('reserve', {}, 'Stock checked and reserved')}>Check & reserve stock</Button>}
          {o.status === 'Approved' && o.shortages.length > 0 && <Button loading={busy} onClick={() => act('replenish', {}, 'Replenishment requested from Plant B')}>Request from Plant B</Button>}
          {o.status === 'Reserved' && <Button variant="primary" loading={busy} onClick={() => act('pack', {}, 'Order packed')}>Mark picked, packed & labelled</Button>}
          {o.status === 'Packed' && <Button variant="primary" onClick={() => setModal({ kind: 'dispatch' })}>Dispatch</Button>}
          {['Dispatched', 'In Transit'].includes(o.status) && <>
            <Button onClick={() => setModal({ kind: 'transit' })}>Add transit update</Button>
            <Button variant="primary" onClick={() => setModal({ kind: 'deliver' })}>Record delivery</Button>
          </>}
          {o.status === 'Delivered' && <Button variant="primary" loading={busy} onClick={() => act('close', {}, 'Order closed')}>Close order</Button>}
          {['Approved', 'Reserved'].includes(o.status) && <Button variant="ghost" onClick={() => setModal({ kind: 'release' })}>Release stock & hold</Button>}
        </>}
      />

      <div className="stack">
        <Card><StatusFlow status={o.status} /></Card>
        {o.status === 'Approved' && o.shortages.length > 0 && (
          <Note tone="warn">
            Not enough stock for {o.shortages.length} line(s). Request replenishment from Plant B, then check and reserve again when the stock arrives.
            <ToConfirm>Partial dispatch policy: to confirm</ToConfirm>
          </Note>
        )}

        <div className="grid grid-side">
          <div className="stack">
            <Card title="Products" pad={false}>
              <Table rows={o.lines}
                columns={[
                  { label: 'Item', render: (l) => <><strong>{l.item_code}</strong> · {l.brand} {l.range_title}<div className="muted small">{l.shade || 'Shade not given'}</div></> },
                  { key: 'pack_size', label: 'Pack' },
                  { key: 'qty', label: 'Qty', align: 'right' },
                  { label: 'Rate', render: (l) => money(l.unit_price, true), align: 'right' },
                  { label: 'Amount', render: (l) => money(l.amount, true), align: 'right' },
                  { label: 'Reserved', align: 'right', render: (l) => <span className={o.status === 'Approved' && l.reserved_qty < l.qty ? 'red-text' : ''}>{l.reserved_qty} / {l.qty}</span> },
                  { label: 'Available now', key: 'available', align: 'right' },
                ]}
                footer={<>
                  <tr><td colSpan={4}>Subtotal</td><td className="right num">{money(o.subtotal, true)}</td><td colSpan={2} /></tr>
                  <tr><td colSpan={4}>GST</td><td className="right num">{money(o.gst, true)}</td><td colSpan={2} /></tr>
                  <tr><td colSpan={4}>Total</td><td className="right num">{money(o.total, true)}</td><td colSpan={2} /></tr>
                </>}
              />
            </Card>

            {o.requirements.length > 0 && (
              <Card title="Replenishment requests to Plant B" pad={false}>
                <Table rows={o.requirements} columns={[
                  { key: 'id', label: 'Requirement' }, { label: 'Item', render: (r) => `${r.item_code} ${r.shade} · ${r.pack_size}` },
                  { key: 'qty', label: 'Packs', align: 'right' }, { label: 'Status', render: (r) => <Badge>{r.status}</Badge> },
                  { label: 'Batch', render: (r) => (r.batch_id ? <Link to={`/batches/${r.batch_id}`}>{r.batch_id}</Link> : '—') },
                ]} />
              </Card>
            )}

            {o.shipment && (
              <Card title="Dispatch & delivery">
                <KeyValues items={[
                  ['Vehicle or transporter', o.shipment.vehicle_or_transporter], ['Invoice', o.shipment.invoice_no],
                  ['Shipment reference', o.shipment.shipment_ref], ['Destination', `${o.shipment.destination_type}${o.shipment.destination ? ` · ${o.shipment.destination}` : ''}`],
                  ['Dispatched', dateTime(o.shipment.dispatched_at)], ['Delivered', dateTime(o.shipment.delivered_at)],
                  ['Proof of delivery', o.shipment.proof_of_delivery],
                ]} />
              </Card>
            )}
          </div>

          <div className="stack">
            <Card title="Order">
              <KeyValues items={[
                ['Dealer', <Link to={`/dealers/${o.dealer_id}`}>{o.dealer_name}</Link>], ['State', nameCase(o.state)],
                ['Payment', o.payment_mode], ['Delivery address', o.delivery_address], ['Notes', o.notes],
              ]} />
            </Card>
            <Card title="Activity" actions={<Button size="sm" onClick={() => setModal({ kind: 'note' })}>Add note</Button>}>
              <Timeline items={o.events} />
            </Card>
          </div>
        </div>
      </div>

      {modal?.kind === 'decision' && <NoteModal title={modal.title} label="Note for the dealer" busy={busy} onClose={() => setModal(null)} onSave={(note) => act('decision', { decision: modal.decision, note }, 'Saved')} />}
      {modal?.kind === 'note' && <NoteModal title="Add a note" label="Note" busy={busy} onClose={() => setModal(null)} onSave={(note) => act('note', { note }, 'Note added')} />}
      {modal?.kind === 'release' && <NoteModal title="Release reserved stock and put on hold" label="Reason" busy={busy} onClose={() => setModal(null)} onSave={(note) => act('release', { note }, 'Stock released')} />}
      {modal?.kind === 'transit' && <NoteModal title="Shipment progress" label="Where is the shipment?" busy={busy} onClose={() => setModal(null)} onSave={(note) => act('transit', { note }, 'Progress recorded')} />}
      {modal?.kind === 'deliver' && <NoteModal title="Record delivery" label="Proof of delivery (destination receipt confirmation)" busy={busy} onClose={() => setModal(null)} onSave={(proofOfDelivery) => act('deliver', { proofOfDelivery }, 'Delivery recorded')} />}
      {modal?.kind === 'dispatch' && <DispatchModal order={o} busy={busy} onClose={() => setModal(null)} onSave={(body) => act('dispatch', body, 'Order dispatched')} />}
    </>
  );
}

export function NoteModal({ title, label, onSave, onClose, busy }) {
  const [note, setNote] = useState('');
  return (
    <Modal title={title} onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!note.trim()} onClick={() => onSave(note.trim())}>Save</Button></>}>
      <Field label={label}><textarea className="input" value={note} onChange={(e) => setNote(e.target.value)} autoFocus /></Field>
    </Modal>
  );
}

function DispatchModal({ order, onSave, onClose, busy }) {
  const [f, setF] = useState({ vehicleOrTransporter: '', invoiceNo: '', shipmentRef: '', destinationType: 'Dealer', destination: order.delivery_address || '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal title={`Dispatch ${order.id}`} onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!f.vehicleOrTransporter || !f.invoiceNo} onClick={() => onSave(f)}>Dispatch</Button></>}>
      <div className="form-grid">
        <Field label="Vehicle or transporter" span={2}><input className="input" value={f.vehicleOrTransporter} onChange={set('vehicleOrTransporter')} /></Field>
        <Field label="Invoice no."><input className="input" value={f.invoiceNo} onChange={set('invoiceNo')} /></Field>
        <Field label="Shipment reference"><input className="input" value={f.shipmentRef} onChange={set('shipmentRef')} /></Field>
        <Field label="Deliver to"><select className="input" value={f.destinationType} onChange={set('destinationType')}><option>Dealer</option><option>Intermediate location</option></select></Field>
        <Field label="Destination address"><input className="input" value={f.destination} onChange={set('destination')} /></Field>
      </div>
      <p className="muted small" style={{ marginTop: 12 }}>Dispatch takes the reserved stock out of the warehouse. <ToConfirm>Transport and tracking method: to confirm</ToConfirm></p>
    </Modal>
  );
}
