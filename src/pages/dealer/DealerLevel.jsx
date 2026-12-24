import { api } from '../../api.js';
import { useAction } from '../../components/ui.jsx';
import { DealerPage, Icon, Medal, round, say, tierName } from './shared.jsx';
import { BENEFIT_ICONS } from './text.js';

const openBenefits = (d, tier) => d.tiers.filter((x) => tier && x.sort <= tier.sort).flatMap((x) => x.benefits.filter((b) => b.active));

const iconOf = (b) => (/tea/i.test(b.name) ? 'cup' : b.type === 'voucher' ? 'ticket' : b.type === 'trip' ? (/dubai/i.test(b.name) ? 'plane' : 'hills') : 'plate');
const CLAIM = { Requested: 'requested', Approved: 'approved', Delivered: 'delivered2' };

export default function DealerLevel() {
  return <DealerPage title={({ t }) => t.lvTitle} back="/dealer">{(d) => <Level d={d} />}</DealerPage>;
}

function Level({ d }) {
  const { t, lang, dealer, tiers } = d;
  const { purchases, tier, next } = dealer.reward;
  const [run, busy] = useAction();
  const ask = async (b) => { if (await run(() => api.post('/rewards/claims', { dealerId: dealer.id, benefitId: b.id, note: 'Requested from Dealer App' }), t.reqDone)) d.reload(); };
  const isOpen = (x) => !!tier && x.sort <= tier.sort;
  const from = tier?.min_purchase || 0;
  const right = (x, b) => {
    if (!isOpen(x)) return <span className="dl-pill">{t.locked}</span>;
    const claim = dealer.claims.find((c) => c.benefit_id === b.id); // newest first
    return CLAIM[claim?.status] ? <span className={`dl-pill ${claim.status === 'Requested' ? 's0' : 'done'}`}>{t[CLAIM[claim.status]]}</span>
      : <button type="button" className="dl-ask" disabled={busy} onClick={() => ask(b)}>{t.request}</button>;
  };
  return (
    <>
      {tier && (
        <div className={`dl-hero ${tier.id}`}><Medal tier={tier} /><div><small>{t.myLevel}</small><strong>{tierName(tier, t)}</strong>
          <span className="dl-bar"><b style={{ width: `${next ? Math.min(100, ((purchases - from) / (next.min_purchase - from)) * 100) : 100}%` }} /></span>
          <small>{next ? `${t.moreTo(round(next.min_purchase - purchases))} ${tierName(next, t)}` : t.top}</small></div></div>
      )}
      <div className="dl-levels">{tiers.map((x) => <div key={x.id} className={x.id === tier?.id ? 'cur' : ''}><Medal tier={x} /><b>{tierName(x, t)}</b><small>{round(x.min_purchase)}+<br />{t.nBen(openBenefits(d, x).length)}</small></div>)}</div>
      <h2 className="dl-sec">{t.myBenefits}</h2>
      {tiers.map((x) => (
        <section key={x.id}>
          <h3 className="dl-sub"><Medal tier={x} />{isOpen(x) ? t.benefitsOf(tierName(x, t)) : `${t.unlockAt(tierName(x, t))} · ${round(x.min_purchase)}+`}</h3>
          {x.benefits.filter((b) => b.active).map((b) => (
            <div key={b.id} className={`dl-row${isOpen(x) ? '' : ' lock'}`}><span className={`dl-bi ${b.type}`}><Icon d={BENEFIT_ICONS[iconOf(b)]} w={1.9} /></span><span className="t"><b>{say(b.name, lang)}</b><small>{say(b.detail, lang)}</small></span>{right(x, b)}</div>
          ))}
        </section>
      ))}
      <p className="dl-note">{t.benNote}</p>
    </>
  );
}
