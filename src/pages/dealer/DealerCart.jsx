import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api.js';
import { Modal, useAction, useToast } from '../../components/ui.jsx';
import { addToCart, setCart } from '../../services/dealer.js';
import { PayPill } from './DealerOrders.jsx';
import { Blob, DealerPage, Icon, LevelBar, Qty, ShortName, cartTotal, priceOf, round, rupees } from './shared.jsx';
import { ICONS, PAYMENTS } from './text.js';

export default function DealerCart() {
  const [step, setStep] = useState(null); // 'pay', or the placed order
  return (
    <DealerPage title={({ t }) => t.cart}>{(d) => (
      <>
        {d.cart.length ? <Cart d={d} onOrder={() => setStep('pay')} /> : (
          <div className="dl-empty"><Icon d={ICONS.cart} w={1.6} /><h3>{d.t.emptyCart}</h3><p>{d.t.emptyHint}</p><Link className="dl-btn" to="/dealer/shop"><Icon d={ICONS.shop} />{d.t.goShop}</Link></div>
        )}
        {step === 'pay' && <Pay d={d} onClose={() => setStep(null)} onPlaced={(o) => { setStep(o); setCart([], d.dealer.id); d.reload(); }} />}
        {step?.id && <Placed d={d} order={step} />}
      </>
    )}</DealerPage>
  );
}

function Cart({ d, onOrder }) {
  const { t, cart } = d;
  const toast = useToast();
  const sub = cartTotal(d); const gst = sub * d.gstRate;
  const id = d.dealer.id;
  const remove = (n) => { setCart(cart.filter((_, i) => i !== n), id); toast(t.removed, 'ok', { label: t.undo, onClick: () => addToCart([cart[n]], id) }); };
  return (
    <>
      {cart.map((l, n) => {
        const item = d.byCode[l.code]; const price = priceOf(d, l);
        return (
          <div className="dl-item" key={`${l.code}/${l.size}/${l.shade}`}>
            <Blob name={l.shade || item.name} />
            <div className="t">
              <b>{l.shade || <ShortName name={item.name} t={t} />}</b>
              <p>{item.range.brand} · <b>{l.size}</b> · {rupees(price)}</p>
              <div><Qty value={l.qty} label={`${t.step2} ${l.shade} ${l.size}`} onChange={(qty) => setCart(cart.map((x, i) => (i === n ? { ...x, qty } : x)), id)} />
                <button type="button" className="dl-del" aria-label={`Remove ${l.shade} ${l.size}`} onClick={() => remove(n)}><Icon d={ICONS.trash} /></button></div>
              <strong>{rupees(price * l.qty)}</strong>
            </div>
          </div>
        );
      })}
      <dl className="dl-bill">
        <div><dt>{t.price} ({t.tins(cart.reduce((a, l) => a + l.qty, 0))})</dt><dd>{rupees(sub)}</dd></div>
        <div><dt>{t.gst}</dt><dd>{rupees(gst)}</dd></div>
        <div className="big"><dt>{t.pay}</dt><dd>{round(sub + gst)}</dd></div>
      </dl>
      <LevelBar d={d} add={sub} />
      <div className="dl-cta"><button type="button" className="dl-btn ok" onClick={onOrder}><Icon d={ICONS.check} w={3} />{t.order} · {round(sub + gst)}</button></div>
    </>
  );
}

function Pay({ d, onClose, onPlaced }) {
  const { t, dealer } = d;
  const [mode, setMode] = useState('UPI');
  const [waiting, setWaiting] = useState(false);
  const [run, busy] = useAction();
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const total = cartTotal(d) * (1 + d.gstRate);
  const left = dealer.credit_limit == null ? 0 : Math.max(0, dealer.credit_limit - dealer.creditUsed);
  const options = [
    ['UPI', t.pUPIs],
    ['Dealer credit', dealer.credit_limit == null ? t.noLimit : total <= left ? t.pCredits(round(left)) : t.noCredit, total > left],
    ['Bank transfer', t.pBanks], ['Cash on delivery', t.pCODs],
  ];
  const place = async () => {
    const order = await run(() => api.post('/orders', {
      dealerId: dealer.id, paymentMode: mode, lines: d.cart.map((l) => ({ itemCode: l.code, shade: l.shade, packSize: l.size, qty: l.qty })),
    }));
    if (order) onPlaced(order); else setWaiting(false);
  };
  const go = () => { if (mode !== 'UPI') { place(); return; } setWaiting(true); timer.current = setTimeout(place, 1500); };
  if (waiting) {
    return <Modal className="dl dl-sheet" title={t.waitUPI} onClose={() => { if (!busy) onClose(); }}><div className="dl-wait"><div className="dl-spin" /><b>{round(total)}</b><p>{t.demoPay}</p></div></Modal>;
  }
  return (
    <Modal className="dl dl-sheet" title={t.payHow} onClose={onClose}
      footer={<><button type="button" className="dl-btn ghost" onClick={onClose}>{t.no}</button><button type="button" className="dl-btn ok" disabled={busy} onClick={go}>{mode === 'UPI' ? t.payBtn(round(total)) : t.placeBtn}</button></>}>
      <div className="dl-pay" role="radiogroup" aria-label={t.payHow}>{options.map(([m, hint, off]) => (
        <button type="button" key={m} role="radio" aria-checked={m === mode} disabled={off} className={m === mode ? 'on' : ''} onClick={() => setMode(m)}>
          <span className="pi" style={{ background: PAYMENTS[m].color }}><Icon d={PAYMENTS[m].icon} w={2} /></span><span className="t"><b>{t[PAYMENTS[m].text]}</b><small>{hint}</small></span><i />
        </button>
      ))}</div>
      <div className="dl-topay"><span>{t.toPay} · {t.tins(d.cart.reduce((a, l) => a + l.qty, 0))}</span><b>{round(total)}</b></div>
      <p className="dl-note">{t.demoPay}</p>
    </Modal>
  );
}

function Placed({ d, order }) {
  const { t } = d;
  const nav = useNavigate();
  const done = () => nav('/dealer/orders');
  return (
    <Modal className="dl dl-sheet" title={t.done} onClose={done} footer={<button type="button" className="dl-btn" onClick={done}>{t.ok}</button>}>
      <div className="dl-wait"><span className="dl-tick"><Icon d={ICONS.check} w={3} /></span><b>{order.id} · {round(order.total)}</b><p>{t[PAYMENTS[order.payment_mode].text]} <PayPill o={order} t={t} /></p><p>{t.sentSales}</p></div>
    </Modal>
  );
}
