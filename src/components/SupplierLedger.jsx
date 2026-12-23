import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { date, nameCase } from '../format.js';
import { rate as price, today } from './purchase.jsx';
import { Async, Button, Card, Field, Modal, Stat, Table, useAction, useAsync, useToast } from './ui.jsx';

// Purchase App prototype, "Next to build": "Supplier ledger: amount bought from and paid to each supplier,
// with what is still due" and "Bill photos: attach a photo of the supplier bill to each entry".

const MODES = ['Bank transfer', 'UPI', 'Cheque', 'Cash'];
const cents = (v) => Math.round(v * 100) / 100;
export const dueOf = (s) => cents(s.purchased - s.paid);
export const dueText = (due) => (due > 0 ? `${price(due)} due` : due < 0 ? `${price(-due)} advance` : 'Nothing due');

export default function SupplierLedger({ s, reload }) {
  const [paying, setPaying] = useState(false);
  const [photo, setPhoto] = useState(null); // the bill whose photo is open
  const [all, setAll] = useState(false);
  const [run] = useAction();
  const toast = useToast();
  const due = dueOf(s);

  let balance = 0;
  const rows = s.ledger.map((e) => { balance = cents(balance + e.bought - e.paid); return { ...e, balance }; }).reverse();

  const remove = async (p) => {
    if (!await run(() => api.post(`/purchase/payments/${p.id}/delete`))) return;
    reload();
    toast('Payment removed', 'ok', { label: 'Undo', onClick: async () => { if (await run(() => api.post(`/purchase/payments/${p.id}/restore`), 'Payment restored')) reload(); } });
  };

  return (
    <Card title="Supplier ledger" pad={false} actions={<Button variant="primary" onClick={() => setPaying(true)}>Record payment</Button>}>
      <div className="grid grid-3 supplier-totals">
        <Stat tint="blue" label="Bought (incl. GST)" value={price(cents(s.purchased))} />
        <Stat tint="green" label="Paid" value={price(cents(s.paid))} />
        <Stat tone={due > 0 ? 'amber' : undefined} label={due < 0 ? 'Paid in advance' : 'Still due'} value={price(Math.abs(due))} />
      </div>
      <Table rows={all ? rows : rows.slice(0, 8)} empty="No purchases or payments yet" columns={[
        { label: 'Date', render: (e) => date(e.date) },
        { label: 'Entry', render: (e) => (e.kind === 'payment'
          ? <><strong>Payment</strong><div className="muted small">{[e.mode, e.reference].filter(Boolean).join(' · ')}</div></>
          : <><strong>{e.id.startsWith('PO-') ? <Link to={`/purchase-orders/${e.id}`}>{e.id}</Link> : e.id}</strong><div className="muted small">{e.materials}</div></>) },
        { label: 'Bill', render: (e) => (e.kind === 'payment' ? '' : <>{e.bill_no || '—'}<div><button type="button" className="link-btn small" onClick={() => setPhoto(e)}>{e.has_photo ? 'View photo' : 'Add photo'}</button></div></>) },
        { label: 'Bought', align: 'right', render: (e) => (e.bought ? price(cents(e.bought)) : '') },
        { label: 'Paid', align: 'right', render: (e) => (e.kind === 'payment' ? <>{price(e.paid)}<div><button type="button" className="link-btn small" aria-label={`Remove payment ${e.id}`} onClick={() => remove(e)}>Remove</button></div></> : '') },
        { label: 'Balance due', align: 'right', render: (e) => (e.balance < 0 ? `${price(-e.balance)} advance` : price(e.balance)) },
      ]} />
      {rows.length > 8 && <div className="supplier-add"><Button size="sm" onClick={() => setAll(!all)}>{all ? 'Show the latest 8' : `Show all ${rows.length} entries`}</Button></div>}
      {paying && <PaymentModal s={s} due={due} onClose={() => setPaying(false)} onDone={() => { setPaying(false); reload(); }} />}
      {photo && <PhotoModal bill={photo} onClose={() => setPhoto(null)} onDone={() => { setPhoto(null); reload(); }} />}
    </Card>
  );
}

function PaymentModal({ s, due, onClose, onDone }) {
  const [f, setF] = useState({ amount: due > 0 ? String(due) : '', date: today(), mode: MODES[0], reference: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const [run, busy] = useAction();
  const left = cents(due - Number(f.amount));
  const save = async () => { if (await run(() => api.post(`/purchase/suppliers/${s.id}/payments`, { ...f, amount: Number(f.amount) }), 'Payment recorded')) onDone(); };
  return (
    <Modal title={`Record payment to ${nameCase(s.name)}`} onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!(cents(Number(f.amount)) > 0) || !f.date || f.date > today()} onClick={save}>Save payment</Button></>}>
      <div className="stack">
        <Field label="Amount paid (₹)" hint={`${dueText(due)} now${Number(f.amount) > 0 ? ` · ${dueText(left)} after this` : ''}`}><input className="input" type="number" min="0" step="0.01" value={f.amount} onChange={set('amount')} autoFocus /></Field>
        <Field label="Payment date"><input className="input" type="date" max={today()} value={f.date} onChange={set('date')} /></Field>
        <Field label="Paid by"><select className="input" value={f.mode} onChange={set('mode')}>{MODES.map((m) => <option key={m}>{m}</option>)}</select></Field>
        <Field label="Reference (optional)"><input className="input" maxLength={60} placeholder="e.g. UTR or cheque no." value={f.reference} onChange={set('reference')} /></Field>
      </div>
    </Modal>
  );
}

// Photos are made smaller before saving: the longest side is at most 1400 px.
async function shrink(file) {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('Choose a photo (JPG or PNG)'); });
  const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(bitmap.width * scale)), height: Math.max(1, Math.round(bitmap.height * scale)) });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.8);
}

function PhotoModal({ bill, onClose, onDone }) {
  const state = useAsync(() => (bill.has_photo ? api.get(`/purchase/bills/${bill.id}/photo`) : Promise.resolve({ image: null })), [bill.id]);
  const [run, busy] = useAction();
  const choose = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file && await run(async () => api.put(`/purchase/bills/${bill.id}/photo`, { image: await shrink(file) }), 'Bill photo saved')) onDone();
  };
  const remove = async () => { if (await run(() => api.put(`/purchase/bills/${bill.id}/photo`, { image: null }), 'Bill photo removed')) onDone(); };
  return (
    <Modal title={`Bill photo · ${bill.id}`} subtitle={bill.bill_no ? `Bill ${bill.bill_no}` : undefined} onClose={onClose}
      footer={<>{bill.has_photo && <Button variant="danger" loading={busy} onClick={remove}>Remove photo</Button>}<Button onClick={onClose}>Close</Button></>}>
      <div className="stack">
        <Async state={state}>{(d) => (d.image ? <img className="supplier-bill" src={d.image} alt={`Bill for ${bill.id}`} /> : <p className="muted">No photo yet.</p>)}</Async>
        <Field label={bill.has_photo ? 'Replace the photo' : 'Choose a photo of the bill'}><input className="input" type="file" accept="image/*" disabled={busy} onChange={choose} /></Field>
      </div>
    </Modal>
  );
}
