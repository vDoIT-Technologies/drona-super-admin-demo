import { Router } from '../express.js';
import { all, get } from '../lib/db.js';
import { toCsv } from '../lib/http.js';

const r = Router();
const FYS = ['23-24', '24-25', '25-26'];
const send = (req, res, name, rows, columns, extra = {}) => {
  if (req.query.format === 'csv') return res.type('text/csv').attachment(`${name}.csv`).send(toCsv(rows, columns));
  return res.json({ rows, ...extra });
};

// "Business summary" sheet: by state — No. of dealers, active dealers and Nett Sale Amt per FY.
r.get('/sales-analysis/business-summary', (req, res) => {
  const fyCols = FYS.map((fy) => `
    SUM(CASE WHEN h.fy = '${fy}' THEN h.nett_sale_amt ELSE 0 END) AS "fy_${fy.replace('-', '_')}",
    COUNT(DISTINCT CASE WHEN h.fy = '${fy}' AND h.nett_sale_amt <> 0 THEN d.id END) AS "active_${fy.replace('-', '_')}"`).join(',');
  const rows = all(
    `SELECT COALESCE(NULLIF(d.state, ''), '(blank)') AS state, COUNT(DISTINCT d.id) AS dealers, ${fyCols},
       COALESCE(SUM(h.nett_sale_amt), 0) AS total
     FROM dealers d LEFT JOIN dealer_sales_history h ON h.dealer_id = d.id GROUP BY 1 ORDER BY 1`,
  );
  const grand = rows.reduce((a, x) => a + x.total, 0);
  rows.forEach((x) => { x.contr = grand ? (x.total / grand) * 100 : 0; });
  send(req, res, 'business-summary', rows, [
    { label: 'State', key: 'state' }, { label: 'No. of dealers', key: 'dealers' },
    ...FYS.flatMap((fy) => [{ label: `Active FY${fy}`, key: `active_${fy.replace('-', '_')}` }, { label: `FY ${fy}`, key: `fy_${fy.replace('-', '_')}` }]),
    { label: 'TOTAL SALES', key: 'total' }, { label: 'Contr%', value: (x) => x.contr.toFixed(2) },
  ], { grandTotal: grand, fys: FYS });
});

// "Team sales figures" sheet: by Group Name per FY.
r.get('/sales-analysis/team', (req, res) => {
  const rows = all(
    `SELECT COALESCE(NULLIF(d.group_name, ''), '(blank)') AS group_name, COUNT(DISTINCT d.id) AS dealers,
       ${FYS.map((fy) => `SUM(CASE WHEN h.fy = '${fy}' THEN h.nett_sale_amt ELSE 0 END) AS "fy_${fy.replace('-', '_')}"`).join(', ')},
       COALESCE(SUM(h.nett_sale_amt), 0) AS total
     FROM dealers d LEFT JOIN dealer_sales_history h ON h.dealer_id = d.id GROUP BY 1 ORDER BY total DESC`,
  );
  const grand = rows.reduce((a, x) => a + x.total, 0);
  rows.forEach((x) => { x.contr = grand ? (x.total / grand) * 100 : 0; });
  send(req, res, 'team-sales-figures', rows, [
    { label: 'Salesperson', key: 'group_name' }, { label: 'Dealers', key: 'dealers' },
    ...FYS.map((fy) => ({ label: `FY ${fy}`, key: `fy_${fy.replace('-', '_')}` })),
    { label: 'TOTAL SALES', key: 'total' }, { label: 'Contr%', value: (x) => x.contr.toFixed(2) },
  ], { grandTotal: grand, fys: FYS });
});

