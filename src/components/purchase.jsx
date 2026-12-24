import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, Check, ChevronDown, ChevronLeft, ChevronRight, Pencil, Plus, RotateCw, Search, Trash2 } from 'lucide-react';
import { api, qs } from '../api.js';
import { date, money, nameCase, number } from '../format.js';
import { Async, Modal, useAction, useAsync, useToast } from './ui.jsx';

// Look and flow follow the Purchase App prototype ("Drona Purchase – Web App"). Styles are the `pw-` classes.

export const GST_RATES = [0, 5, 12, 18];
const istDay = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(ms));
export const today = () => istDay(Date.now());
const yesterday = () => istDay(Date.now() - 864e5);
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const rate = (v) => (v == null ? '—' : inr.format(v)); // ₹275, ₹247.69
export const sum = (rows, key) => rows.reduce((a, r) => a + r[key], 0);
export const unitsOf = (m) => (m.ltr_rate && m.unit !== 'ltr' ? [m.unit, 'ltr'] : [m.unit]);
export const listRate = (m, unit) => (unit === m.unit ? m.rate : m.ltr_rate);

export const shiftMonth = (month, by) => { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7); };
export const monthName = (month, style = 'long') => new Date(`${month}-01T00:00:00`).toLocaleDateString('en-IN', style === 'long' ? { month: 'long', year: 'numeric' } : { month: 'short' });
const longDate = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const thisYear = () => today().slice(0, 4);
export const dayLabel = (d) => (d === today() ? 'Today' : d === yesterday() ? 'Yesterday'
  : new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', ...(d.startsWith(thisYear()) ? {} : { year: 'numeric' }) }));

// ---------- small pieces ----------
const GROUP_COLORS = { solvent: '#2f6bbd', binder: '#1f2f63', pigment: '#3b4f8c', additive: '#2557a0', drier: '#18244f', extender: '#737987', silver: '#565c6a', epoxy: '#4f86cf', boxes: '#8a4b1f' };
const PALETTE = Object.values(GROUP_COLORS).slice(0, 8);
export const groupColor = (id) => GROUP_COLORS[id] || '#565c6a';
const nameColor = (name) => PALETTE[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length];
const initials = (name) => {
  const w = name.replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/);
  return (w.length > 1 ? w[0][0] + w[1][0] : w[0].slice(0, 2)).toUpperCase();
};
export const Tag = ({ name, group, small }) => <span className={`pw-tag${small ? ' small' : ''}`} style={{ background: group ? groupColor(group) : nameColor(name) }} aria-hidden="true">{initials(name)}</span>;

export function Btn({ kind = '', icon: Icon, children, ...rest }) {
  return <button type="button" className={`pw-btn ${kind}`} {...rest}>{Icon && <Icon size={20} aria-hidden="true" />}{children}</button>;
}

export function SearchBox({ value, onChange, placeholder, autoFocus }) {
  return <label className="pw-search"><Search size={20} aria-hidden="true" /><input type="search" value={value} placeholder={placeholder} aria-label={placeholder} autoComplete="off" autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} /></label>;
}

// `items`: { id, name, count }
export function GroupChips({ items, value, onChange, all = 'All' }) {
  return (
    <div className="pw-chips" role="group" aria-label="Group">
      <button type="button" className={value ? '' : 'on'} aria-pressed={!value} onClick={() => onChange('')}>{all}</button>
      {items.map((g) => <button type="button" key={g.id} className={g.id === value ? 'on' : ''} aria-pressed={g.id === value} onClick={() => onChange(g.id)}><i style={{ background: groupColor(g.id) }} />{g.name}{g.count != null && ` ${g.count}`}</button>)}
    </div>
  );
}

