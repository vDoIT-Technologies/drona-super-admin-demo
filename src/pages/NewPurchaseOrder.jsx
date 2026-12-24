import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, qs } from '../api.js';
import { Async, Button, Card, Field, Note, PageHeader, useAction, useAsync } from '../components/ui.jsx';
import { money, number } from '../format.js';
import { Picker } from './NewOrder.jsx';
import { SupplierModal } from './Suppliers.jsx';

export default function NewPurchaseOrder() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const mrId = params.get('materialRequest');
  const suppliers = useAsync(() => api.get('/purchase/suppliers'), []);
  const [adding, setAdding] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [plant, setPlant] = useState('B');
  const [committedDate, setCommittedDate] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState([]);
  const [mr, setMr] = useState(null);
  const [run, busy] = useAction();

  useEffect(() => {
    if (!mrId) return;
    api.get(`/purchase/material-requests/${mrId}`).then((m) => {
      setMr(m); setPlant(m.plant);
      setLines(m.lines.map((l) => ({ key: l.id, materialId: l.material_id, name: l.name, unit: l.unit, listRate: l.list_rate, qty: String(l.qty), rate: l.list_rate ? String(l.list_rate) : '', gstPct: '' })));
    }).catch(() => {});
  }, [mrId]);

  const setLine = (key, patch) => setLines(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const subtotal = lines.reduce((a, l) => a + Number(l.qty || 0) * Number(l.rate || 0), 0);
  const gst = lines.reduce((a, l) => a + Number(l.qty || 0) * Number(l.rate || 0) * Number(l.gstPct || 0) / 100, 0);
  const ok = supplierId && lines.length && lines.every((l) => Number(l.qty) > 0 && Number(l.rate) > 0);
  const save = async () => {
    const out = await run(() => api.post('/purchase/orders', {
      supplierId: Number(supplierId), plant, committedDate: committedDate || undefined, negotiationNotes: notes || undefined, materialRequestId: mr?.id,
      lines: lines.map((l) => ({ materialId: l.materialId, qty: Number(l.qty), rate: Number(l.rate), gstPct: Number(l.gstPct) || 0 })),
    }), 'Purchase order created');
    if (out?.id) nav(`/purchase-orders/${out.id}`);
  };

  return (
    <>
      <PageHeader crumbs={[{ label: 'Purchase orders', to: '/purchase-requirements?tab=po' }, { label: 'New' }]} title="Create purchase order"
        subtitle="Agreed quantity, price and committed date. Purchase only the shortage." />
      {mr && <Note>From material request <strong>{mr.id}</strong> (batch {mr.batch_id || '—'}, Plant {mr.plant}). Quantities are the shortage.</Note>}
      <div className="stack" style={{ marginTop: 12 }}>
        <Card title="Supplier" actions={<Button size="sm" onClick={() => setAdding(true)}>Add supplier</Button>}>
          <Async state={suppliers}>{(list) => (
            <div className="form-grid">
              <Field label="Supplier"><select className="input" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}><option value="">Choose…</option>{list.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.name}{s.city ? ` · ${s.city}` : ''}</option>)}</select></Field>
              <Field label="Deliver to"><select className="input" value={plant} disabled={!!mr} onChange={(e) => setPlant(e.target.value)}><option value="A">Plant A · Resin</option><option value="B">Plant B · Paint</option><option value="W">Warehouse · Boxes</option></select></Field>
              <Field label="Committed date"><input className="input" type="date" value={committedDate} onChange={(e) => setCommittedDate(e.target.value)} /></Field>
              <Field label="Negotiation notes"><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
            </div>
          )}</Async>
        </Card>
        <Card title="Materials">
          <div className="stack">
            {lines.length > 0 && (
              <table className="table line-editor">
                <thead><tr><th>Material</th><th className="right">Qty</th><th className="right">Rate</th><th className="right">List rate</th><th className="right">GST %</th><th className="right">Amount</th><th /></tr></thead>
                <tbody>{lines.map((l) => {
                  const diff = l.listRate && Number(l.rate) ? ((Number(l.rate) - l.listRate) / l.listRate) * 100 : null;
                  return (
                    <tr key={l.key}>
                      <td>{l.name}</td>
                      <td className="right"><span className="row gap-sm"><input className="input qty" type="number" min="0" value={l.qty} onChange={(e) => setLine(l.key, { qty: e.target.value })} />{l.unit}</span></td>
                      <td className="right"><input className="input qty" type="number" min="0" step="0.01" value={l.rate} onChange={(e) => setLine(l.key, { rate: e.target.value })} /></td>
                      <td className="right num">{l.listRate ? money(l.listRate) : '—'}{diff != null && Math.abs(diff) >= 0.05 && <div className={`small ${diff > 0 ? 'red-text' : 'green-text'}`}>{diff > 0 ? '+' : ''}{diff.toFixed(1)}%</div>}</td>
                      <td className="right"><input className="input qty" type="number" min="0" value={l.gstPct} onChange={(e) => setLine(l.key, { gstPct: e.target.value })} /></td>
                      <td className="right num">{money(Number(l.qty || 0) * Number(l.rate || 0))}</td>
                      <td>{!mr && <Button size="sm" variant="ghost" onClick={() => setLines(lines.filter((x) => x.key !== l.key))}>Remove</Button>}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
            )}
            {!mr && <Picker placeholder="Add a material from the rate list of raw" load={(q) => api.get(`/purchase/materials${qs({ q })}`).then((d) => d.rows.slice(0, 30))}
              render={(m) => <>{m.name} <span className="muted small">{m.category} · list {m.rate ? money(m.rate) : '—'} · Plant A {number(m.stock_a)} / Plant B {number(m.stock_b)} {m.unit}</span></>}
              onPick={(m) => setLines([...lines, { key: Math.random(), materialId: m.id, name: m.name, unit: m.unit, listRate: m.rate, qty: '', rate: m.rate ? String(m.rate) : '', gstPct: '' }])} />}
            <div className="row" style={{ justifyContent: 'flex-end', gap: 24 }}>
              <span>Subtotal <strong>{money(subtotal)}</strong></span><span>GST <strong>{money(gst)}</strong></span><span>Total <strong>{money(subtotal + gst)}</strong></span>
            </div>
            <p className="small muted">Enter the GST % for each material as on the supplier's quotation.</p>
          </div>
        </Card>
        <div className="row gap" style={{ justifyContent: 'flex-end' }}>
          <Button onClick={() => nav(-1)}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={!ok} onClick={save}>Create purchase order</Button>
        </div>
      </div>
      {adding && <SupplierModal onClose={() => setAdding(false)} onDone={async (s) => { await suppliers.reload(); setSupplierId(String(s.id)); setAdding(false); }} />}
    </>
  );
}
