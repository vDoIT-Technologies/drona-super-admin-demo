import { useState } from 'react';
import { Check } from 'lucide-react';
import { api } from '../api.js';
import { money, number } from '../format.js';
import { Btn, DateField, GST_RATES, RateDiff, RequirementNote, Seg, SupplierField, Tag, listRate, rate, today, unitsOf } from './purchase.jsx';
import { Async, Modal, useAction, useAsync } from './ui.jsx';

// Purchase App wording for an order's status. The app has no approval step; the ERP flow does.
const LABELS = { Created: 'To approve', 'Sent to Supplier': 'Ordered', 'Part Received': 'Part received', 'Closed Short': 'Closed short' };
export const statusLabel = (s) => LABELS[s] || s;
export const DELIVER_TO = { B: 'Plant B (Paint)', A: 'Plant A (Resin)', W: 'Warehouse (Boxes)' };
const inDays = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(Date.now() + n * 864e5));

// New order for a requirement (`q`), or changes to an order (`po`).
export function OrderForm(props) {
  const suppliers = useAsync(() => api.get('/purchase/suppliers'), []);
  const materials = useAsync(() => api.get('/purchase/materials'), []);
  const title = props.po ? 'Edit purchase order' : 'New purchase order';
  if (!suppliers.data || !materials.data) return <Modal className="pw" title={title} onClose={props.onClose}><Async state={[suppliers, materials].find((s) => s.error) || { loading: true }}>{() => null}</Async></Modal>;
  return <Form {...props} title={title} suppliers={suppliers} materials={materials.data.rows} />;
}

