import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { dateTime } from '../format.js';
import { EyeIcon, EyeOffIcon, SortIcon } from './icons.jsx';

// ---------- data hooks ----------
export function useAsync(fn, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const seq = useRef(0);
  const load = useCallback(async () => {
    const id = ++seq.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await fn();
      if (id === seq.current) setState({ data, error: null, loading: false });
    } catch (error) {
      if (id === seq.current) setState({ data: null, error, loading: false });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load, setData: (data) => setState((s) => ({ ...s, data })) };
}

const ToastContext = createContext(() => {});
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const push = useCallback((message, tone = 'ok', action) => {
    const id = Math.random();
    setToasts((t) => [...t, { id, message, tone, action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'error' || action ? 6000 : 3500);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast toast-${t.tone}`}>{t.message}{t.action && <button type="button" onClick={() => { setToasts((all) => all.filter((x) => x.id !== t.id)); t.action.onClick(); }}>{t.action.label}</button>}</div>)}
      </div>
    </ToastContext.Provider>
  );
}
export const useToast = () => useContext(ToastContext);

// Runs an API action, shows a toast, and returns the result (or undefined on error).
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn, success) => {
    setBusy(true);
    try {
      const out = await fn();
      if (success) toast(success);
      return out ?? true;
    } catch (e) {
      toast(e.message, 'error');
      return undefined;
    } finally {
      setBusy(false);
    }
  }, [toast]);
  return [run, busy];
}

// ---------- layout pieces ----------
export function PageHeader({ title, subtitle, actions, crumbs }) {
  return (
    <div className="page-header">
      <div className="page-title">
        {crumbs && (
          <nav className="crumbs">
            {crumbs.map((c, i) => <span key={i}>{c.to ? <Link to={c.to}>{c.label}</Link> : c.label}{i < crumbs.length - 1 && ' › '}</span>)}
          </nav>
        )}
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {actions && <div className="row gap">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className = '', pad = true }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="card-head">
          {title && <h2>{title}</h2>}
          {actions && <div className="row gap">{actions}</div>}
        </header>
      )}
      <div className={pad ? 'card-body' : ''}>{children}</div>
    </section>
  );
}

export function Button({ variant = 'secondary', size, loading, children, ...rest }) {
  return (
    <button type="button" className={`btn btn-${variant}${size === 'sm' ? ' btn-sm' : ''}`} disabled={loading || rest.disabled} {...rest}>
      {loading ? 'Working…' : children}
    </button>
  );
}

const TONES = {
  // orders
  Placed: 'blue', 'On Hold': 'amber', 'Changes Requested': 'amber', Rejected: 'red', Approved: 'green', Reserved: 'teal',
  Packed: 'teal', Dispatched: 'indigo', 'In Transit': 'indigo', Delivered: 'green', Closed: 'grey',
  // dealers
  Created: 'blue', Reviewed: 'amber', Active: 'green', 'Access Disabled': 'red',
  // production
  Planned: 'blue', 'Waiting for Materials': 'amber', 'Ready for Production': 'teal', 'In Production': 'indigo',
  'Quality Testing': 'purple', Rework: 'amber', Packing: 'teal', Completed: 'green', Transferred: 'grey',
  New: 'blue', 'Under Review': 'amber', 'Batch Created': 'teal', Fulfilled: 'green',
  Requested: 'blue',
  // purchase
  'Sent to Purchase': 'blue', 'Approved by Purchase': 'teal', 'PO Raised': 'indigo', Received: 'green',
  'Sent to Supplier': 'indigo', Cancelled: 'grey', 'To approve': 'amber', Ordered: 'blue', 'Part received': 'amber', 'Closed short': 'grey',
};
export function Badge({ children, tone }) {
  return <span className={`badge badge-${tone || TONES[children] || 'grey'}`}>{children}</span>;
}

export function ToConfirm({ children = 'To confirm with client' }) {
  return <span className="badge badge-amber badge-outline" title="The documents leave this open">{children}</span>;
}

export function Note({ children, tone = 'info' }) {
  return <div className={`note note-${tone}`}>{children}</div>;
}

// `tint` colours the tile; `tone` (amber/red/green) flags a value that needs attention and wins over it.
export function Stat({ label, value, hint, to, tone, tint, icon: Icon }) {
  const body = (
    <>
      {Icon && <span className="stat-icon"><Icon size={18} aria-hidden="true" /></span>}
      <span className="stat-text">
      <span className="stat-label">{label}</span>
      <strong className={`stat-value${tone ? ` tone-${tone}` : ''}`}>{value}</strong>
      {hint && <span className="stat-hint">{hint}</span>}
      </span>
    </>
  );
  const cls = `stat stat-${tone || tint || 'plain'}`;
  return to ? <Link className={`${cls} stat-link`} to={to}>{body}</Link> : <div className={cls}>{body}</div>;
}

const PAGE_SIZES = [10, 25, 50];

// Up to 7 page numbers in full; beyond that first, last, the current page and its neighbours, with gaps.
function pageWindow(page, pages) {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const near = page <= 3 ? [2, 3, 4] : page >= pages - 2 ? [pages - 3, pages - 2, pages - 1] : [page - 1, page, page + 1];
  const shown = [1, ...near, pages];
  return shown.flatMap((n, i) => (i > 0 && n - shown[i - 1] > 1 ? ['gap', n] : [n]));
}

// Sorts on a column's `sort` (field name or function) or its `key`. Blank values always go last.
function sortRows(rows, column, dir) {
  const by = column.sort ?? column.key;
  const read = typeof by === 'function' ? by : (r) => r[by];
  const blank = (v) => v === null || v === undefined || v === '';
  const sign = dir === 'desc' ? -1 : 1;
  return [...rows].sort((ra, rb) => {
    const a = read(ra); const b = read(rb);
    if (blank(a) || blank(b)) return blank(a) - blank(b);
    const cmp = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true });
    return cmp * sign;
  });
}

const sortName = (c) => (typeof c.sort === 'string' ? c.sort : c.key || c.label);

// Plain table by default. `sortable` adds sorting to columns that have a `key` or `sort`.
// `list` also adds row numbers and the pager. When the API pages the rows, pass
// server={{ page, pageSize, total, sort, dir, onChange(patch) }} and it sorts and pages instead.
export function Table({ columns, rows, onRowClick, empty = 'Nothing here yet', rowKey = (r, i) => r.id ?? i, footer, list, sortable = list, numbered = list, server }) {
  const [local, setLocal] = useState({ page: 1, pageSize: PAGE_SIZES[0], sort: '', dir: '' });
  const count = rows?.length ?? 0;
  useEffect(() => setLocal((l) => ({ ...l, page: 1 })), [count]); // a filter changed the rows
  if (!count && !(server?.total > 0)) return <Empty>{empty}</Empty>;

  const view = server || { ...local, total: count };
  const change = server ? server.onChange : (patch) => setLocal((l) => ({ ...l, ...patch }));
  const pages = Math.max(1, Math.ceil(view.total / view.pageSize));
  const page = Math.min(view.page, pages);
  const start = list ? (page - 1) * view.pageSize : 0;
  let shown = rows;
  if (!server) {
    const column = view.sort && columns.find((c) => sortName(c) === view.sort);
    if (column) shown = sortRows(rows, column, view.dir);
    if (list) shown = shown.slice(start, start + view.pageSize);
  }
  // Ascending, then descending, then back to the default order.
  const onSort = (name) => change({ page: 1, ...(view.sort !== name ? { sort: name, dir: 'asc' } : view.dir === 'asc' ? { sort: name, dir: 'desc' } : { sort: '', dir: '' }) });

  return (
    <>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              {numbered && <th className="row-no">#</th>}
              {columns.map((c) => {
                const canSort = sortable && c.label && (c.sort || c.key);
                const active = canSort && view.sort === sortName(c);
                return (
                  <th key={c.key || c.label} className={c.align === 'right' ? 'right' : ''} style={c.width ? { width: c.width } : undefined}
                    aria-sort={active ? (view.dir === 'desc' ? 'descending' : 'ascending') : undefined}>
                    {canSort ? (
                      <button type="button" className={`sort-btn${active ? ' active' : ''}`} onClick={() => onSort(sortName(c))}>
                        {c.label}<SortIcon size={12} dir={active ? view.dir : ''} />
                      </button>
                    ) : c.label}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={rowKey(r, start + i)} onClick={onRowClick ? () => onRowClick(r) : undefined} className={onRowClick ? 'clickable' : ''}>
                {numbered && <td className="row-no">{start + i + 1}</td>}
                {columns.map((c, n) => {
                  const value = c.render ? c.render(r, start + i) : (r[c.key] ?? '—');
                  const short = typeof value === 'string' && value.length <= 24; // dates, IDs, amounts stay on one line
                  return <td key={c.key || c.label} className={`${c.align === 'right' ? 'right num' : ''}${n === 0 ? ' cell-main' : ''}${short ? ' nowrap' : ''}`}>{value}</td>;
                })}
              </tr>
            ))}
          </tbody>
          {footer && <tfoot>{footer}</tfoot>}
        </table>
      </div>
      {list && <Pager page={page} pages={pages} pageSize={view.pageSize} total={view.total} onChange={change} />}
    </>
  );
}

function Pager({ page, pages, pageSize, total, onChange }) {
  const start = (page - 1) * pageSize;
  return (
    <div className="pager">
      <span>Showing <strong>{total ? start + 1 : 0}–{Math.min(start + pageSize, total)}</strong> of <strong>{total}</strong></span>
      <div className="pager-controls">
        <label>Rows <select value={pageSize} onChange={(e) => onChange({ page: 1, pageSize: Number(e.target.value) })} aria-label="Rows per page">{PAGE_SIZES.map((n) => <option key={n}>{n}</option>)}</select></label>
        <nav aria-label="Pagination">
          <button type="button" disabled={page <= 1} onClick={() => onChange({ page: page - 1 })} aria-label="Previous page">‹</button>
          {pageWindow(page, pages).map((n, i) => (n === 'gap'
            ? <span key={`gap-${i}`} aria-hidden="true">…</span>
            : <button type="button" key={n} className={n === page ? 'active' : ''} aria-current={n === page ? 'page' : undefined} aria-label={`Page ${n}`} onClick={() => onChange({ page: n })}>{n}</button>))}
          <button type="button" disabled={page >= pages} onClick={() => onChange({ page: page + 1 })} aria-label="Next page">›</button>
        </nav>
      </div>
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.value} role="tab" aria-selected={value === t.value} className={`tab${value === t.value ? ' active' : ''}`} onClick={() => onChange(t.value)}>
          {t.label}{t.count != null && <span className="tab-count">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Modal({ title, subtitle, onBack, onClose, children, footer, wide, className = '' }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal${wide ? ' modal-wide' : ''}${className ? ` ${className}` : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-head">
          {onBack && <button type="button" className="icon-btn modal-back" onClick={onBack} aria-label="Back">‹</button>}
          <h2>{title}{subtitle && <small>{subtitle}</small>}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">×</button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>
  );
}

export function Field({ label, hint, children, span }) {
  return (
    <label className={`field${span ? ` span-${span}` : ''}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

// Password box with an eye button to show or hide what was typed.
export function PasswordInput(props) {
  const [show, setShow] = useState(false);
  return (
    <span className="password-input">
      <input {...props} className="input" type={show ? 'text' : 'password'} />
      <button type="button" className="icon-btn" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} title={show ? 'Hide password' : 'Show password'}>
        {show ? <EyeIcon /> : <EyeOffIcon />}
      </button>
    </span>
  );
}

export function Empty({ children }) { return <div className="empty">{children}</div>; }
export function Loading() { return <div className="loading">Loading…</div>; }
export function ErrorBox({ error, onRetry }) {
  return <div className="note note-error">{error?.message || 'Could not load'} {onRetry && <Button size="sm" onClick={onRetry}>Retry</Button>}</div>;
}

// Shows loading/error states, then renders children(data).
export function Async({ state, children }) {
  if (state.error) return <ErrorBox error={state.error} onRetry={state.reload} />;
  if (state.loading && !state.data) return <Loading />;
  return children(state.data);
}

export function KeyValues({ items }) {
  return (
    <dl className="kv">
      {items.filter(Boolean).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v ?? '—'}</dd></div>)}
    </dl>
  );
}

export function Timeline({ items }) {
  if (!items?.length) return <Empty>No activity yet</Empty>;
  return (
    <ol className="timeline">
      {items.map((e, i) => (
        <li key={e.id ?? i}>
          <div className="tl-dot" />
          <div>
            <div className="row gap-sm wrap">{e.status && <Badge>{e.status}</Badge>}{e.app && <span className="chip">{e.app}</span>}<span className="muted small">{dateTime(e.created_at || e.at)}</span></div>
            {e.note && <p className="tl-note">{e.note}</p>}
            {(e.user_name || e.by) && <p className="muted small">by {e.user_name || e.by}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

// Simple horizontal bars for small summaries.
export function Bars({ rows, value, label, format = (v) => v }) {
  const max = Math.max(...rows.map(value), 1);
  return (
    <div className="bars">
      {rows.map((r, i) => (
        <div className="bar-row" key={i}>
          <span className="bar-label">{label(r)}</span>
          <span className="bar-track"><span className="bar-fill" style={{ width: `${(Math.max(value(r), 0) / max) * 100}%` }} /></span>
          <span className="bar-value num">{format(value(r))}</span>
        </div>
      ))}
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder }) {
  const [v, setV] = useState(value || '');
  useEffect(() => { const t = setTimeout(() => v !== value && onChange(v), 300); return () => clearTimeout(t); }, [v]); // eslint-disable-line
  return <input className="input search" type="search" placeholder={placeholder} value={v} onChange={(e) => setV(e.target.value)} />;
}
