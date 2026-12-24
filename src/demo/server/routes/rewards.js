import { Router } from '../express.js';
import { all, get, run, tx } from '../lib/db.js';
import { HttpError, notFound, requireFields, oneOf } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { REWARD_TYPES, REWARD_CLAIM_STATUS, RUPEES_PER_REWARD_POINT } from '../lib/constants.js';

const r = Router();

// Eligible purchases: orders that reached Delivered or Closed (ERP deck: "Eligible order — check completion / payment rule").
// The exact eligibility, calculation and expiry rules are still to be confirmed with the client.
// A dealer's opening points were earned before this data (Sales App prototype). They count at the same rate, so
// points and purchases always give the same level.
export function dealerTier(dealerId) {
  const opening = get('SELECT opening_points AS v FROM dealers WHERE id = ?', dealerId)?.v ?? 0;
  const delivered = all("SELECT id, subtotal FROM orders WHERE dealer_id = ? AND status IN ('Delivered', 'Closed') ORDER BY created_at DESC", dealerId)
    .map((o) => ({ id: o.id, subtotal: o.subtotal, points: Math.floor(o.subtotal / RUPEES_PER_REWARD_POINT) }));
  const purchases = opening * RUPEES_PER_REWARD_POINT + delivered.reduce((a, o) => a + o.subtotal, 0);
  const points = opening + delivered.reduce((a, o) => a + o.points, 0);
  const tiers = all('SELECT * FROM reward_tiers ORDER BY sort');
  const current = [...tiers].reverse().find((t) => purchases >= t.min_purchase) || null;
  const next = tiers.find((t) => t.min_purchase > purchases) || null;
  return { purchases, points, opening, earned: delivered, tier: current, next, toNext: next ? next.min_purchase - purchases : 0 };
}

r.get('/tiers', (_req, res) => {
  const tiers = all('SELECT * FROM reward_tiers ORDER BY sort').map((t) => ({
    ...t, benefits: all('SELECT * FROM reward_benefits WHERE tier_id = ? ORDER BY id', t.id),
  }));
  res.json({ tiers, rupeesPerPoint: RUPEES_PER_REWARD_POINT, types: REWARD_TYPES, claimStatuses: REWARD_CLAIM_STATUS });
});

r.put('/tiers/:id', (req, res) => {
  const t = get('SELECT * FROM reward_tiers WHERE id = ?', req.params.id);
  if (!t) notFound('Level');
  const min = Number(req.body.minPurchase);
  if (!Number.isFinite(min) || min < 0) throw new HttpError(400, 'Minimum purchase must be 0 or more');
  tx(() => {
    run('UPDATE reward_tiers SET name = ?, min_purchase = ? WHERE id = ?', req.body.name || t.name, min, t.id);
    audit(req.user, 'Reward level updated', 'reward_tier', t.id, { from: t.min_purchase, to: min });
  });
  res.json(get('SELECT * FROM reward_tiers WHERE id = ?', t.id));
});

r.post('/benefits', (req, res) => {
  requireFields(req.body, ['tierId', 'type', 'name']);
  oneOf(req.body.type, REWARD_TYPES, 'Benefit type');
  if (!get('SELECT 1 FROM reward_tiers WHERE id = ?', req.body.tierId)) notFound('Level');
  const id = tx(() => {
    const out = run('INSERT INTO reward_benefits (tier_id, type, name, detail) VALUES (?, ?, ?, ?)', req.body.tierId, req.body.type, req.body.name, req.body.detail ?? null);
    audit(req.user, 'Reward benefit added', 'reward_benefit', out.lastInsertRowid, req.body);
    return out.lastInsertRowid;
  });
  res.status(201).json(get('SELECT * FROM reward_benefits WHERE id = ?', id));
});

r.patch('/benefits/:id', (req, res) => {
  const b = get('SELECT * FROM reward_benefits WHERE id = ?', Number(req.params.id));
  if (!b) notFound('Benefit');
  if (req.body.type) oneOf(req.body.type, REWARD_TYPES, 'Benefit type');
  tx(() => {
    run(
      'UPDATE reward_benefits SET type = ?, name = ?, detail = ?, active = ? WHERE id = ?',
      req.body.type ?? b.type, req.body.name ?? b.name, req.body.detail ?? b.detail,
      req.body.active === undefined ? b.active : (req.body.active ? 1 : 0), b.id,
    );
    audit(req.user, 'Reward benefit updated', 'reward_benefit', b.id, req.body);
  });
  res.json(get('SELECT * FROM reward_benefits WHERE id = ?', b.id));
});

