import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api.js';
import { Async, Modal, useAsync, useToast } from '../../components/ui.jsx';
import { nameCase } from '../../format.js';
import { addToCart, cartOf, openDealer, setLang, useDealerStore } from '../../services/dealer.js';
import { HINDI, ICONS, SHADE_COLORS, TEXT } from './text.js';
import './dealer.css';

// The Dealer section follows the Dealer App prototype ("Drona Dealer – Web App"). Styles are the `dl-` classes.

// ---------- money and dates ----------
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const inr0 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
export const rupees = (v) => inr.format(v);
export const round = (v) => inr0.format(v);
export const sqlDate = (v) => new Date(`${v.replace(' ', 'T')}Z`); // SQLite stores UTC
export const dayMonth = (d, lang, options = { day: 'numeric', month: 'short' }) => d.toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { timeZone: 'Asia/Kolkata', ...options });

// ---------- data ----------
async function load(wanted) {
  const { rows } = await api.get('/dealers?status=Active&pageSize=200&sort=account_name&dir=asc');
  if (!rows.length) return { dealers: [], dealer: null };
  const id = rows.some((d) => d.id === wanted) ? wanted : Math.min(...rows.map((d) => d.id));
  const [dealer, tiers, list, meta, orders, all] = await Promise.all([
    api.get(`/dealers/${id}`), api.get('/rewards/tiers'), api.get('/catalogue/price-list'), api.get('/orders/meta'), api.get(`/orders?dealerId=${id}&pageSize=200`), api.get('/catalogue/ranges'),
  ]);
  const ranges = (await Promise.all(all.filter((x) => x.active).map((x) => api.get(`/catalogue/ranges/${x.id}`))))
    .map((x) => ({ ...x, items: x.items.filter((i) => i.active && i.packs.length).map((i) => ({ ...i, range: x })) })).filter((x) => x.items.length);
  const byCode = Object.fromEntries(ranges.flatMap((x) => x.items).map((i) => [i.code, i]));
  return { dealers: rows, dealer, tiers: tiers.tiers, list, gstRate: meta.gstRate, orders: orders.rows, ranges, byCode };
}
let last = null; // shown while a page loads fresh data

// The frame of every Dealer page. `children` gets the data plus `t` (texts), `lang` and `cart`.
export function DealerPage({ title, back, children }) {
  const store = useDealerStore();
  const state = useAsync(async () => {
    last = await load(store.dealerId);
    if (last.dealer && last.dealer.id !== store.dealerId) openDealer(last.dealer.id);
    return last;
  }, [store.dealerId]);
  const { lang } = store;
  const t = TEXT[lang];
  const data = state.data || (last?.dealer?.id === store.dealerId ? last : null);
  const stale = data?.dealer && store.dealerId !== data.dealer.id; // another dealer was just chosen
  const tier = data?.dealer?.reward.tier;
  return (
    <div className="dl" lang={lang}>
      <header className="dl-top">
        {back && <Link className="dl-back" to={back} aria-label={t.back}>‹</Link>}
        <h1>{typeof title === 'function' ? (data?.dealer ? title({ ...data, t, lang }) : '') : title || t.home}</h1>
        {data?.dealers.length > 0 && (
          <select aria-label={t.viewing} value={store.dealerId ?? ''} onChange={(e) => openDealer(Number(e.target.value))}>
            {data.dealers.map((d) => <option key={d.id} value={d.id}>{nameCase(d.account_name)}</option>)}
          </select>
        )}
        <button type="button" className="dl-lang" onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}>{lang === 'en' ? 'हिंदी' : 'English'}</button>
        {tier && !stale && <Link className="dl-tier" to="/dealer/profile/level" aria-label={`${t.myLevel}: ${t[tier.id] || tier.name}`}><Medal tier={tier} />{tierName(tier, t)}</Link>}
      </header>
      <div className="dl-page">
        <Async state={data && !stale && !state.error ? { data } : { ...state, data: null, loading: !state.error }}>{(d) => (d.dealer
          ? children({ ...d, t, lang, cart: cartOf(store, d.dealer.id).filter((l) => priceOf(d, l) != null), reload: state.reload })
          : <p className="dl-empty">{t.noDealer}</p>)}</Async>
      </div>
    </div>
  );
}