export function Seg({ options, value, onChange, label }) {
  return (
    <div className="pw-seg" role="group" aria-label={label}>
      {options.map(([v, text]) => <button type="button" key={v} className={v === value ? 'on' : ''} aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}
    </div>
  );
}

export const Stats = ({ items }) => <div className="pw-stats">{items.map(([label, value]) => <div key={label}><b>{value}</b><span>{label}</span></div>)}</div>;
export const Rows = ({ items }) => <dl className="pw-kv">{items.map(([k, v], i) => <div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;

export function PurchaseRow({ p, onClick, byDate }) {
  return (
    <button type="button" className="pw-row" onClick={() => onClick(p)}>
      {!byDate && <Tag name={p.material} group={p.category} />}
      <span className="t"><b>{byDate ? date(p.date) : p.material}</b><small>{number(p.qty)} {p.unit} × {rate(p.rate)}{p.supplier ? ` · ${nameCase(p.supplier)}` : ''}{p.po_id ? ` · ${p.po_id}` : ''}</small></span>
      <span className="a"><b>{money(p.total)}</b><small>{p.gst_pct ? 'incl. GST' : 'no GST'}</small></span>
    </button>
  );
}

export function MaterialRow({ m, groupName, onClick }) {
  return (
    <button type="button" className="pw-row" onClick={() => onClick(m)}>
      <Tag name={m.name} group={m.category} />
      <span className="t"><b className="full">{m.name}</b><small>{groupName(m.category)}{m.last_bought ? ` · last bought ${date(m.last_bought)}` : ''}</small></span>
      <span className="a"><b>{m.rate ? rate(m.rate) : '—'}</b><small>{m.rate ? `per ${m.unit}` : 'No list rate'}{m.ltr_rate && m.unit !== 'ltr' ? ` · ${rate(m.ltr_rate)}/ltr` : ''}</small></span>
    </button>
  );
}

export function RateDiff({ paid, list, unit }) {
  if (!list) return <span className="pw-muted">No list rate for this unit</span>;
  const diff = Math.round((paid - list) * 100) / 100;
  if (!diff) return <span className="pw-muted">Same as list rate</span>;
  return <span className={diff > 0 ? 'pw-up' : 'pw-down'}>{diff > 0 ? '+' : '−'}{rate(Math.abs(diff))} vs list rate {rate(list)}/{unit}</span>;
}

// Copies rows (the first is the heading) so they can be pasted into Excel.
export function useCopyTable() {
  const toast = useToast();
  const cell = (v) => String(v ?? '').replace(/[\t\r\n]+/g, ' ');
  return async (lines) => {
    try { await navigator.clipboard.writeText(lines.map((l) => l.map(cell).join('\t')).join('\n')); toast('Copied. Paste into Excel.'); } catch { toast('The browser did not allow copying. Use Download.', 'error'); }
  };
}

// Deletes a purchase and offers Undo. Resolves to true when it was deleted.
export function useDeletePurchase(reload) {
  const [run] = useAction();
  const toast = useToast();
  return async (p) => {
    if (!await run(() => api.post(`/purchase/purchases/${p.id}/delete`))) return false;
    reload();
    toast('Purchase deleted', 'ok', { label: 'Undo', onClick: async () => { if (await run(() => api.post(`/purchase/purchases/${p.id}/restore`), 'Purchase restored')) reload(); } });
    return true;
  };
}

// ---------- record / edit ----------
// `start` holds the values to begin with; an `id` means edit. Without a material it starts at "Choose material".
export function PurchaseForm({ start = {}, onClose, onSaved }) {
  const materials = useAsync(() => api.get('/purchase/materials'), []);
  const suppliers = useAsync(() => api.get('/purchase/suppliers'), []);
  const failed = [materials, suppliers].find((s) => s.error);
  if (!materials.data || !suppliers.data) {
    return <Modal className="pw" title="Record purchase" onClose={onClose}><Async state={failed || { loading: true }}>{() => null}</Async></Modal>;
  }
  return <Entry start={start} list={materials.data} suppliers={suppliers} onClose={onClose} onSaved={onSaved} />;
}

function Entry({ start, list, suppliers, onClose, onSaved }) {
  const byId = (id) => list.rows.find((m) => m.id === id);
  const fresh = (m) => (m ? { material_id: m.id, unit: m.unit, rate: m.rate ?? '' } : { material_id: null, unit: 'kg', rate: '' });
  const [f, setF] = useState(() => ({ date: today(), qty: '', gst_pct: 18, supplier_id: null, bill_no: '', note: '', ...fresh(byId(start.material_id)), ...start }));
  const [picking, setPicking] = useState(!byId(f.material_id));
  const set = (patch) => setF((old) => ({ ...old, ...patch }));
  const [run, busy] = useAction();
  const m = byId(f.material_id);
  const groupName = (id) => list.groups.find((g) => g.id === id)?.name || id;
  const forReq = !f.id && start.requirement; // buying for this purchase requirement

  if (picking) return <PickMaterial list={list} groupName={groupName} onClose={onClose} onBack={m && (() => setPicking(false))} onPick={(x) => { if (x.id !== f.material_id) set(fresh(x)); setPicking(false); }} />;

  const qty = Number(f.qty) || 0; const paid = Number(f.rate) || 0;
  const amount = qty * paid; const gst = (amount * f.gst_pct) / 100;
  const valid = qty > 0 && paid > 0 && f.date && f.date <= today();
  const addSupplier = async (name) => {
    const s = await run(() => api.post('/purchase/suppliers', { name }), 'Supplier added');
    if (!s) return null;
    await suppliers.reload();
    return s.id;
  };
  const save = async () => {
    const body = { date: f.date, materialId: f.material_id, qty, unit: f.unit, rate: paid, gstPct: f.gst_pct, supplierId: f.supplier_id, billNo: f.bill_no, note: f.note, requirementId: forReq ? forReq.id : undefined };
    const done = await run(() => (f.id ? api.put(`/purchase/purchases/${f.id}`, body) : api.post('/purchase/purchases', body)), f.id ? 'Changes saved' : 'Purchase saved');
    if (done) onSaved(f.date);
  };

  return (
    <Modal className="pw" title={f.id ? 'Edit purchase' : 'Purchase details'} subtitle={f.id || forReq?.id || 'Step 2 of 2'} onBack={f.id || forReq ? undefined : () => setPicking(true)} onClose={onClose}
      footer={<Btn kind="ok" icon={Check} disabled={!valid || busy} onClick={save}>{busy ? 'Saving…' : f.id ? 'Save changes' : 'Save purchase'}</Btn>}>
      <div className="pw-mat">
        <Tag name={m.name} group={m.category} />
        <span className="t"><b>{m.name}</b><small>{groupName(m.category)}{m.rate ? ` · ${rate(m.rate)}/${m.unit}` : ''}</small></span>
        {!forReq && <button type="button" className="pw-link" onClick={() => setPicking(true)}>Change</button>}
      </div>
      {forReq && <RequirementNote q={forReq} qty={qty} unit={f.unit} left={forReq.left} />}
      <DateField value={f.date} onChange={(d) => set({ date: d })} />
      <div className="pw-two">
        <label className="pw-field"><span>Quantity</span><input type="number" inputMode="decimal" min="0" step="any" placeholder="0" autoFocus value={f.qty} onChange={(e) => set({ qty: e.target.value })} /></label>
        <div className="pw-field"><span>Unit</span><Seg label="Unit" options={[...new Set([...unitsOf(m), f.unit])].map((u) => [u, u])} value={f.unit} onChange={(u) => set({ unit: u, rate: listRate(m, u) ?? f.rate })} /></div>
      </div>
      <div className="pw-quick" role="group" aria-label="Add to quantity">{[10, 50, 100, 500].map((n) => <button type="button" key={n} onClick={() => set({ qty: String(Math.round((qty + n) * 1000) / 1000) })}>+{n}</button>)}</div>
      <label className="pw-field"><span>Rate (₹ per {f.unit})</span>
        <input type="number" inputMode="decimal" min="0" step="any" value={f.rate} onChange={(e) => set({ rate: e.target.value })} />
        <small>{paid > 0 ? <RateDiff paid={paid} list={listRate(m, f.unit)} unit={f.unit} /> : 'Enter the rate paid'}</small>
      </label>
      <div className="pw-field"><span>GST</span><Seg label="GST" options={GST_RATES.map((g) => [g, g ? `${g}%` : 'None'])} value={f.gst_pct} onChange={(g) => set({ gst_pct: g })} /></div>
      <SupplierField suppliers={suppliers.data.filter((s) => s.active || s.id === f.supplier_id)} value={f.supplier_id} onChange={(id) => set({ supplier_id: id })} onAdd={addSupplier} />
      <details className="pw-more" open={!!(start.bill_no || start.note) || undefined}>
        <summary>Bill no. and note (optional)</summary>
        <label className="pw-field"><span>Bill / invoice no.</span><input maxLength={60} placeholder="e.g. SH-2291" value={f.bill_no || ''} onChange={(e) => set({ bill_no: e.target.value })} /></label>
        <label className="pw-field"><span>Note</span><input maxLength={300} placeholder="Anything to remember" value={f.note || ''} onChange={(e) => set({ note: e.target.value })} /></label>
      </details>
      <div className="pw-calc">
        <div><span>{number(qty)} {f.unit} × {rate(paid)}</span><span>{rate(amount)}</span></div>
        <div><span>GST {f.gst_pct}%</span><span>{rate(gst)}</span></div>
        <div className="big"><span>Total</span><span>{rate(amount + gst)}</span></div>
      </div>
      <p className="pw-note">This does not change plant stock. Stock is added when a purchase order is received.</p>
    </Modal>
  );
}

// kg ↔ ltr by the material's two list rates, as the API does.
export const inUnit = (m, qty, from, to) => (from === to || !m.ltr_rate || !m.rate ? qty : to === 'ltr' ? (qty * m.rate) / m.ltr_rate : (qty * m.ltr_rate) / m.rate);

// What the typed quantity does for the requirement.
export function RequirementNote({ q, qty, unit, left }) {
  const after = left - Math.round(inUnit(q, qty, unit, q.unit));
  return (
    <p className="pw-for">Buying for requirement {q.id} · {number(left)} {q.unit} still needed
      <span>{after > 0 ? `${number(after)} ${q.unit} still to buy after this` : after < 0 ? `${number(-after)} ${q.unit} more than required` : 'This covers the full requirement'}</span>
    </p>
  );
}

function PickMaterial({ list, groupName, onPick, onBack, onClose }) {
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('');
  const words = q.trim().toLowerCase();
  const found = list.rows.filter((m) => (!group || m.category === group) && m.name.toLowerCase().includes(words));
  const recent = list.rows.filter((m) => m.last_bought).sort((a, b) => b.last_bought.localeCompare(a.last_bought)).slice(0, 4);
  const row = (m) => <MaterialRow key={m.id} m={m} groupName={groupName} onClick={onPick} />;
  return (
    <Modal className="pw pw-pick" title="Choose material" subtitle="Step 1 of 2" onBack={onBack} onClose={onClose}>
      <SearchBox value={q} onChange={setQ} placeholder="Search material" autoFocus />
      {!words && !group && recent.length > 0 && <><h3 className="pw-sec">Bought recently</h3><div className="pw-list">{recent.map(row)}</div><h3 className="pw-sec">All materials</h3></>}
      <GroupChips all={`All ${list.rows.length}`} value={group} onChange={setGroup} items={list.groups.map((g) => ({ ...g, count: list.rows.filter((m) => m.category === g.id).length }))} />
      {found.length ? <div className="pw-list">{found.map(row)}</div> : <p className="pw-empty">No material matches.</p>}
    </Modal>
  );
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// `min` and `max` limit the days; `quick` is the shortcut beside Today: [label, day].
export function DateField({ value, onChange, label = 'Date', min = '', max = today(), quick = ['Yesterday', yesterday()] }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(value.slice(0, 7));
  const now = today();
  const [y, mo] = month.split('-').map(Number);
  const pick = (d) => { onChange(d); setOpen(false); };
  return (
    <div className="pw-field"><span>{label}</span>
      <button type="button" className={`pw-drop${open ? ' open' : ''}`} aria-expanded={open} aria-label={`${label}, ${longDate(value)}`} onClick={() => { setMonth(value.slice(0, 7)); setOpen(!open); }}>
        <span>{longDate(value)}{value === now ? ' · Today' : ''}</span><Calendar size={20} aria-hidden="true" />
      </button>
      {open && (
        <div className="pw-cal">
          <div className="head">
            <button type="button" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft size={20} /></button>
            <b>{monthName(month)}</b>
            <button type="button" aria-label="Next month" disabled={!!max && month >= max.slice(0, 7)} onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight size={20} /></button>
          </div>
          <div className="days">
            {WEEKDAYS.map((d) => <span key={d}>{d}</span>)}
            {Array.from({ length: new Date(y, mo, 0).getDate() }, (_, i) => {
              const d = `${month}-${String(i + 1).padStart(2, '0')}`;
              return <button type="button" key={d} disabled={(!!max && d > max) || d < min} className={`${d === value ? 'on' : ''}${d === now ? ' now' : ''}`} aria-label={longDate(d)} aria-pressed={d === value}
                style={i ? undefined : { gridColumnStart: new Date(y, mo - 1, 1).getDay() + 1 }} onClick={() => pick(d)}>{i + 1}</button>;
            })}
          </div>
          <div className="pw-pair"><Btn kind="ghost" onClick={() => pick(quick[1])}>{quick[0]}</Btn><Btn onClick={() => pick(now)}>Today</Btn></div>
        </div>
      )}
    </div>
  );
}

export function SupplierField({ suppliers, value, onChange, onAdd }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const box = useRef(null);
  const chosen = suppliers.find((s) => s.id === value);
  const words = q.trim().toLowerCase();
  const found = suppliers.filter((s) => `${s.name} ${s.city || ''}`.toLowerCase().includes(words));
  const exact = suppliers.some((s) => s.name.toLowerCase() === words);
  const close = () => { setOpen(false); setQ(''); };
  const pick = (id) => { onChange(id); close(); };
  const add = async () => { const id = await onAdd(q.trim()); if (id) pick(id); };
  useEffect(() => {
    if (!open) return undefined;
    box.current.scrollIntoView({ block: 'nearest' });
    const outside = (e) => { if (!box.current?.contains(e.target)) close(); };
    document.addEventListener('mousedown', outside);
    return () => document.removeEventListener('mousedown', outside);
  }, [open]);
  const onKeyDown = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); close(); }
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); if (words && found.length) pick(found[0].id); }
  };
  return (
    <div className="pw-field" ref={box}><span>Supplier</span>
      {!open ? (
        <button type="button" className="pw-drop" aria-expanded="false" onClick={() => setOpen(true)}><span className={chosen ? '' : 'pw-muted'}>{chosen ? nameCase(chosen.name) : 'Choose supplier'}</span><ChevronDown size={20} aria-hidden="true" /></button>
      ) : (
        <div onKeyDown={onKeyDown}>
          <div className="pw-drop open"><Search size={19} aria-hidden="true" />
            <input autoFocus value={q} aria-label="Search supplier" placeholder={chosen ? nameCase(chosen.name) : 'Type to search supplier'} autoComplete="off" onChange={(e) => setQ(e.target.value)} />
            <button type="button" aria-label="Close supplier list" onClick={close}><ChevronDown size={20} /></button>
          </div>
          <div className="pw-dd">
            <div className="list">
              {found.map((s) => <button type="button" key={s.id} className={s.id === value ? 'on' : ''} onClick={() => pick(s.id)}><Tag small name={s.name} /><span className="t"><b>{nameCase(s.name)}</b><small>{s.city}</small></span>{s.id === value && <Check size={20} aria-hidden="true" />}</button>)}
              {!found.length && <p className="pw-empty">No supplier found</p>}
            </div>
            <div className="foot">
              <span>{words ? `${found.length} found` : `${suppliers.length} suppliers · type a name to add a new one`}</span>
              {words && !exact ? <button type="button" className="pw-link" onClick={add}>+ Add “{q.trim()}”</button>
                : chosen && <button type="button" className="pw-link" onClick={() => pick(null)}>Clear</button>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- details ----------
export function PurchaseView({ p, groupName, onClose, onForm, onDelete }) {
  const [sure, setSure] = useState(false);
  const direct = p.source === 'direct';
  // "Buy again" keeps what was bought and from whom; the bill and note belong to the old purchase.
  const again = { material_id: p.material_id, qty: p.qty, unit: p.unit, rate: p.rate, gst_pct: GST_RATES.includes(p.gst_pct) ? p.gst_pct : 18, supplier_id: p.supplier_id };
  const edit = { ...again, id: p.id, date: p.date, gst_pct: p.gst_pct, bill_no: p.bill_no, note: p.note };
  if (sure) {
    return (
      <Modal className="pw pw-ask" title="Delete this purchase?" onClose={() => setSure(false)}>
        <p>{p.material} · {p.id}</p>
        <div className="pw-pair"><Btn kind="ghost" onClick={() => setSure(false)}>Keep</Btn><Btn onClick={() => onDelete(p)}>Delete</Btn></div>
      </Modal>
    );
  }
  return (
    <Modal className="pw" title={p.source === 'po' ? 'Purchase order' : 'Purchase'} subtitle={p.id} onClose={onClose}>
      <div className="pw-who"><Tag name={p.material} group={p.category} /><span className="t"><b>{p.material}</b><small>{groupName(p.category)}</small></span></div>
      <div className="pw-big"><b>{rate(p.total)}</b><small>{date(p.date)}</small></div>
      <Rows items={[
        ['Quantity', `${number(p.qty)} ${p.unit}`], ['Rate', `${rate(p.rate)} / ${p.unit}`], ['Against list rate', <RateDiff paid={p.rate} list={p.list_rate} unit={p.unit} />],
        ['Amount', rate(p.amount)], ['GST', p.gst_pct ? `${p.gst_pct}% · ${rate(p.total - p.amount)}` : 'None'],
        ['Supplier', nameCase(p.supplier) || '—'], ['Bill no.', p.bill_no || '—'], ['Note', p.note || '—'],
        ...(p.requirement_id ? [['Requirement', p.requirement_id]] : []),
        ...(p.po_id ? [['Purchase order', <Link to={`/purchase-orders/${p.po_id}`}>{p.po_id}</Link>]] : []),
        ...(p.source === 'po' ? [] : [['Order no.', p.id]]),
      ]} />
      <Btn kind="ok" icon={RotateCw} onClick={() => onForm(again)}>Buy again</Btn>
      {direct && <div className="pw-pair"><Btn kind="ghost" icon={Trash2} onClick={() => setSure(true)}>Delete</Btn><Btn icon={Pencil} onClick={() => onForm(edit)}>Edit</Btn></div>}
    </Modal>
  );
}

// Rate paid at each purchase, oldest to newest, with the list rate as a dashed line.
function RateChart({ rows, list, unit, onPurchase }) {
  const pts = rows.filter((r) => r.unit === unit).reverse();
  if (!pts.length) return null;
  const values = [...pts.map((p) => p.rate), ...(list ? [list] : [])];
  let lo = Math.min(...values); let hi = Math.max(...values);
  const room = (hi - lo) * 0.25 || hi * 0.1 || 1;
  lo -= room; hi += room;
  const x = (i) => (pts.length === 1 ? 50 : (i * 100) / (pts.length - 1));
  const y = (v) => (1 - (v - lo) / (hi - lo)) * 100;
  return (
    <>
      <h3 className="pw-sec">Rate paid over time<small>Tap a point</small></h3>
      <div className="pw-chart">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {list && <line x1="0" x2="100" y1={y(list)} y2={y(list)} />}
          <polyline points={pts.map((p, i) => `${x(i)},${y(p.rate)}`).join(' ')} />
        </svg>
        {list && <span className="list" style={{ top: `${y(list)}%` }}>List {rate(list)}</span>}
        {pts.map((p, i) => (
          <button type="button" key={p.key} className={list && p.rate > list ? 'up' : list && p.rate < list ? 'down' : ''} style={{ left: `${x(i)}%`, top: `${y(p.rate)}%` }}
            title={`${date(p.date)} · ${rate(p.rate)}/${p.unit}`} aria-label={`${date(p.date)}, ${rate(p.rate)} per ${p.unit}`} onClick={() => onPurchase(p)}><span>{rate(p.rate)}</span></button>
        ))}
      </div>
    </>
  );
}

export function MaterialView({ m, groupName, onClose, onRecord, onSetRate, onPurchase }) {
  const state = useAsync(() => api.get(`/purchase/purchases${qs({ materialId: m.id })}`), [m.id]);
  const stock = (v) => (v == null ? '—' : `${number(v)} ${m.unit}`);
  return (
    <Modal className="pw" title={m.name} subtitle={groupName(m.category)} onClose={onClose}>
      <div className="pw-who"><Tag name={m.name} group={m.category} /><span className="t"><b>{m.name}</b><small>{groupName(m.category)}</small></span>{onSetRate && <button type="button" className="pw-link" onClick={onSetRate}>Set rate</button>}</div>
      <div className="pw-big"><b>{m.rate ? rate(m.rate) : '—'}<i> / {m.unit}</i></b><small>{m.ltr_rate && m.unit !== 'ltr' ? `${rate(m.ltr_rate)} / ltr · ` : ''}List rate, {date(m.rate_as_of)}</small></div>
      <Async state={state}>{(rows) => {
        const same = rows.filter((r) => r.unit === m.unit);
        const bought = sum(same, 'qty');
        return (
          <>
            <Stats items={[['Purchases', rows.length], [`Total ${m.unit}`, number(bought)], ['Avg rate paid', bought ? rate(sum(same, 'amount') / bought) : '—']]} />
            <RateChart rows={rows} list={m.rate} unit={m.unit} onPurchase={onPurchase} />
            <div className="pw-gap"><Btn icon={Plus} onClick={onRecord}>Record purchase</Btn></div>
            <Rows items={[
              ['Last paid', m.last_paid_rate ? <span className={m.rate && m.last_paid_rate > m.rate ? 'pw-up' : ''}>{rate(m.last_paid_rate)} / {m.unit}</span> : '—'],
              ['Stock, Plant A', stock(m.stock_a)], ['Stock, Plant B', stock(m.stock_b)],
            ]} />
            <h3 className="pw-sec">Purchase history{rows.length > 0 && <small>{money(sum(rows, 'total'))}</small>}</h3>
            {rows.length ? <div className="pw-list">{rows.map((p) => <PurchaseRow key={p.key} p={p} byDate onClick={onPurchase} />)}</div> : <p className="pw-empty">Not bought yet.</p>}
          </>
        );
      }}</Async>
    </Modal>
  );
}
