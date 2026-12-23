import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api.js';
import { Async, Badge, Button, Card, Field, Modal, PageHeader, useAction, useAsync } from '../components/ui.jsx';
import { money } from '../format.js';

export default function RangeDetail() {
  const { id } = useParams();
  const state = useAsync(() => api.get(`/catalogue/ranges/${id}`), [id]);
  const [run, busy] = useAction();
  const [editing, setEditing] = useState(null);

  return (
    <Async state={state}>{(r) => {
      const sizes = [...new Set(r.items.flatMap((i) => i.packs.map((p) => p.size)))];
      const toggleRange = async () => { if (await run(() => api.patch(`/catalogue/ranges/${r.id}`, { active: !r.active }), 'Saved')) state.reload(); };
      const toggleItem = async (i) => { if (await run(() => api.patch(`/catalogue/items/${i.code}`, { active: !i.active }), 'Saved')) state.reload(); };
      return (
        <>
          <PageHeader crumbs={[{ label: 'Price list', to: '/catalogue' }, { label: `${r.brand} ${r.title}` }]} title={`${r.brand} · ${r.title}`}
            subtitle={r.description}
            actions={<Button loading={busy} onClick={toggleRange}>{r.active ? 'Hide range from dealers' : 'Show range to dealers'}</Button>} />
          {r.uses.length > 0 && <p className="muted" style={{ marginBottom: 16 }}>Uses: {r.uses.join(' · ')}</p>}
          <Card pad={false} title="Pack prices (₹, ex-godown Delhi, excluding taxes)">
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Code</th><th>Shades</th>{sizes.map((s) => <th key={s} className="right">{s}</th>)}<th /></tr></thead>
                <tbody>
                  {r.items.map((i) => (
                    <tr key={i.code}>
                      <td><strong>{i.code}</strong>{!i.active && <div><Badge tone="grey">Hidden</Badge></div>}</td>
                      <td style={{ maxWidth: 380 }}>{i.name}{i.sub && <div className="muted small">{i.sub}</div>}</td>
                      {sizes.map((s) => {
                        const p = i.packs.find((x) => x.size === s);
                        return (
                          <td key={s} className="right num">
                            {p ? <button className="btn btn-ghost btn-sm" title="Change price" onClick={() => setEditing({ item: i, size: s, price: p.price })}>{money(p.price, true)}</button> : <span className="muted">—</span>}
                          </td>
                        );
                      })}
                      <td><Button size="sm" variant="ghost" onClick={() => toggleItem(i)}>{i.active ? 'Hide' : 'Show'}</Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          {editing && <PriceModal {...editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); state.reload(); }} />}
        </>
      );
    }}</Async>
  );
}

function PriceModal({ item, size, price, onClose, onSaved }) {
  const [value, setValue] = useState(String(price));
  const [run, busy] = useAction();
  const save = async () => { if (await run(() => api.put('/catalogue/prices', { itemCode: item.code, size, price: Number(value) }), 'Price updated')) onSaved(); };
  return (
    <Modal title={`${item.code} · ${size}`} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save} disabled={!(Number(value) > 0)}>Save price</Button></>}>
      <div className="stack">
        <p className="muted">{item.name}</p>
        <Field label="Dealer price (₹)" hint={`Current: ${money(price, true)}. The change is recorded in the price history and audit log.`}>
          <input className="input" type="number" min="0" step="0.01" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
        </Field>
      </div>
    </Modal>
  );
}
