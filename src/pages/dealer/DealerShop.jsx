import { Fragment, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Blob, Chevron, DealerPage, Icon, ProductSheet, ShortName, paint, partsOf, rupees, shadeColor } from './shared.jsx';
import { BRAND_COLORS, CATEGORIES, ICONS } from './text.js';

export function SearchBar({ t, value, onChange, autoFocus }) {
  return <label className="dl-search"><Icon d={ICONS.search} /><input type="search" value={value} placeholder={t.search} aria-label={t.search} autoComplete="off" autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} /></label>;
}

export function CategoryTiles({ d }) {
  return (
    <div className="dl-cats">{CATEGORIES.filter((c) => d.ranges.some((r) => r.category === c.id)).map((c) => (
      <Link key={c.id} to={`/dealer/shop/${c.id}`}><span style={{ background: c.color }}><Icon d={c.icon} w={2} /></span><b>{c[d.lang]}</b></Link>
    ))}</div>
  );
}

// Shop: choose a paint type, or search every item.
export default function DealerShop() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  return (
    <DealerPage title={({ t }) => (q ? t.search2 : t.shopTitle)} back={q ? '/dealer/shop' : undefined}>{(d) => (
      <>
        <SearchBar t={d.t} value={q} autoFocus={!!q} onChange={(v) => setParams(v ? { q: v } : {}, { replace: true })} />
        {q.trim() ? <Results d={d} q={q} /> : <><h2 className="dl-sec">{d.t.chooseType}</h2><CategoryTiles d={d} /></>}
      </>
    )}</DealerPage>
  );
}

function Results({ d, q }) {
  const words = q.trim().toLowerCase().split(/\s+/);
  const found = Object.values(d.byCode).filter((i) => {
    const text = [i.name, i.range.brand, i.range.title, i.code, i.sub].join(' ').toLowerCase();
    return words.every((w) => text.includes(w));
  });
  if (!found.length) return <p className="dl-empty">{d.t.none}</p>;
  return <><h3 className="dl-sub">{d.t.results(found.length)}</h3><Products d={d} items={found} showBrand /></>;
}

export function DealerCategory() {
  const { category } = useParams();
  const c = CATEGORIES.find((x) => x.id === category);
  return (
    <DealerPage title={({ t, lang }) => c?.[lang] || t.shopTitle} back="/dealer/shop">{(d) => {
      const ranges = d.ranges.filter((r) => r.category === category);
      if (!ranges.length) return <p className="dl-empty">{d.t.none}</p>;
      return ranges.map((r) => (
        <Link className="dl-row" key={r.id} to={`/dealer/shop/${category}/${r.id}`}>
          <span className="dl-can"><span style={{ background: BRAND_COLORS[r.brand] || '#333' }}>{r.brand.split(' ')[0]}</span></span>
          <span className="t"><b>{r.brand}</b><small>{r.title}</small><small>{d.t.items(r.items.length)} · {rupees(Math.min(...r.items.flatMap((i) => i.packs.map((p) => p.price))))} {d.t.from}</small></span>
          <Chevron />
        </Link>
      ));
    }}</DealerPage>
  );
}

export function DealerRange() {
  const { category, id } = useParams();
  const [color, setColor] = useState(null);
  const find = (d) => d.ranges.find((r) => String(r.id) === id);
  return (
    <DealerPage title={(d) => find(d)?.brand || d.t.shopTitle} back={`/dealer/shop/${category}`}>{(d) => {
      const range = find(d);
      if (!range) return <p className="dl-empty">{d.t.none}</p>;
      const colors = new Map(); // colour → first shade name with it
      for (const i of range.items) for (const p of partsOf(i.name)) { const c = shadeColor(p); if (c && !colors.has(c)) colors.set(c, p); }
      const items = color ? range.items.filter((i) => partsOf(i.name).some((p) => shadeColor(p) === color)) : range.items;
      return (
        <>
          <div className="dl-head"><h2>{range.title}</h2><div>{range.uses.map((u) => <span key={u}>{u}</span>)}</div></div>
          {colors.size > 2 && (
            <div className="dl-chips">
              <button type="button" className={color ? '' : 'on'} aria-pressed={!color} onClick={() => setColor(null)}>{d.t.allColours}</button>
              {[...colors].map(([c, name]) => <button type="button" key={c} className={`dot${c === color ? ' on' : ''}`} title={name} aria-label={name} aria-pressed={c === color} onClick={() => setColor(c === color ? null : c)}><i style={{ background: paint(c) }} /></button>)}
            </div>
          )}
          <Products d={d} items={items} />
        </>
      );
    }}</DealerPage>
  );
}

function Products({ d, items, showBrand }) {
  const [open, setOpen] = useState(null);
  return (
    <>
      {items.map((i, n) => {
        const count = d.cart.filter((l) => l.code === i.code).reduce((a, l) => a + l.qty, 0);
        return (
          <Fragment key={i.code}>
            {!showBrand && i.sub && i.sub !== items[n - 1]?.sub && <h3 className="dl-sub">{i.sub}</h3>}
            <button type="button" className="dl-row" onClick={() => setOpen(i)}>
              <Blob name={i.name} />
              <span className="t"><b><ShortName name={i.name} t={d.t} /></b>{showBrand && <small>{i.range.brand}</small>}</span>
              <span className={`dl-plus${count ? ' in' : ''}`}>{count ? `×${count}` : <Icon d={ICONS.plus} w={3} />}</span>
            </button>
          </Fragment>
        );
      })}
      {open && <ProductSheet d={d} item={open} onClose={() => setOpen(null)} />}
    </>
  );
}