function Form({ q, po, title, suppliers, materials, onClose, onSaved }) {
  const line = po?.lines[0];
  const m = materials.find((x) => x.id === (q?.material_id ?? line.material_id));
  // Once an order is sent, or when it has several materials, only the delivery date and the note change.
  const limited = !!po && (!['Created', 'Approved'].includes(po.status) || po.lines.length > 1);
  const [f, setF] = useState(() => (po
    ? { date: po.po_date, exp: po.committed_date || '', qty: String(line.qty), unit: line.unit, rate: line.rate, gst: line.gst_pct, supplier: po.supplier_id, plant: po.plant, note: po.negotiation_notes || '' }
    : { date: today(), exp: q.needed_by > today() ? q.needed_by : today(), qty: String(q.left), unit: q.unit, rate: m.rate ?? '', gst: GST_RATES.includes(q.last?.gst_pct) ? q.last.gst_pct : 18, supplier: q.last?.supplier_id ?? null, plant: q.plant, note: '' }));
  const set = (patch) => setF((old) => ({ ...old, ...patch }));
  const [run, busy] = useAction();
  const qty = Number(f.qty) || 0; const paid = Number(f.rate) || 0;
  const amount = qty * paid; const gst = (amount * f.gst) / 100;
  const valid = limited || (qty > 0 && paid > 0 && f.supplier && f.exp >= f.date);
  const addSupplier = async (name) => {
    const s = await run(() => api.post('/purchase/suppliers', { name }), 'Supplier added');
    if (!s) return null;
    await suppliers.reload();
    return s.id;
  };
  const save = async () => {
    const values = { supplierId: f.supplier, plant: f.plant, poDate: f.date, committedDate: f.exp || undefined, negotiationNotes: f.note.trim() || undefined };
    const item = { qty, unit: f.unit, rate: paid, gstPct: f.gst };
    const out = await run(() => (po ? api.put(`/purchase/orders/${po.id}`, limited ? { committedDate: values.committedDate, negotiationNotes: f.note } : { ...values, line: item })
      : api.post('/purchase/orders', { ...values, lines: [{ ...item, materialId: m.id, requirementId: q.id }] })), po ? 'Changes saved' : undefined);
    if (out) onSaved(out);
  };
  const plants = m.category === 'boxes' ? ['W'] : ['B', 'A'];
  return (
    <Modal className="pw" title={title} subtitle={po?.id || q.id} onClose={onClose} footer={<Btn kind="ok" icon={Check} disabled={!valid || busy} onClick={save}>{busy ? 'Saving…' : po ? 'Save changes' : 'Create purchase order'}</Btn>}>
      <div className="pw-mat"><Tag name={m.name} group={m.category} /><span className="t"><b>{m.name}{po?.lines.length > 1 && ` + ${po.lines.length - 1} more`}</b><small>{m.rate ? `${rate(m.rate)}/${m.unit}` : 'No list rate'}</small></span></div>
      {q && <RequirementNote q={q} qty={qty} unit={f.unit} left={q.left} />}
      {limited && <p className="pw-for">{po.lines.length > 1 ? 'This order has several materials.' : 'This order is with the supplier.'}<span>Only the expected delivery and the note can change.</span></p>}
      {po?.status === 'Approved' && !limited && <p className="pw-for">This order is approved.<span>Saving changes sends it back for approval.</span></p>}
      {!limited && <DateField label="PO date" value={f.date} onChange={(d) => set({ date: d, exp: f.exp < d ? d : f.exp })} />}
      <DateField label="Expected delivery" value={f.exp || inDays(7)} min={f.date} max="" quick={['In 7 days', inDays(7)]} onChange={(d) => set({ exp: d })} />
      {!limited && (
        <>
          <div className="pw-two">
            <label className="pw-field"><span>Quantity</span><input type="number" inputMode="decimal" min="0" step="any" placeholder="0" value={f.qty} onChange={(e) => set({ qty: e.target.value })} /></label>
            <div className="pw-field"><span>Unit</span><Seg label="Unit" options={unitsOf(m).map((u) => [u, u])} value={f.unit} onChange={(u) => set({ unit: u, rate: listRate(m, u) ?? f.rate })} /></div>
          </div>
          <div className="pw-quick" role="group" aria-label="Add to quantity">{[10, 50, 100, 500].map((n) => <button type="button" key={n} onClick={() => set({ qty: String(Math.round((qty + n) * 1000) / 1000) })}>+{n}</button>)}</div>
          <label className="pw-field"><span>Rate (₹ per {f.unit})</span>
            <input type="number" inputMode="decimal" min="0" step="any" value={f.rate} onChange={(e) => set({ rate: e.target.value })} />
            <small>{paid > 0 ? <RateDiff paid={paid} list={listRate(m, f.unit)} unit={f.unit} /> : 'Enter the agreed rate'}</small>
          </label>
          <div className="pw-field"><span>GST</span><Seg label="GST" options={GST_RATES.map((g) => [g, g ? `${g}%` : 'None'])} value={f.gst} onChange={(g) => set({ gst: g })} /></div>
          <SupplierField suppliers={suppliers.data.filter((s) => s.active || s.id === f.supplier)} value={f.supplier} onChange={(id) => set({ supplier: id })} onAdd={addSupplier} />
          {!f.supplier && <p className="pw-up small">Choose a supplier to continue.</p>}
          <div className="pw-field"><span>Deliver to</span><Seg label="Deliver to" options={plants.map((p) => [p, DELIVER_TO[p]])} value={f.plant} onChange={(p) => set({ plant: p })} /></div>
        </>
      )}
      <label className="pw-field"><span>Note</span><input maxLength={300} placeholder="Payment terms, delivery instructions" value={f.note} onChange={(e) => set({ note: e.target.value })} /></label>
      {!limited && (
        <div className="pw-calc">
          <div><span>{number(qty)} {f.unit} × {rate(paid)}</span><span>{rate(amount)}</span></div>
          <div><span>GST {f.gst}%</span><span>{rate(gst)}</span></div>
          <div className="big"><span>Total</span><span>{money(amount + gst, true)}</span></div>
        </div>
      )}
    </Modal>
  );
}