export const priceOf = (d, l) => d.byCode[l.code]?.packs.find((p) => p.size === l.size)?.price;
export const cartTotal = (d) => d.cart.reduce((a, l) => a + priceOf(d, l) * l.qty, 0);
export const say = (text, lang) => (lang === 'hi' && HINDI[text]) || text;
const NAMES = { bronze: 'Bronze', gold: 'Gold', platinum: 'Platinum' };
// The Super Admin can rename a level; a renamed one is shown as typed.
export const tierName = (tier, t) => (NAMES[tier.id] === tier.name ? t[tier.id] : tier.name);

// Puts an earlier order's items in the cart again, at today's prices.
export function useReorder(d) {
  const nav = useNavigate();
  const toast = useToast();
  return async (id) => {
    const order = await api.get(`/orders/${id}`).catch((e) => { toast(e.message, 'error'); });
    if (!order) return;
    const lines = order.lines.map((l) => ({ code: l.item_code, shade: l.shade, size: l.pack_size, qty: l.qty }));
    const still = lines.filter((l) => priceOf(d, l) != null);
    addToCart(still, d.dealer.id);
    if (still.length < lines.length) toast(d.t.gone, 'error'); else toast(d.t.added);
    if (still.length) nav('/dealer/cart');
  };
}

// ---------- small pieces ----------
export const Icon = ({ d, w = 2.2 }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: d }} />;
export const Medal = ({ tier }) => <span className={`dl-medal ${tier.id}`}><Icon d={ICONS.star} /></span>;
export const Chevron = () => <span className="dl-chev"><Icon d={ICONS.chev} /></span>;

export const shadeColor = (name) => SHADE_COLORS.find(([re]) => re.test(name.toLowerCase()))?.[1] || null;
export const paint = (c) => (c === 'cl' ? 'repeating-conic-gradient(#d9dce1 0 25%, #fff 0 50%) 0 0 / 10px 10px' : c);
export const partsOf = (name) => name.split(/\s*\/\s*|,\s*/).map((s) => s.trim()).filter(Boolean);
export function Blob({ name }) {
  const s = [...new Set(partsOf(name).map(shadeColor).filter(Boolean))].slice(0, 4);
  const cells = s.length === 0 ? Array(4).fill('#cfd3d9') : s.length === 1 ? Array(4).fill(s[0]) : s.length === 2 ? [s[0], s[1], s[1], s[0]] : s.length === 3 ? [...s, s[0]] : s;
  return <span className="dl-blob" aria-hidden="true">{cells.map((c, i) => <i key={i} style={{ background: paint(c) }} />)}</span>;
}
export function ShortName({ name, t }) {
  const p = partsOf(name);
  return p.length > 2 ? <>{p.slice(0, 2).join(' / ')} <em>{t.more(p.length - 2)}</em></> : name;
}

export function Qty({ value, onChange, label }) {
  const [typed, setTyped] = useState(null); // while the box is being edited
  const clean = (v) => Math.min(9999, Math.max(1, Math.round(Number(v)) || 1));
  return (
    <div className="dl-qty">
      <button type="button" aria-label="−1" onClick={() => onChange(clean(value - 1))}>−</button>
      <input inputMode="numeric" aria-label={label} value={typed ?? value} onChange={(e) => { setTyped(e.target.value); if (Number(e.target.value) >= 1) onChange(clean(e.target.value)); }} onBlur={() => setTyped(null)} />
      <button type="button" aria-label="+1" onClick={() => onChange(clean(value + 1))}>+</button>
    </div>
  );
}

// How far `add` more buying takes the dealer. Levels count delivered orders only (same rule as Rewards).
export function LevelBar({ d, add }) {
  const { t, tiers } = d;
  const base = d.dealer.reward.purchases; const v = base + add;
  const at = (x) => [...tiers].reverse().find((r) => x >= r.min_purchase);
  const now = at(v); const next = tiers.find((r) => r.min_purchase > v);
  if (now && now.id !== at(base)?.id) return <div className="dl-tierup"><Medal tier={now} /><span>{t.willReach(tierName(now, t))}<small>{t.counted}</small></span></div>;
  if (!next) return null;
  const from = now?.min_purchase || 0; const span = next.min_purchase - from;
  const done = Math.max(0, ((base - from) / span) * 100);
  return <div className="dl-lvp"><div><b style={{ width: `${done}%` }} /><i style={{ width: `${Math.min(100 - done, (add / span) * 100)}%` }} /></div><small>{t.moreTo(round(next.min_purchase - v))} <b>{tierName(next, t)}</b></small></div>;
}

