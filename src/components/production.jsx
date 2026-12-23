import { useState } from 'react';
import { Download, Factory, Lock, Pencil, Printer, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../auth.jsx';
import { number } from '../format.js';
import { production, resetSample, usingSample } from '../services/production.js';
import sheetCss from './batch-card.css?inline';
import './batch-card.css';
import { CHARGING_GROUPS, LETDOWN_GROUPS, PARAMS, TIMINGS, packedLitres, round2, shortDay, sumQty, today } from './production-utils.js';
import { Async, Badge, Button, Modal, useAction, useAsync } from './ui.jsx';

// Look and flow follow the Production App prototype (Plant B); the Inventory (warehouse) pages share the small pieces. Styles are the `pd-` classes; the printed card has its own file.

// ---------- small pieces ----------
const TONES = {
  Final: 'green', 'In Progress': 'amber', Scheduled: 'grey', Packed: 'indigo', 'Dispatched to Warehouse': 'blue', 'Reached Warehouse': 'green',
  'In stock': 'green', 'Low stock': 'amber', Critical: 'red', 'Arrived at Gate': 'amber', Expected: 'grey', Received: 'green', Requested: 'amber', 'PO Raised': 'blue',
  // Warehouse
  'Awaiting Receipt': 'amber', 'In Transit from Plant B': 'blue', Pending: 'grey', 'Stock Shortage': 'red', Reserved: 'indigo', Picking: 'blue', Packing: 'blue',
  'Ready for Dispatch': 'amber', Dispatched: 'blue', 'In Transit': 'blue', Delivered: 'green',
};
export const Status = ({ children }) => <Badge tone={TONES[children] || 'grey'}>{children}</Badge>;
export const SourceTag = ({ source, children = source }) => <span className={`pd-source${source === 'Plant A' ? ' plant' : ''}`}>{children}</span>;
export const Swatch = ({ color }) => <i className="pd-swatch" style={{ background: color || '#ddd' }} />;

export function Panel({ title, action, children, flush, className = '' }) {
  return (
    <section className={`pd-panel${flush ? ' flush' : ''} ${className}`}>
      {title && <div className="pd-panel-head"><h2>{title}</h2>{action}</div>}
      {children}
    </section>
  );
}

// `options`: [value, count]
export function Pills({ label, options, value, onChange }) {
  return (
    <div className="pd-pills" role="group" aria-label={label}>
      {options.map(([v, n, text = v]) => <button type="button" key={v} className={v === value ? 'on' : ''} aria-pressed={v === value} onClick={() => onChange(v)}>{text}{n != null && ` (${n})`}</button>)}
    </div>
  );
}

export const SearchBox = ({ value, onChange, placeholder }) => (
  <label className="pd-search"><Search size={16} aria-hidden="true" /><input type="search" value={value} placeholder={placeholder} aria-label={placeholder} onChange={(e) => onChange(e.target.value)} /></label>
);

export const Lines = ({ lines }) => <ul className="pd-lines">{lines.map((l) => <li key={l.rmId}><span>{l.name}</span><b>{number(l.qty)} {l.uom}</b></li>)}</ul>;

// Only while the pages run on sample data.
export function ResetDemo({ onReset }) {
  if (!usingSample) return null;
  return <Button onClick={async () => { await resetSample(); onReset(); }}>Reset Demo Data</Button>;
}

const Text = ({ label, value, onChange, ...rest }) => <label className="pd-field"><span>{label}</span><input value={value ?? ''} onChange={(e) => onChange(e.target.value)} {...rest} /></label>;
const Select = ({ label, value, onChange, children, ...rest }) => <label className="pd-field"><span>{label}</span><select value={value} onChange={(e) => onChange(e.target.value)} {...rest}>{children}</select></label>;

// ---------- the printed batch card ----------
function CardColumn({ title, groups, rows, scale, total }) {
  return (
    <table>
      <thead><tr><th colSpan="3" className="bar">{title}</th></tr><tr><th>SKU</th><th>Material</th><th className="r">Qty (Kg/Ltr)</th></tr></thead>
      {groups.map((g) => {
        const items = rows.filter((r) => r.group === g);
        return (
          <tbody key={g}>
            <tr className="sec"><td colSpan="3">{g}</td></tr>
            {!items.length && <tr className="none"><td>—</td><td>—</td><td className="r">—</td></tr>}
            {items.map((r, i) => <tr key={i}><td className="sku">{r.sku || '—'}</td><td>{r.material}</td><td className="r"><b>{r.qty > 0 ? `${number(round2(r.qty * scale))} ${r.uom}` : 'xxx'}</b></td></tr>)}
          </tbody>
        );
      })}
      <tfoot><tr><td colSpan="2">{total[0]}</td><td className="r">{total[1]}</td></tr></tfoot>
    </table>
  );
}

export function BatchCardSheet({ card: b, scale = 1 }) {
  const values = (title, unit, fields, from) => (
    <table>
      <thead><tr><th className="bar">{title}</th><th className="bar r">{unit}</th></tr></thead>
      <tbody>{fields.map(([k, label]) => <tr key={k}><td className="label">{label}</td><td className="r"><b>{from?.[k] || '—'}</b></td></tr>)}</tbody>
    </table>
  );
  return (
    <div className="batch-card">
      <div className="top">
        <div><span className="make"><svg width="20" height="12" viewBox="0 0 28 16" fill="none" aria-hidden="true"><path d="M7.5 2.5C4.5 2.5 2.5 5 2.5 8s2 5.5 5 5.5c4.5 0 8.5-11 13-11 3 0 5 2.5 5 5.5s-2 5.5-5 5.5c-4.5 0-8.5-11-13-11Z" stroke="#1f2f63" strokeWidth="2.6" strokeLinecap="round" /></svg>rpi PRO</span><span className="label">Shade:</span> <i className="dot" style={{ background: b.swatch || '#ddd' }} /> <strong>{b.shade}</strong></div>
        <div><span className="id">{b.id}</span> <span className={`state${b.status === 'Final' ? ' final' : ''}`}>{b.status === 'Final' ? 'Final · Locked' : b.status}</span></div>
      </div>
      <table className="meta">
        <thead><tr><th>Batch qty{scale !== 1 && ' (scaled)'}</th><th>Production date</th><th>Operator name</th><th>Remarks</th></tr></thead>
        <tbody><tr><td><b>{number(round2(b.batchQty * scale))} {b.unit}</b></td><td><b>{b.prodDate}</b></td><td><b>{b.operator}</b></td><td className="remarks"><b>{b.remarks || '—'}</b></td></tr></tbody>
      </table>
      <div className="cols">
        <div><CardColumn title="CHARGING" groups={CHARGING_GROUPS} rows={b.charging} scale={scale} total={['TOTAL', b.charging.length ? `${number(round2(sumQty(b.charging) * scale))} Kg/Ltr` : '—']} /></div>
        <div><CardColumn title="LET-DOWN" groups={LETDOWN_GROUPS} rows={b.letDown} scale={scale} total={['TOTAL', `${number(round2(b.total * scale))} Kg`]} /></div>
        <div>{values('PARAMETER', 'Qty / Value', PARAMS, b.params)}{values('Timings', 'Hrs / Date', TIMINGS, b.timings)}</div>
      </div>
    </div>
  );
}

// The card on screen as a page of its own, for printing and downloading.
function sheetDocument(card) {
  const sheet = document.querySelector('.pd-card-view .batch-card').outerHTML;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${card.id}</title><style>body{margin:16px;font-family:Inter,Arial,sans-serif}${sheetCss}</style></head><body>${sheet}</body></html>`;
}
function printCard(card) {
  const frame = Object.assign(document.createElement('iframe'), { srcdoc: sheetDocument(card), className: 'pd-print-frame', title: 'Print batch card' });
  frame.onload = () => { frame.contentWindow.onafterprint = () => frame.remove(); frame.contentWindow.print(); };
  document.body.append(frame);
}
function downloadCard(card) {
  const url = URL.createObjectURL(new Blob([sheetDocument(card)], { type: 'text/html;charset=utf-8' }));
  Object.assign(document.createElement('a'), { href: url, download: `BatchCard_${card.id}_${card.shade.replace(/\W+/g, '_')}.html` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

// ---------- dialogs ----------
// One host for every production dialog, so any page can open any of them:
//   setDialog({ kind: 'card' | 'cardForm' | 'run' | 'newRun' | 'count', ... })
export function ProductionDialogs({ dialog, setDialog, onChanged }) {
  if (!dialog) return null;
  const Dialog = { card: CardView, cardForm: CardForm, run: RunView, newRun: NewRun, count: CountFix }[dialog.kind];
  return <Dialog key={`${dialog.kind}:${dialog.id || ''}`} {...dialog} open={setDialog} onClose={() => setDialog(null)} onChanged={onChanged} />;
}

const Waiting = ({ title, state, onClose }) => <Modal className="pd" title={title} onClose={onClose}><Async state={state.error ? state : { loading: true }}>{() => null}</Async></Modal>;

function CardView({ id, open, onClose, onChanged }) {
  const { user } = useAuth();
  const state = useAsync(() => production.getCard(id), [id]);
  const [scaled, setScaled] = useState(null);
  const [run, busy] = useAction();
  const b = state.data;
  if (!b) return <Waiting title={id} state={state} onClose={onClose} />;
  const qty = scaled ?? b.batchQty;
  const scale = Number(qty) > 0 ? Number(qty) / b.batchQty : 1;
  const approve = async () => {
    if (await run(() => production.approveCard(b.id, { by: user.name }), `${b.id} approved and locked`)) { state.reload(); onChanged(); }
  };
  return (
    <Modal className="pd pd-large pd-card-view" title={`${b.id} — ${b.shade}`} subtitle="Exact RPI Pro / Drona Batch Card format" onClose={onClose}
      footer={<>
        <Button onClick={() => printCard(b)}><Printer size={14} />Print Card</Button>
        <Button onClick={() => downloadCard(b)}><Download size={14} />Download Card</Button>
        {b.status === 'Final'
          ? <Button variant="primary" onClick={() => open({ kind: 'newRun', cardId: b.id })}><Factory size={14} />Start Production</Button>
          : <><Button onClick={() => open({ kind: 'cardForm', card: b })}><Pencil size={14} />Edit Formula</Button><Button variant="ok" disabled={busy} onClick={approve}><Lock size={14} />Approve &amp; Mark Final</Button></>}
      </>}>
      <div className="pd-scale">
        <label>Scale Formula: <input type="number" min="1" value={qty} onChange={(e) => setScaled(e.target.value)} /> {b.unit} ({scale.toFixed(2)}×)</label>
        <Pills label="Batch size" value={Number(qty)} onChange={setScaled} options={[...new Set([b.batchQty, 1000, 2000])].map((v) => [v, null, number(v)])} />
      </div>
      <BatchCardSheet card={b} scale={scale} />
      <div className="pd-history">
        <h3>Revision History ({b.revisions.length})</h3>
        <ul>{[...b.revisions].reverse().map((r, i) => <li key={i}><b>{r.at} · {r.by}:</b> {r.note}</li>)}</ul>
      </div>
    </Modal>
  );
}

const blankRow = (group) => ({ group, sku: '', material: '', qty: '', uom: 'Kg' });
const startRow = (group, sku, material, qty) => ({ group, sku, material, qty, uom: 'Kg' });
const blankCard = () => ({
  cat: 'ENM', shade: '', batchQty: 1000, unit: 'Ltr', prodDate: today(), operator: '', remarks: '', swatch: '#1f2f63',
  
  charging: [startRow('Resin', 'RM-718', '718', 200), startRow('Additive', 'RM-BENT', 'Bentone', 20)],
  letDown: [startRow('Resin', 'RM-718', '718', 400), startRow('Solvent', 'RM-MTO', 'M.T.O', 100)],
  params: {}, timings: {},
});

function CardForm({ card, onClose, onChanged, open }) {
  const { user } = useAuth();
  const meta = useAsync(() => production.meta(), []);
  const materials = useAsync(() => production.listMaterials(), []);
  const [d, setD] = useState(() => card || blankCard());
  const [run, busy] = useAction();
  if (!meta.data || !materials.data) return <Waiting title="Batch card" state={meta.error ? meta : materials} onClose={onClose} />;

  const set = (patch) => setD((old) => ({ ...old, ...patch }));
  const setIn = (part, key, value) => setD((old) => ({ ...old, [part]: { ...old[part], [key]: value } }));
  const operator = d.operator || meta.data.operators[0];
  const save = async (final) => {
    const draft = { ...d, operator }; const options = { final, by: user.name };
    const saved = await run(() => (card ? production.updateCard(card.id, draft, options) : production.createCard(draft, options)), final ? 'Batch card approved and locked' : 'Batch card saved as In Progress');
    if (saved) { onChanged(); open({ kind: 'card', id: saved.id }); }
  };
  return (
    <Modal className="pd pd-large" title={card ? `Edit Batch Card ${card.id}` : 'Create Batch Card'} subtitle={`ID: ${card?.id || meta.data.nextCardIds[d.cat]} · Independent lab recipe card (exact Drona sheet fields)`} onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="outline" disabled={busy} onClick={() => save(false)}>Save as In Progress</Button><Button variant="ok" disabled={busy} onClick={() => save(true)}>Approve &amp; Mark Final</Button></>}>
      <div className="pd-form card-form">
        <Select label="Category (ID)" value={d.cat} disabled={!!card} onChange={(cat) => set({ cat })}>{meta.data.categories.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}</Select>
        <Text label="Shade *" value={d.shade} placeholder="e.g. Real PHIROZA" onChange={(shade) => set({ shade })} />
        <Text label="Batch qty" type="number" min="0" step="any" value={d.batchQty} onChange={(batchQty) => set({ batchQty })} />
        <Text label="Production date" type="date" value={d.prodDate} onChange={(prodDate) => set({ prodDate })} />
        <Select label="Operator name" value={operator} onChange={(v) => set({ operator: v })}>{meta.data.operators.map((o) => <option key={o}>{o}</option>)}</Select>
        <Text label="Remarks" value={d.remarks} placeholder="OK / special notes" onChange={(remarks) => set({ remarks })} />
      </div>
      <datalist id="pd-skus">{materials.data.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</datalist>
      <div className="pd-two">
        <FormulaRows title="CHARGING" groups={CHARGING_GROUPS} rows={d.charging} materials={materials.data} onChange={(charging) => set({ charging })} />
        <FormulaRows title="LET-DOWN" groups={LETDOWN_GROUPS} rows={d.letDown} materials={materials.data} onChange={(letDown) => set({ letDown })} />
      </div>
      <div className="pd-form small">{PARAMS.map(([k, label]) => <Text key={k} label={label} value={d.params[k]} onChange={(v) => setIn('params', k, v)} />)}</div>
      <div className="pd-form small four">{TIMINGS.map(([k, label]) => <Text key={k} label={label} value={d.timings[k]} onChange={(v) => setIn('timings', k, v)} />)}</div>
    </Modal>
  );
}

function FormulaRows({ title, groups, rows, materials, onChange }) {
  const edit = (i, patch) => onChange(rows.map((r, n) => (n === i ? { ...r, ...patch } : r)));
  // Picking a known SKU fills in its name and unit.
  const setSku = (i, sku) => {
    const m = materials.find((x) => x.id === sku);
    edit(i, m ? { sku, material: rows[i].material || m.name, uom: m.uom === 'Ltr' ? 'Ltr' : 'Kg' } : { sku });
  };
  return (
    <div className="pd-rows">
      <div className="head"><b>{title}</b><button type="button" onClick={() => onChange([...rows, blankRow(groups[0])])}>+ Add Row</button></div>
      {rows.map((r, i) => (
        <div className="line" key={i}>
          <select aria-label="Group" value={r.group} onChange={(e) => edit(i, { group: e.target.value })}>{groups.map((g) => <option key={g}>{g}</option>)}</select>
          <input aria-label="SKU" list="pd-skus" placeholder="SKU" value={r.sku} onChange={(e) => setSku(i, e.target.value)} />
          <input aria-label="Material" placeholder="Material" value={r.material} onChange={(e) => edit(i, { material: e.target.value })} />
          <input aria-label="Quantity" type="number" min="0" step="any" placeholder="Qty" value={r.qty} onChange={(e) => edit(i, { qty: e.target.value })} />
          <button type="button" aria-label="Remove row" onClick={() => onChange(rows.filter((_, n) => n !== i))}><Trash2 size={14} /></button>
        </div>
      ))}
      {!rows.length && <p>No rows (leave empty if clear/let-down only).</p>}
    </div>
  );
}

const NEXT_STEP = { Scheduled: ['In Progress', 'Start Production', 'primary'], 'In Progress': ['Packed', 'Save & Mark Packed', 'ok'], Packed: ['Dispatched to Warehouse', 'Dispatch to Warehouse', 'blue'], 'Dispatched to Warehouse': ['Reached Warehouse', 'Mark Reached Warehouse', 'ok'] };

function RunView({ id, open, onClose, onChanged }) {
  const meta = useAsync(() => production.meta(), []);
  const state = useAsync(() => production.getRun(id), [id]);
  const [edited, setEdited] = useState(null); // container counts typed but not saved yet
  const [run, busy] = useAction();
  const p = state.data;
  if (!p || !meta.data) return <Waiting title={id} state={state.error ? state : meta} onClose={onClose} />;

  const packs = edited || p.packs;
  const canPack = ['In Progress', 'Packed'].includes(p.status);
  const filled = packedLitres(packs, meta.data.containers);
  const left = round2(p.qty - filled);
  const next = NEXT_STEP[p.status];
  const act = async (fn, message) => { if (await run(fn, message)) { setEdited(null); state.reload(); onChanged(); } };
  // Typed counts are kept however the dialog is left, as in the Production App.
  const leave = (then) => async () => { if (edited) { if (!await run(() => production.saveRunPacks(p.id, packs))) return; onChanged(); } then(); };
  const close = leave(onClose);
  const savePacks = () => act(() => production.saveRunPacks(p.id, packs), 'Container counts saved');
  const advance = () => act(async () => { if (edited) await production.saveRunPacks(p.id, packs); return production.setRunStatus(p.id, next[0]); }, `${p.id}: ${next[0]}`);
  return (
    <Modal className="pd pd-large" title={`${p.id} — ${p.shade}`} subtitle={`Planned ${shortDay(p.date)} · Operator: ${p.operator}`} onClose={close}
      footer={<><Button onClick={close}>Close</Button>{p.status === 'Packed' && <Button variant="ok" disabled={busy || !filled} onClick={savePacks}>Save &amp; Mark Packed</Button>}{next && <Button variant={next[2]} disabled={busy || (p.status === 'In Progress' && !filled)} onClick={advance}>{next[1]}</Button>}</>}>
      <div className="pd-between"><Status>{p.status}</Status><span className="muted small">Ref Batch Card: <button type="button" className="pd-link mono" onClick={leave(() => open({ kind: 'card', id: p.cardId }))}>{p.cardId}</button></span></div>
      <div className="pd-figures">
        <div><span>Target</span><b>{number(p.qty)} L</b></div>
        <div className="tint"><span>Filled</span><b>{number(filled)} L</b></div>
        <div><span>Diff</span><b className={left < 0 ? 'red-text' : ''}>{number(left)} L</b></div>
      </div>
      <div className="pd-box">
        <h3>Plant B Container Filling ({meta.data.containers.length} Sizes)</h3>
        <div className="pd-containers">{meta.data.containers.map((c) => (
          <label key={c.id}><span>{c.label}<i>{number((packs[c.id] || 0) * c.litres)} L</i></span>
            <input type="number" min="0" step="1" placeholder="0" disabled={!canPack} value={packs[c.id] ?? ''} onChange={(e) => setEdited({ ...packs, [c.id]: e.target.value })} />
          </label>
        ))}</div>
      </div>
    </Modal>
  );
}

function NewRun({ cardId, open, onClose, onChanged }) {
  const meta = useAsync(() => production.meta(), []);
  const cards = useAsync(async () => (await production.listCards()).filter((b) => b.status === 'Final'), []);
  const [f, setF] = useState({ cardId: cardId || '', qty: 1000, date: today(), operator: '' });
  const [run, busy] = useAction();
  if (!meta.data || !cards.data) return <Waiting title="Schedule New Production" state={cards.error ? cards : meta} onClose={onClose} />;
  const body = { ...f, qty: Number(f.qty), cardId: f.cardId || cards.data[0]?.id, operator: f.operator || meta.data.operators[0] };
  const set = (patch) => setF((old) => ({ ...old, ...patch }));
  const save = async () => { const made = await run(() => production.createRun(body), 'Production scheduled'); if (made) { onChanged(); open({ kind: 'run', id: made.id }); } };
  return (
    <Modal className="pd" title="Schedule New Production" subtitle="Only FINAL (approved) Batch Cards can be selected" onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || !body.cardId || !(body.qty > 0) || !body.date} onClick={save}>Create PR</Button></>}>
      <div className="pd-form two plain">
        <Select label="Select FINAL Batch Card" value={body.cardId} onChange={(v) => set({ cardId: v })}>{cards.data.map((b) => <option key={b.id} value={b.id}>{b.id} · {b.shade} ({number(b.batchQty)} L)</option>)}</Select>
        <Text label="Quantity (L)" type="number" min="1" value={f.qty} onChange={(qty) => set({ qty })} />
        <Text label="Planned Date" type="date" value={f.date} onChange={(v) => set({ date: v })} />
        <Select label="Operator" value={body.operator} onChange={(operator) => set({ operator })}>{meta.data.operators.map((o) => <option key={o}>{o}</option>)}</Select>
      </div>
    </Modal>
  );
}

function CountFix({ material: m, onClose, onChanged }) {
  const [qty, setQty] = useState(m.stock);
  const [run, busy] = useAction();
  const save = async () => { if (await run(() => production.fixCount(m.id, qty), `${m.name} count updated`)) { onChanged(); onClose(); } };
  return (
    <Modal className="pd" title="Quick Physical Count Fix" subtitle={m.name} onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || qty === '' || Number(qty) < 0} onClick={save}>Save Actual Stock</Button></>}>
      <p className="pd-box">System quantity: <b>{number(m.stock)} {m.uom}</b></p>
      <Text label={`Actual floor quantity (${m.uom})`} type="number" min="0" step="any" value={qty} onChange={setQty} />
    </Modal>
  );
}
