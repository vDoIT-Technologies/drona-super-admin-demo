import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronLeft, ChevronRight, Copy, Download, Inbox, Plus } from 'lucide-react';
import { api, downloadCsv, qs } from '../api.js';
import { Btn, GroupChips, MaterialView, PurchaseForm, PurchaseRow, PurchaseView, SearchBox, Stats, Tag, dayLabel, groupColor, monthName, shiftMonth, sum, today, useCopyTable, useDeletePurchase } from '../components/purchase.jsx';
import { Async, Button, PageHeader, useAction, useAsync } from '../components/ui.jsx';
import { crore, money, nameCase, number } from '../format.js';

const PAGE = 100;
const byKey = (rows, key) => Object.values(rows.reduce((out, r) => { (out[r[key] ?? ''] ||= { key: r[key] ?? '', rows: [] }).rows.push(r); return out; }, {}))
  .map((g) => ({ ...g, total: sum(g.rows, 'total') })).sort((a, b) => b.total - a.total);
const supplierCount = (rows) => new Set(rows.map((p) => p.supplier_id).filter(Boolean)).size;
const entries = (n) => `${n} ${n === 1 ? 'order' : 'orders'}`;

// Two pages of the Purchase App: Purchases, and its Reports (`view` report), which is a tab of the Reports page.
export default function Purchases({ view: tab = 'list' }) {
  const thisMonth = today().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [text, setText] = useState(''); // what is typed; `q` follows after a short pause
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('');
  const [day, setDay] = useState('');
  const [modal, setModal] = useState(null);
  const meta = useAsync(() => api.get('/purchase/meta'), []);
  const inMonth = useAsync(() => api.get(`/purchase/purchases${qs({ month })}`), [month]);
  const found = useAsync(() => (q ? api.get(`/purchase/purchases${qs({ q })}`) : Promise.resolve(null)), [q]);
  const months = useAsync(() => api.get('/purchase/purchases/months'), []);
  const [run] = useAction();
  const copyTable = useCopyTable();
  useEffect(() => { const t = setTimeout(() => setQ(text.trim()), text ? 300 : 0); return () => clearTimeout(t); }, [text]);

  const groups = meta.data?.groups || [];
  const groupName = (id) => groups.find((g) => g.id === id)?.name || id;
  const clearSearch = () => { setText(''); setQ(''); };
  const go = (m) => { if (m <= thisMonth) { setMonth(m); setDay(''); } };
  const reload = () => { inMonth.reload(); found.reload(); months.reload(); };
  const saved = (d) => { setModal(null); setGroup(''); clearSearch(); go(d.slice(0, 7)); reload(); };
  const deletePurchase = useDeletePurchase(reload);
  const remove = async (p) => { if (await deletePurchase(p)) setModal(null); };
  const record = () => setModal({ kind: 'form', start: {} });
  const view = (p) => setModal({ kind: 'view', p });
  const copy = () => {
    const lines = [['Date', 'Order no.', 'Material', 'Category', 'Qty', 'Unit', 'Rate', 'Amount', 'GST %', 'Total', 'Supplier', 'Bill no.', 'Note'],
      ...inMonth.data.map((p) => [p.date, p.id, p.material, groupName(p.category), p.qty, p.unit, p.rate, p.amount.toFixed(2), p.gst_pct, p.total.toFixed(2), p.supplier, p.bill_no, p.note])];
    copyTable(lines);
  };
  const exportCsv = (path, file) => run(() => downloadCsv(path, file));
  const openMaterial = (id) => run(async () => { const list = await api.get('/purchase/materials'); setModal({ kind: 'material', m: list.rows.find((m) => m.id === id) }); });

  // Keyboard, as in the Purchase App: N = record, / = search, arrows = month.
  useEffect(() => {
    const onKey = (e) => {
      if (modal || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input, select, textarea')) return;
      if (e.key === 'n' && tab === 'list') { e.preventDefault(); record(); }
      if (e.key === '/' && tab === 'list') { e.preventDefault(); document.querySelector('.pw-search input')?.focus(); }
      if (e.key === 'ArrowLeft') go(shiftMonth(month, -1));
      if (e.key === 'ArrowRight') go(shiftMonth(month, 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const step = { month, thisMonth, onMonth: go };
  return (
    <div className="pw">
      {tab === 'list' && <PageHeader title="Purchases" subtitle="Raw materials bought, recorded against the company rate list."
        actions={<Button disabled={!months.data?.length} onClick={() => exportCsv('/purchase/purchases', 'purchases-all.csv')}>Download all purchases</Button>} />}
      <div className="pw-panel">
        <Async state={inMonth}>{(rows) => (tab === 'list' ? (
          <>
            <Summary rows={rows} {...step} day={day} onDay={(d) => { setDay(d === day ? '' : d); clearSearch(); }} />
            <Btn icon={Plus} onClick={record}>Record a purchase</Btn>
            <RequirementsCard />
            <SearchBox value={text} onChange={(v) => { setText(v); setDay(''); }} placeholder="Search material, supplier or bill no." />
            <Async state={q ? found : inMonth}>{(all) => {
              const base = all || [];
              const present = groups.filter((g) => g.id === group || base.some((p) => p.category === g.id));
              const shown = base.filter((p) => (!group || p.category === group) && (q || !day || p.date === day));
              return (
                <>
                  {(present.length > 1 || group) && <GroupChips items={present} value={group} onChange={setGroup} />}
                  {q && <div className="pw-day"><span>{shown.length} found in all months</span></div>}
                  {day && !q && <div className="pw-day"><span>Showing {dayLabel(day)}</span><button type="button" className="pw-link" onClick={() => setDay('')}>Clear ✕</button></div>}
                  {shown.length ? <DayList key={`${month}|${q}|${group}|${day}`} rows={shown} onPurchase={view} />
                    : <p className="pw-empty">{q || group || day ? 'No purchases match.' : `No purchases in ${monthName(month)}.`}</p>}
                </>
              );
            }}</Async>
          </>
        ) : (
          <Report rows={rows} {...step} months={months} groupName={groupName} onMaterial={openMaterial} onPurchase={view} onCopy={copy}
            onDownload={() => exportCsv(`/purchase/purchases${qs({ month })}`, `purchases-${month}.csv`)} />
        ))}</Async>
      </div>

      {modal?.kind === 'form' && <PurchaseForm start={modal.start} onClose={() => setModal(null)} onSaved={saved} />}
      {modal?.kind === 'view' && <PurchaseView p={modal.p} groupName={groupName} onClose={() => setModal(null)} onForm={(start) => setModal({ kind: 'form', start })} onDelete={remove} />}
      {modal?.kind === 'material' && <MaterialView m={modal.m} groupName={groupName} onClose={() => setModal(null)} onPurchase={view} onRecord={() => setModal({ kind: 'form', start: { material_id: modal.m.id } })} />}
    </div>
  );
}

function RequirementsCard() {
  const reqs = useAsync(() => api.get('/purchase/requirements'), []);
  const orders = useAsync(() => api.get('/purchase/orders'), []);
  if (!reqs.data || !orders.data) return null;
  const left = reqs.data.filter((q) => q.left > 0).length;
  const open = orders.data.filter((o) => o.pendingValue > 0).length;
  return (
    <Link className="pw-mat pw-req-card" to="/purchase-requirements">
      <span className="pw-tag" style={{ background: 'var(--p-brand)' }}><Inbox size={20} aria-hidden="true" /></span>
      <span className="t"><b>Incoming purchase requirements</b><small>{reqs.data.length} items · {left} still to buy · {open} open PO</small></span>
      <span className={`pw-pill ${left ? 'todo' : 'ok'}`}>{left || '✓'}</span><ChevronRight size={18} aria-hidden="true" />
    </Link>
  );
}

// Counts up to a new amount, unless the person prefers less motion.
function Amount({ value }) {
  const [shown, setShown] = useState(value);
  const from = useRef(0);
  useEffect(() => {
    const start = from.current;
    from.current = value;
    if (start === value || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(value); return undefined; }
    const t0 = performance.now();
    let frame;
    const tick = (now) => {
      const x = Math.min(1, Math.max(0, (now - t0) / 550));
      setShown(start + (value - start) * (1 - (1 - x) ** 3));
      if (x < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <b>{money(shown)}</b>;
}

function MonthStep({ month, thisMonth, onMonth, children }) {
  return (
    <div className="pw-month">
      <button type="button" aria-label="Previous month" onClick={() => onMonth(shiftMonth(month, -1))}><ChevronLeft size={20} /></button>
      <span>{children}</span>
      <button type="button" aria-label="Next month" disabled={month >= thisMonth} onClick={() => onMonth(shiftMonth(month, 1))}><ChevronRight size={20} /></button>
    </div>
  );
}

function Summary({ rows, month, day, onDay, ...step }) {
  const [y, m] = month.split('-').map(Number);
  const totals = Object.fromEntries(byKey(rows, 'date').map((d) => [d.key, d.total]));
  const max = Math.max(...Object.values(totals), 1);
  const days = Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  return (
    <section className="pw-sum">
      <MonthStep month={month} {...step}>Spent in {monthName(month)}</MonthStep>
      <Amount value={sum(rows, 'total')} />
      {rows.length > 0 && (
        <>
          <div className="spark">
            {days.map((d) => {
              const label = `${dayLabel(d)}${totals[d] ? ` · ${money(totals[d])}` : ''}`;
              return <button type="button" key={d} disabled={!totals[d]} className={`${totals[d] ? 'has' : ''}${d === day ? ' on' : ''}`} aria-pressed={d === day} title={label} aria-label={label} onClick={() => onDay(d)}><i style={{ height: `${totals[d] ? Math.max(12, (totals[d] / max) * 100) : 6}%` }} /></button>;
            })}
          </div>
          <p>Tap a bar to see that day</p>
        </>
      )}
      <div className="figures">
        <div><span>Orders</span><strong>{rows.length}</strong></div>
        <div><span>Bought (kg)</span><strong>{number(sum(rows.filter((p) => p.unit === 'kg'), 'qty'))}</strong></div>
        <Link to="/suppliers"><span>Suppliers ›</span><strong>{supplierCount(rows)}</strong></Link>
      </div>
    </section>
  );
}

// Purchases under a heading for each day, with that day's total.
function DayList({ rows, onPurchase }) {
  const [limit, setLimit] = useState(PAGE);
  const totals = Object.fromEntries(byKey(rows, 'date').map((d) => [d.key, d.total]));
  const days = byKey(rows.slice(0, limit), 'date').sort((a, b) => b.key.localeCompare(a.key));
  return (
    <>
      {days.map((d) => (
        <section key={d.key}>
          <div className="pw-day"><span>{dayLabel(d.key)}</span><span>{money(totals[d.key])}</span></div>
          <div className="pw-list">{d.rows.map((p) => <PurchaseRow key={p.key} p={p} onClick={onPurchase} />)}</div>
        </section>
      ))}
      {rows.length > limit && <div className="pw-gap"><Btn kind="ghost" onClick={() => setLimit(limit + PAGE)}>Show more ({rows.length - limit})</Btn></div>}
    </>
  );
}

function Report({ rows, month, thisMonth, onMonth, months, groupName, onMaterial, onPurchase, onCopy, onDownload }) {
  const [open, setOpen] = useState({});
  const toggle = (k) => setOpen((o) => ({ ...o, [k]: !o[k] }));
  const groups = byKey(rows, 'category');
  const materials = byKey(rows, 'material_id');
  const inside = (list) => <div className="pw-inside">{list.map((p) => <PurchaseRow key={p.key} p={p} onClick={onPurchase} />)}</div>;
  return (
    <>
      <div className="pw-report-month"><MonthStep month={month} thisMonth={thisMonth} onMonth={onMonth}>{monthName(month)}</MonthStep></div>
      <h3 className="pw-sec">Last 6 months<small>Tap to switch</small></h3>
      <Async state={months}>{(all) => <Trend all={all} month={month} thisMonth={thisMonth} onMonth={onMonth} />}</Async>
      <div className="pw-big"><Amount value={sum(rows, 'total')} /><small>Total spent incl. GST · {money(sum(rows, 'amount'))} before GST</small></div>
      <Stats items={[['Orders', rows.length], ['Materials', materials.length], ['Suppliers', supplierCount(rows)]]} />
      {!rows.length ? <p className="pw-empty">No purchases in {monthName(month)}.</p> : (
        <>
          <h3 className="pw-sec">By category</h3>
          <div className="pw-bars">{groups.map((g) => {
            const k = `c:${g.key}`;
            return (
              <div key={k}>
                <button type="button" aria-expanded={!!open[k]} onClick={() => toggle(k)}>
                  <span className="l"><b>{groupName(g.key)}</b><span>{money(g.total)} <ChevronDown size={16} aria-hidden="true" /></span></span>
                  <span className="track"><i style={{ width: `${(g.total / groups[0].total) * 100}%`, background: groupColor(g.key) }} /></span>
                </button>
                {open[k] && inside(g.rows)}
              </div>
            );
          })}</div>
          <h3 className="pw-sec">Top materials</h3>
          <div className="pw-list">{materials.slice(0, 20).map((g) => (
            <button type="button" className="pw-row" key={g.key} onClick={() => onMaterial(g.rows[0].material_id)}>
              <Tag name={g.rows[0].material} group={g.rows[0].category} />
              <span className="t"><b>{g.rows[0].material}</b><small>{byKey(g.rows, 'unit').map((u) => `${number(sum(u.rows, 'qty'))} ${u.key}`).join(' + ')}</small></span>
              <span className="a"><b>{money(g.total)}</b></span>
            </button>
          ))}</div>
          <h3 className="pw-sec">By supplier</h3>
          <div className="pw-list">{byKey(rows, 'supplier').map((g) => {
            const k = `s:${g.key}`;
            return (
              <div key={k}>
                <button type="button" className="pw-row" aria-expanded={!!open[k]} onClick={() => toggle(k)}>
                  <Tag name={g.key || 'No supplier'} />
                  <span className="t"><b>{nameCase(g.key) || 'No supplier'}</b><small>{entries(g.rows.length)}</small></span>
                  <span className="a"><b>{money(g.total)}</b></span><ChevronDown size={16} aria-hidden="true" />
                </button>
                {open[k] && inside(g.rows)}
              </div>
            );
          })}</div>
          <div className="pw-pair"><Btn kind="ghost" icon={Download} onClick={onDownload}>Download</Btn><Btn kind="ghost" icon={Copy} onClick={onCopy}>Copy</Btn></div>
        </>
      )}
    </>
  );
}

function Trend({ all, month, thisMonth, onMonth }) {
  // The last six months, or six months ending at an older chosen month.
  const end = month >= shiftMonth(thisMonth, -5) ? thisMonth : month;
  const shown = [-5, -4, -3, -2, -1, 0].map((n) => shiftMonth(end, n)).map((k) => ({ k, total: all.find((x) => x.month === k)?.total || 0 }));
  const max = Math.max(...shown.map((s) => s.total), 1);
  return (
    <div className="pw-trend">
      {shown.map(({ k, total }) => (
        <button type="button" key={k} className={k === month ? 'on' : ''} aria-pressed={k === month} aria-label={`${monthName(k)}, ${money(total)}`} title={`${monthName(k)} · ${money(total)}`} onClick={() => onMonth(k)}>
          <em>{total ? crore(total) : ''}</em>
          <span className="box"><i style={{ height: `${total ? Math.max(6, (total / max) * 100) : 3}%` }} /></span>
          <small>{monthName(k, 'short')}</small>
        </button>
      ))}
    </div>
  );
}