// ---------- product: choose shade, tin size and number of tins ----------
const litres = (size) => { const m = size.match(/([\d.]+)\s*(L|Kg|ml|g)/i); return !m ? 1 : /ml|^g$/i.test(m[2]) ? m[1] / 1000 : Number(m[1]); };
function Tin({ size }) {
  const h = Math.round(22 + Math.min(1, Math.log10(litres(size) * 20 + 1) / Math.log10(501)) * 30); const w = Math.round(h * 0.78);
  return (
    <svg width={w + 4} height={h + 4} viewBox={`0 0 ${w + 4} ${h + 4}`} aria-hidden="true">
      <rect x="2" y="6" width={w} height={h - 4} rx="4" fill="currentColor" opacity=".9" /><rect x="2" y="2" width={w} height="6" rx="2" fill="currentColor" />
      <rect x="2" y={Math.round(h * 0.4)} width={w} height={Math.round(h * 0.28)} fill="#fff" opacity=".55" />
    </svg>
  );
}

export function ProductSheet({ d, item, onClose }) {
  const { t } = d;
  const toast = useToast();
  const [shade, setShade] = useState(item.shades.length === 1 ? item.shades[0] : null);
  const [size, setSize] = useState(item.packs[0].size);
  const [qty, setQty] = useState(1);
  const [all, setAll] = useState(false);
  const total = priceOf(d, { code: item.code, size }) * qty;
  const needsShade = item.shades.length > 0 && !shade;
  const shown = all ? item.shades : item.shades.slice(0, 6);
  const inCart = (s) => d.cart.filter((l) => l.code === item.code && l.size === s).reduce((a, l) => a + l.qty, 0);
  const steps = item.shades.length > 1 ? [t.shadeStep, t.step1, t.step2] : [null, t.step1, t.step2];
  const Step = ({ i }) => <h3 className="dl-step"><i>{steps[0] ? i + 1 : i}</i>{steps[i]}</h3>;
  const add = () => { addToCart([{ code: item.code, shade: shade || '', size, qty }], d.dealer.id); toast(t.added); onClose(); };
  return (
    <Modal className="dl dl-sheet" title={item.range.brand} subtitle={item.range.title} onClose={onClose}
      footer={<><div className="dl-total"><span>{t.total}</span><b>{rupees(total)}</b></div><button type="button" className="dl-btn" disabled={needsShade} onClick={add}><Icon d={ICONS.cart} />{needsShade ? t.pickShade : t.add}</button></>}>
      {steps[0] && <Step i={0} />}
      <div className="dl-shades">{shown.map((s) => (
        <button type="button" key={s} className={s === shade ? 'on' : ''} aria-pressed={s === shade} onClick={() => setShade(s)}>{shadeColor(s) && <i style={{ background: paint(shadeColor(s)) }} />}{s}</button>
      ))}</div>
      {item.shades.length > shown.length && <button type="button" className="dl-more" onClick={() => setAll(true)}>{t.more(item.shades.length - shown.length)}</button>}
      <Step i={1} />
      <div className="dl-sizes">{item.packs.map((p) => (
        <button type="button" key={p.size} className={p.size === size ? 'on' : ''} aria-pressed={p.size === size} onClick={() => setSize(p.size)}>
          {inCart(p.size) > 0 && <em>{inCart(p.size)}</em>}<Tin size={p.size} /><b>{p.size.replace(/\s*\(.*\)/, '')}</b><span>{rupees(p.price)}</span>
        </button>
      ))}</div>
      <Step i={2} />
      <Qty value={qty} onChange={setQty} label={t.step2} />
      <div className="dl-quick">{[5, 10, 20, 50].map((n) => <button type="button" key={n} onClick={() => setQty(n)}>{n}</button>)}</div>
      <LevelBar d={d} add={cartTotal(d) + total} />
    </Modal>
  );
}
