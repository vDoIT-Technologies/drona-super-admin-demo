import { Router } from '../express.js';
import { all, get, run, tx, getSetting, setSetting, parseJson } from '../lib/db.js';
import { HttpError, notFound, requireFields, positiveNumber } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { DEALER_PACK_SIZES } from '../lib/constants.js';

const r = Router();

// Shade names inside a price-list item, e.g. "White / Super White / Base White".
export function shadesOf(itemName) {
  return String(itemName)
    .split('/')
    .map((s) => s.replace(/&\s*All (other|Grey) shades/i, '').replace(/\(.*?\)/g, '').trim())
    .filter(Boolean);
}

const withPacks = (items) => items.map((i) => ({
  ...i,
  shades: shadesOf(i.name),
  packs: all('SELECT size, price FROM pack_prices WHERE item_code = ? ORDER BY price DESC', i.code),
}));

r.get('/price-list', (_req, res) => {
  res.json({
    ...getSetting('priceList', {}),
    categories: getSetting('productCategories', []),
    dealerPackSizes: DEALER_PACK_SIZES,
    counts: {
      ranges: get('SELECT COUNT(*) AS n FROM product_ranges').n,
      items: get('SELECT COUNT(*) AS n FROM price_items').n,
      packPrices: get('SELECT COUNT(*) AS n FROM pack_prices').n,
    },
  });
});

r.put('/price-list', (req, res) => {
  requireFields(req.body, ['list', 'wef']);
  const current = getSetting('priceList', {});
  const next = { ...current, list: req.body.list, wef: req.body.wef, terms: Array.isArray(req.body.terms) ? req.body.terms : current.terms };
  tx(() => {
    setSetting('priceList', next);
    audit(req.user, 'Price list details updated', 'price_list', next.list, { from: { list: current.list, wef: current.wef }, to: { list: next.list, wef: next.wef } });
  });
  res.json(next);
});

r.get('/ranges', (_req, res) => {
  res.json(all(
    `SELECT pr.*, (SELECT COUNT(*) FROM price_items i WHERE i.range_id = pr.id) AS item_count,
       (SELECT COUNT(*) FROM pack_prices p JOIN price_items i ON i.code = p.item_code WHERE i.range_id = pr.id) AS price_count
     FROM product_ranges pr ORDER BY pr.id`,
  ).map((x) => ({ ...x, uses: parseJson(x.uses, []) })));
});

r.get('/ranges/:id', (req, res) => {
  const range = get('SELECT * FROM product_ranges WHERE id = ?', Number(req.params.id));
  if (!range) notFound('Product range');
  range.uses = parseJson(range.uses, []);
  range.items = withPacks(all('SELECT * FROM price_items WHERE range_id = ? ORDER BY code', range.id));
  res.json(range);
});

r.patch('/ranges/:id', (req, res) => {
  const range = get('SELECT * FROM product_ranges WHERE id = ?', Number(req.params.id));
  if (!range) notFound('Product range');
  tx(() => {
    run('UPDATE product_ranges SET active = ? WHERE id = ?', req.body.active ? 1 : 0, range.id);
    audit(req.user, req.body.active ? 'Product range shown to dealers' : 'Product range hidden from dealers', 'product_range', range.id);
  });
  res.json(get('SELECT * FROM product_ranges WHERE id = ?', range.id));
});

// Search items for order entry and batch cards.
r.get('/items', (req, res) => {
  const q = `%${req.query.q || ''}%`;
  const rows = all(
    `SELECT i.*, pr.brand, pr.title AS range_title, pr.category FROM price_items i JOIN product_ranges pr ON pr.id = i.range_id
     WHERE i.active = 1 AND pr.active = 1 AND (i.code LIKE ? OR i.name LIKE ? OR pr.brand LIKE ? OR pr.title LIKE ?)
     ORDER BY i.code LIMIT 60`, q, q, q, q,
  );
  res.json(withPacks(rows));
});

r.get('/items/:code', (req, res) => {
  const item = get(
    `SELECT i.*, pr.brand, pr.title AS range_title, pr.category FROM price_items i JOIN product_ranges pr ON pr.id = i.range_id WHERE i.code = ?`,
    req.params.code,
  );
  if (!item) notFound('Item');
  res.json(withPacks([item])[0]);
});