r.get('/claims', (req, res) => {
  const where = req.query.status ? 'WHERE c.status = ?' : '';
  const params = req.query.status ? [req.query.status] : [];
  res.json(all(
    `SELECT c.*, d.account_name AS dealer_name, b.name AS benefit_name, b.type, t.name AS tier_name, u.name AS decided_by_name
     FROM reward_claims c JOIN dealers d ON d.id = c.dealer_id JOIN reward_benefits b ON b.id = c.benefit_id
     JOIN reward_tiers t ON t.id = b.tier_id LEFT JOIN users u ON u.id = c.decided_by
     ${where} ORDER BY c.requested_at DESC`, ...params,
  ));
});

// A dealer requests a gift or service from their level (Dealer App: "Dealer views rewards").
r.post('/claims', (req, res) => {
  requireFields(req.body, ['dealerId', 'benefitId']);
  const dealer = get('SELECT * FROM dealers WHERE id = ?', Number(req.body.dealerId));
  if (!dealer) notFound('Dealer');
  const benefit = get('SELECT b.*, t.sort FROM reward_benefits b JOIN reward_tiers t ON t.id = b.tier_id WHERE b.id = ?', Number(req.body.benefitId));
  if (!benefit || !benefit.active) notFound('Benefit');
  const { tier } = dealerTier(dealer.id);
  if (!tier || tier.sort < benefit.sort) throw new HttpError(409, `${dealer.account_name} has not reached the level for this benefit`);
  const id = tx(() => {
    const out = run("INSERT INTO reward_claims (dealer_id, benefit_id, status, note) VALUES (?, ?, 'Requested', ?)", dealer.id, benefit.id, req.body.note ?? null);
    audit(req.user, 'Reward requested', 'reward_claim', out.lastInsertRowid, { dealer: dealer.account_name, benefit: benefit.name });
    return out.lastInsertRowid;
  });
  res.status(201).json(get('SELECT * FROM reward_claims WHERE id = ?', id));
});

const claimSteps = {
  approve: { from: 'Requested', to: 'Approved' },
  reject: { from: 'Requested', to: 'Rejected' },
  deliver: { from: 'Approved', to: 'Delivered' }, // Record gift or service delivery
};
for (const [action, step] of Object.entries(claimSteps)) {
  r.post(`/claims/:id/${action}`, (req, res) => {
    const c = get('SELECT * FROM reward_claims WHERE id = ?', Number(req.params.id));
    if (!c) notFound('Claim');
    if (c.status !== step.from) throw new HttpError(409, `Only a ${step.from} claim can be marked ${step.to}`);
    if (action === 'reject' && !req.body.note) throw new HttpError(400, 'Add a reason');
    tx(() => {
      if (action === 'deliver') run("UPDATE reward_claims SET status = ?, delivered_at = datetime('now'), note = COALESCE(?, note) WHERE id = ?", step.to, req.body.note ?? null, c.id);
      else run("UPDATE reward_claims SET status = ?, decided_by = ?, decided_at = datetime('now'), note = COALESCE(?, note) WHERE id = ?", step.to, req.user.id, req.body.note ?? null, c.id);
      audit(req.user, `Reward claim ${step.to.toLowerCase()}`, 'reward_claim', c.id, req.body.note ?? null);
    });
    res.json(get('SELECT * FROM reward_claims WHERE id = ?', c.id));
  });
}

// Dealers ranked by eligible purchases, with their level.
r.get('/dealers', (_req, res) => {
  const rows = all(
    `SELECT id, account_name, group_name, city FROM dealers d WHERE opening_points > 0
       OR EXISTS (SELECT 1 FROM orders o WHERE o.dealer_id = d.id AND o.status IN ('Delivered', 'Closed'))`,
  ).map((d) => ({ ...d, ...dealerTier(d.id) })).sort((a, b) => b.points - a.points);
  res.json(rows);
});

export default r;
