import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { Field, Modal, useAction } from '../../components/ui.jsx';
import { setLang } from '../../services/dealer.js';
import { Chevron, DealerPage, Icon, Medal, round, say, tierName } from './shared.jsx';
import { BENEFIT_ICONS, ICONS } from './text.js';

const openBenefits = (d, tier) => d.tiers.filter((x) => tier && x.sort <= tier.sort).flatMap((x) => x.benefits.filter((b) => b.active));

export default function DealerProfile() {
  return <DealerPage title={({ t }) => t.profile}>{(d) => <Profile key={d.dealer.id} d={d} />}</DealerPage>;
}

function Profile({ d }) {
  const { t, lang, dealer, list } = d;
  const [modal, setModal] = useState(null);
  const { tier } = dealer.reward;
  const initials = dealer.account_name.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || 'D';
  const facts = [
    ['shopName', dealer.account_name], ['owner', dealer.contact_person], ['mobile', dealer.phone], ['gstin', dealer.gstin], ['address', dealer.address],
    ['creditLimit', dealer.credit_limit == null ? null : round(dealer.credit_limit)], ['creditUsed', round(dealer.creditUsed)],
  ];
  return (
    <>
      <div className="dl-who"><span>{initials}</span><div><b>{dealer.account_name}</b>{dealer.contact_person && <small>{dealer.contact_person}</small>}<small>{t.dealerCode}: DL-{String(dealer.id).padStart(4, '0')}</small>{tier && <em><Medal tier={tier} />{tierName(tier, t)}</em>}</div></div>
      <section className="dl-group">
        <h3>{t.shopDetails}<button type="button" onClick={() => setModal('edit')}><Icon d={ICONS.pen} />{t.edit}</button></h3>
        <dl>{facts.map(([k, v]) => <div key={k}><dt>{t[k]}</dt><dd>{v || '—'}</dd></div>)}</dl>
      </section>
      <section className="dl-group">
        <h3>{t.account}</h3>
        <Link className="dl-line" to="/dealer/profile/level"><span className="ico"><Icon d={ICONS.star} /></span><span className="t"><b>{t.lvTitle}</b><small>{tier && `${tierName(tier, t)} · `}{t.nBen(openBenefits(d, tier).length)}</small></span><Chevron /></Link>
        <Link className="dl-line" to="/dealer/orders"><span className="ico"><Icon d={ICONS.orders} /></span><span className="t"><b>{t.myOrders}</b><small>{t.nOrders(d.orders.length)}</small></span><Chevron /></Link>
        <div className="dl-line"><span className="ico"><Icon d={ICONS.globe} /></span><span className="t"><b>{t.language}</b></span>
          <span className="dl-seg">{[['en', 'English'], ['hi', 'हिंदी']].map(([k, name]) => <button type="button" key={k} className={k === lang ? 'on' : ''} aria-pressed={k === lang} onClick={() => setLang(k)}>{name}</button>)}</span></div>
      </section>
      <section className="dl-group">
        <h3>{t.help}</h3>
        <button type="button" className="dl-line" onClick={() => setModal('terms')}><span className="ico"><Icon d={ICONS.doc} /></span><span className="t"><b>{t.terms}</b><small>{t.termsSub(list.list, list.wef)}</small></span><Chevron /></button>
      </section>
      {modal === 'edit' && <EditShop d={d} onClose={() => setModal(null)} />}
      {modal === 'terms' && (
        <Modal className="dl dl-sheet" title={t.terms} subtitle={`${list.company} · ${t.termsSub(list.list, list.wef)}`} onClose={() => setModal(null)} footer={<button type="button" className="dl-btn ghost" onClick={() => setModal(null)}>{t.ok}</button>}>
          <ol className="dl-terms">{(list.terms || []).map((x) => <li key={x}>{say(x, lang)}</li>)}</ol>
        </Modal>
      )}
    </>
  );
}

function EditShop({ d, onClose }) {
  const { t, dealer } = d;
  const [f, setF] = useState({ accountName: dealer.account_name, contactPerson: dealer.contact_person || '', phone: dealer.phone || '', gstin: dealer.gstin || '', address: dealer.address || '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const [run, busy] = useAction();
  const save = async () => {
    const body = { ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim()])), gstin: f.gstin.trim().toUpperCase(), creditLimit: dealer.credit_limit }; // without it the API clears the limit
    if (await run(() => api.patch(`/dealers/${dealer.id}`, body), t.saved)) { onClose(); d.reload(); }
  };
  const box = (k, label, more) => <Field label={label}><input className="input" value={f[k]} onChange={set(k)} {...more} /></Field>;
  return (
    <Modal className="dl dl-sheet" title={t.editProfile} onClose={onClose}
      footer={<><button type="button" className="dl-btn ghost" onClick={onClose}>{t.cancel}</button><button type="button" className="dl-btn" disabled={busy || !f.accountName.trim()} onClick={save}>{t.save}</button></>}>
      <div className="stack">
        {box('accountName', t.shopName)}{box('contactPerson', t.owner)}{box('phone', t.mobile, { inputMode: 'tel' })}{box('gstin', t.gstin, { maxLength: 15 })}
        <Field label={t.address}><textarea className="input" value={f.address} onChange={set('address')} /></Field>
      </div>
    </Modal>
  );
}

// ---------- level and benefits ----------
const iconOf = (b) => (/tea/i.test(b.name) ? 'cup' : b.type === 'voucher' ? 'ticket' : b.type === 'trip' ? (/dubai/i.test(b.name) ? 'plane' : 'hills') : 'plate');
const CLAIM = { Requested: 'requested', Approved: 'approved', Delivered: 'delivered2' };

export function DealerLevel() {
  return <DealerPage title={({ t }) => t.lvTitle} back="/dealer/profile">{(d) => <Level d={d} />}</DealerPage>;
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