r.patch('/items/:code', (req, res) => {
  const item = get('SELECT * FROM price_items WHERE code = ?', req.params.code);
  if (!item) notFound('Item');
  tx(() => {
    run('UPDATE price_items SET active = ? WHERE code = ?', req.body.active ? 1 : 0, item.code);
    audit(req.user, req.body.active ? 'Item shown to dealers' : 'Item hidden from dealers', 'price_item', item.code);
  });
  res.json(get('SELECT * FROM price_items WHERE code = ?', item.code));
});

function setPrice(user, itemCode, size, price) {
  const item = get('SELECT code FROM price_items WHERE code = ?', itemCode);
  if (!item) throw new HttpError(400, `Unknown item code ${itemCode}`);
  const old = get('SELECT price FROM pack_prices WHERE item_code = ? AND size = ?', itemCode, size);
  if (old && old.price === price) return false;
  run(
    'INSERT INTO pack_prices (item_code, size, price) VALUES (?, ?, ?) ON CONFLICT(item_code, size) DO UPDATE SET price = excluded.price',
    itemCode, size, price,
  );
  run('INSERT INTO price_history (item_code, size, old_price, new_price, changed_by) VALUES (?, ?, ?, ?, ?)', itemCode, size, old?.price ?? null, price, user.id);
  audit(user, 'Pack price changed', 'pack_price', `${itemCode} ${size}`, { from: old?.price ?? null, to: price });
  return true;
}

// Super Admin control on prices (scanned notes: "Super-Admin → Control on prices").
r.put('/prices', (req, res) => {
  requireFields(req.body, ['itemCode', 'size', 'price']);
  const price = positiveNumber(req.body.price, 'Price');
  tx(() => setPrice(req.user, req.body.itemCode, req.body.size, price));
  res.json(get('SELECT * FROM pack_prices WHERE item_code = ? AND size = ?', req.body.itemCode, req.body.size));
});

// Bulk update from a CSV with the columns: code,size,price
r.post('/prices/import', (req, res) => {
  requireFields(req.body, ['csv']);
  const lines = String(req.body.csv).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const header = lines.shift()?.toLowerCase().split(',').map((h) => h.trim());
  if (!header || !['code', 'size', 'price'].every((h) => header.includes(h))) {
    throw new HttpError(400, 'The first row must be: code,size,price');
  }
  const idx = Object.fromEntries(['code', 'size', 'price'].map((h) => [h, header.indexOf(h)]));
  const parse = (line) => {
    const cells = []; let cur = ''; let quoted = false;
    for (const ch of line) {
      if (ch === '"') quoted = !quoted;
      else if (ch === ',' && !quoted) { cells.push(cur); cur = ''; } else cur += ch;
    }
    cells.push(cur);
    return cells.map((c) => c.trim());
  };
  const result = tx(() => {
    let changed = 0;
    const errors = [];
    lines.forEach((line, n) => {
      const c = parse(line);
      const price = Number(c[idx.price]);
      if (!c[idx.code] || !c[idx.size] || !(price > 0)) { errors.push(`Row ${n + 2}: check code, size and price`); return; }
      try { if (setPrice(req.user, c[idx.code], c[idx.size], price)) changed++; } catch (e) { errors.push(`Row ${n + 2}: ${e.message}`); }
    });
    if (errors.length) throw new HttpError(400, `Nothing was saved. ${errors.slice(0, 10).join('; ')}`);
    return { changed, rows: lines.length };
  });
  res.json(result);
});

r.get('/price-history', (_req, res) => {
  res.json(all(
    `SELECT h.*, u.name AS changed_by_name, i.name AS item_name FROM price_history h
     LEFT JOIN users u ON u.id = h.changed_by LEFT JOIN price_items i ON i.code = h.item_code
     ORDER BY h.id DESC LIMIT 300`,
  ));
});

r.get('/shade-card', (_req, res) => res.json(getSetting('shadeCard', { shades: [] })));

export default r;
