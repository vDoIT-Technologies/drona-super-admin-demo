import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, qs } from '../api.js';
import { Button, Card, Field, Note, PageHeader, useAction, useAsync } from '../components/ui.jsx';
import { money, nameCase } from '../format.js';

// Typeahead over an API list endpoint.
export function Picker({ load, render, onPick, placeholder }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const t = setTimeout(() => load(q).then(setRows).catch(() => setRows([])), 250);
    return () => clearTimeout(t);
  }, [q, open]); // eslint-disable-line
  return (
    <div style={{ position: 'relative' }}>
      <input className="input" value={q} placeholder={placeholder} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 200)} onChange={(e) => setQ(e.target.value)} />
      {open && rows.length > 0 && (
        <div className="card" style={{ position: 'absolute', zIndex: 10, left: 0, right: 0, top: '100%', maxHeight: 300, overflowY: 'auto' }}>
          {rows.map((r, i) => (
            <button key={i} type="button" className="btn btn-ghost" style={{ display: 'block', width: '100%', textAlign: 'left', whiteSpace: 'normal' }}
              onMouseDown={() => { onPick(r); setQ(''); setOpen(false); }}>{render(r)}</button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function NewOrder() {
  const nav = useNavigate();
  const meta = useAsync(() => api.get('/orders/meta'), []);
  const [dealer, setDealer] = useState(null);
  const [lines, setLines] = useState([]);
  const [paymentMode, setPaymentMode] = useState('');
  const [notes, setNotes] = useState('');
  const [run, busy] = useAction();

  const addItem = (item) => setLines([...lines, { item, shade: item.shades[0] || '', packSize: item.packs[0]?.size, qty: 1 }]);
  const update = (i, patch) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const priceOf = (l) => l.item.packs.find((p) => p.size === l.packSize)?.price ?? 0;
  const subtotal = lines.reduce((a, l) => a + priceOf(l) * (Number(l.qty) || 0), 0);
  const gstRate = meta.data?.gstRate ?? 0;

  const submit = async () => {
    const out = await run(() => api.post('/orders', {
      dealerId: dealer.id, paymentMode: paymentMode || undefined, notes: notes || undefined, app: 'Centralized ERP',
      lines: lines.map((l) => ({ itemCode: l.item.code, shade: l.shade, packSize: l.packSize, qty: Number(l.qty) })),
    }), 'Order recorded');
    if (out) nav(`/orders/${out.id}`);
  };

  return (
    <>
      <PageHeader crumbs={[{ label: 'Orders', to: '/orders' }, { label: 'Record an order' }]} title="Record an order"
        subtitle="For orders received outside the Dealer App (today most dealer orders arrive on WhatsApp). Prices come from the current Dealers Price List." />
      <div className="grid grid-side">
        <div className="stack">
          <Card title="Dealer">
            {dealer ? (
              <div className="row gap"><strong className="grow">{dealer.account_name}</strong><span className="muted">{nameCase(dealer.state)} · {nameCase(dealer.group_name)}</span><Button size="sm" onClick={() => setDealer(null)}>Change</Button></div>
            ) : (
              <Picker placeholder="Search dealer by name" load={(q) => api.get(`/dealers${qs({ q, pageSize: 20 })}`).then((d) => d.rows)}
                render={(d) => <><strong>{d.account_name}</strong> <span className="muted small">{nameCase(d.state)} · {nameCase(d.group_name)} · {d.status}</span></>} onPick={setDealer} />
            )}
          </Card>
          <Card title="Products">
            <Picker placeholder="Add product: search brand, range or item code (e.g. REAL, 01C, White)" load={(q) => api.get(`/catalogue/items${qs({ q })}`)}
              render={(i) => <><strong>{i.code}</strong> · {i.brand} {i.range_title}<div className="muted small">{i.name}</div></>} onPick={addItem} />
            {lines.length > 0 && (
              <div className="table-wrap" style={{ marginTop: 14 }}>
                <table className="table line-editor">
                  <thead><tr><th>Item</th><th>Shade</th><th>Pack</th><th className="right">Qty</th><th className="right">Amount</th><th /></tr></thead>
                  <tbody>
                    {lines.map((l, i) => (
                      <tr key={i}>
                        <td><strong>{l.item.code}</strong><div className="muted small">{l.item.brand} {l.item.range_title}</div></td>
                        <td>
                          <input className="input" list={`shades-${i}`} value={l.shade} onChange={(e) => update(i, { shade: e.target.value })} />
                          <datalist id={`shades-${i}`}>{l.item.shades.map((s) => <option key={s} value={s} />)}</datalist>
                        </td>
                        <td><select className="input" value={l.packSize} onChange={(e) => update(i, { packSize: e.target.value })}>
                          {l.item.packs.map((p) => <option key={p.size} value={p.size}>{p.size} · {money(p.price, true)}</option>)}
                        </select></td>
                        <td className="right"><input className="input qty" type="number" min="1" value={l.qty} onChange={(e) => update(i, { qty: e.target.value })} /></td>
                        <td className="right num">{money(priceOf(l) * (Number(l.qty) || 0), true)}</td>
                        <td><Button size="sm" variant="ghost" onClick={() => setLines(lines.filter((_, j) => j !== i))}>Remove</Button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
        <div className="stack">
          <Card title="Summary">
            <div className="stack">
              <Field label="Payment">
                <select className="input" value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}>
                  <option value="">Not stated</option>
                  {meta.data?.paymentModes.map((p) => <option key={p}>{p}</option>)}
                </select>
              </Field>
              <Field label="Notes"><textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
              <div className="row"><span className="grow">Subtotal</span><span className="num">{money(subtotal, true)}</span></div>
              <div className="row"><span className="grow">GST ({Math.round(gstRate * 100)}%)</span><span className="num">{money(subtotal * gstRate, true)}</span></div>
              <div className="row"><strong className="grow">Total</strong><strong className="num">{money(subtotal * (1 + gstRate), true)}</strong></div>
              {dealer && dealer.status !== 'Active' && <Note tone="warn">This dealer does not have Dealer App access yet ({dealer.status}).</Note>}
              <Button variant="primary" loading={busy} disabled={!dealer || !lines.length} onClick={submit}>Record order</Button>
              <p className="muted small">The order goes to Sales for approval, as if it came from the Dealer App.</p>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