// "main sheet": dealer-wise Nett Sale Amt per FY with contribution.
r.get('/sales-analysis/dealers', (req, res) => {
  const limit = req.query.format === 'csv' ? -1 : Math.min(Number(req.query.limit) || 50, 1000);
  const grand = get('SELECT COALESCE(SUM(nett_sale_amt), 0) AS v FROM dealer_sales_history').v;
  const rows = all(
    `SELECT d.id, d.account_name, d.city, d.state, d.group_name, d.cat,
       ${FYS.map((fy) => `SUM(CASE WHEN h.fy = '${fy}' THEN h.nett_sale_amt END) AS "fy_${fy.replace('-', '_')}"`).join(', ')},
       COALESCE(SUM(h.nett_sale_amt), 0) AS total
     FROM dealers d LEFT JOIN dealer_sales_history h ON h.dealer_id = d.id GROUP BY d.id ORDER BY total DESC LIMIT ?`, limit,
  ).map((x, i) => ({ ...x, rank: i + 1, contr: grand ? (x.total / grand) * 100 : 0 }));
  send(req, res, 'sales-analysis-dealers', rows, [
    { label: 'No.', key: 'rank' }, { label: 'CAT', key: 'cat' }, { label: 'Account Name', key: 'account_name' }, { label: 'City', key: 'city' },
    { label: 'State', key: 'state' }, { label: 'Salesperson', key: 'group_name' },
    ...FYS.map((fy) => ({ label: `Nett Sale Amt ${fy}`, key: `fy_${fy.replace('-', '_')}` })),
    { label: 'TOTAL SALES', key: 'total' }, { label: 'Contr%', value: (x) => x.contr.toFixed(2) },
  ], { grandTotal: grand, fys: FYS });
});

// Orders placed through the ERP, by month and Group Name.
r.get('/orders', (req, res) => {
  const byMonth = all(
    `SELECT strftime('%Y-%m', created_at) AS month, COUNT(*) AS orders, SUM(subtotal) AS value
     FROM orders WHERE status NOT IN ('Rejected') GROUP BY 1 ORDER BY 1`,
  );
  const byStatus = all('SELECT status, COUNT(*) AS orders, SUM(total) AS value FROM orders GROUP BY status');
  const byGroup = all(
    `SELECT COALESCE(d.group_name, '(blank)') AS group_name, COUNT(*) AS orders, SUM(o.subtotal) AS value
     FROM orders o JOIN dealers d ON d.id = o.dealer_id WHERE o.status NOT IN ('Rejected') GROUP BY 1 ORDER BY value DESC`,
  );
  const topProducts = all(
    `SELECT l.item_code, i.name AS item_name, pr.brand, l.pack_size, SUM(l.qty) AS packs, SUM(l.qty * l.unit_price) AS value
     FROM order_lines l JOIN orders o ON o.id = l.order_id JOIN price_items i ON i.code = l.item_code JOIN product_ranges pr ON pr.id = i.range_id
     WHERE o.status NOT IN ('Rejected') GROUP BY l.item_code, l.pack_size ORDER BY value DESC LIMIT 20`,
  );
  res.json({ byMonth, byStatus, byGroup, topProducts });
});

// Production by plant: batches, output, quality rounds.
r.get('/production', (_req, res) => {
  const byPlant = all(
    `SELECT plant, COUNT(*) AS batches, SUM(target_qty) AS target, SUM(COALESCE(actual_output, 0)) AS output,
       SUM(CASE WHEN status IN ('Completed', 'Transferred') THEN 1 ELSE 0 END) AS completed
     FROM batches GROUP BY plant`,
  );
  const byMonth = all(
    `SELECT strftime('%Y-%m', COALESCE(production_date, created_at)) AS month, plant, SUM(COALESCE(actual_output, 0)) AS output
     FROM batches GROUP BY 1, 2 ORDER BY 1`,
  );
  const qc = all(
    `SELECT b.plant, q.decision, COUNT(*) AS rounds FROM qc_rounds q JOIN batches b ON b.id = q.batch_id GROUP BY b.plant, q.decision`,
  );
  const yieldRows = all(
    `SELECT id, plant, target_qty, actual_output, unit, ROUND(100.0 * actual_output / target_qty, 1) AS yield_pct
     FROM batches WHERE actual_output IS NOT NULL ORDER BY created_at DESC LIMIT 50`,
  );
  res.json({ byPlant, byMonth, qc, yield: yieldRows });
});

export default r;
