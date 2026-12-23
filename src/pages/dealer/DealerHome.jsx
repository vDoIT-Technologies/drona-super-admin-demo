import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CategoryTiles, SearchBar } from './DealerShop.jsx';
import { Chevron, DealerPage, Icon, Medal, dayMonth, round, sqlDate, tierName, useReorder } from './shared.jsx';
import { ICONS, POPULAR } from './text.js';

export default function DealerHome() {
  return <DealerPage title={({ t }) => t.home}>{(d) => <Home key={d.dealer.id} d={d} />}</DealerPage>;
}

function Home({ d }) {
  const { t, lang, dealer } = d;
  const nav = useNavigate();
  const reorder = useReorder(d);
  const orders = d.orders.filter((o) => o.status !== 'Rejected');
  const { purchases, tier, next } = dealer.reward;
  const done = next ? Math.min(100, ((purchases - (tier?.min_purchase || 0)) / (next.min_purchase - (tier?.min_purchase || 0))) * 100) : 100;
  return (
    <>
      <p className="dl-hello">{t.hello} {dealer.contact_person?.split(' ')[0]}<b>{dealer.account_name}</b></p>
      <SearchBar t={t} value="" onChange={(q) => q.trim() && nav(`/dealer/shop?q=${encodeURIComponent(q)}`)} />
      <div className="dl-popular"><span>{t.popular}</span>{POPULAR.map(([en, hi]) => <Link key={en} to={`/dealer/shop?q=${en}`}>{lang === 'hi' ? hi : en}</Link>)}</div>
      {tier && (
        <Link className="dl-level" to="/dealer/profile/level">
          <Medal tier={tier} />
          <span className="t"><small>{t.myLevel}</small><strong>{tierName(tier, t)}</strong><span className="dl-bar"><b style={{ width: `${done}%` }} /></span>
            <small>{next ? <>{t.moreTo(round(next.min_purchase - purchases))} <b>{tierName(next, t)}</b></> : t.top}</small></span>
          <Chevron />
        </Link>
      )}
      {orders.length > 0 && <Buying orders={orders} t={t} lang={lang} />}
      <h2 className="dl-sec">{t.chooseType}</h2>
      <CategoryTiles d={d} />
      {orders[0] && (
        <>
          <h2 className="dl-sec">{t.repeat}</h2>
          <div className="dl-again">
            <div><b>{orders[0].id}</b><b>{round(orders[0].subtotal)}</b></div>
            <p>{t.items(orders[0].line_count)} · {dayMonth(sqlDate(orders[0].created_at), lang)}</p>
            <button type="button" className="dl-btn ghost" onClick={() => reorder(orders[0].id)}><Icon d={ICONS.repeat} />{t.repeatBtn}</button>
          </div>
        </>
      )}
      <p className="dl-note">{t.notes(d.list.list, d.list.wef)}</p>
    </>
  );
}

// Order value of the last six months, before GST.
function Buying({ orders, t, lang }) {
  const [sel, setSel] = useState(5);
  const key = (x) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(x).slice(0, 7);
  const [y, m] = key(new Date()).split('-').map(Number);
  const months = [5, 4, 3, 2, 1, 0].map((back) => {
    const day = new Date(Date.UTC(y, m - 1 - back, 15));
    const own = orders.filter((o) => key(sqlDate(o.created_at)) === key(day));
    return { day, count: own.length, value: own.reduce((a, o) => a + o.subtotal, 0) };
  });
  const top = Math.max(1, ...months.map((x) => x.value));
  const name = (x, month) => dayMonth(x.day, lang, { month });
  return (
    <>
      <h2 className="dl-sec">{t.myBuying}<small>{t.tapMonth}</small></h2>
      <div className="dl-buy">
        <div>{months.map((x, i) => (
          <button type="button" key={i} className={i === sel ? 'on' : ''} aria-pressed={i === sel} aria-label={t.monSum(name(x, 'long'), round(x.value), x.count)} onClick={() => setSel(i)}>
            <span><i style={{ height: `${x.value ? Math.max(6, (x.value / top) * 100) : 3}%` }} /></span>{name(x, 'short')}
          </button>
        ))}</div>
        <p>{t.monSum(name(months[sel], 'long'), round(months[sel].value), months[sel].count)}</p>
      </div>
    </>
  );
}
