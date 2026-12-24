import { Router } from '../express.js';
import { all, get } from '../lib/db.js';

const r = Router();

// One centralized dashboard: sales approvals, dealer onboarding, production, batch cards,
// quality checks, warehouse fulfillment and stock (ERP deck, Central ERP: Super Admin visibility).
r.get('/', (_req, res) => {
  const n = (sql, ...p) => get(sql, ...p).n;
  const today = "date(created_at) = date('now')";

  const orders = {
    today: n(`SELECT COUNT(*) AS n FROM orders WHERE ${today}`),
    valueToday: get(`SELECT COALESCE(SUM(total), 0) AS n FROM orders WHERE ${today}`).n,
    awaitingApproval: n("SELECT COUNT(*) AS n FROM orders WHERE status IN ('Placed', 'On Hold', 'Changes Requested')"),
    awaitingStock: n("SELECT COUNT(DISTINCT o.id) AS n FROM orders o JOIN order_lines l ON l.order_id = o.id WHERE o.status = 'Approved' AND l.reserved_qty < l.qty"),
    toPack: n("SELECT COUNT(*) AS n FROM orders WHERE status = 'Reserved'"),
    toDispatch: n("SELECT COUNT(*) AS n FROM orders WHERE status = 'Packed'"),
    inTransit: n("SELECT COUNT(*) AS n FROM orders WHERE status IN ('Dispatched', 'In Transit')"),
    deliveredToday: n("SELECT COUNT(*) AS n FROM shipments WHERE date(delivered_at) = date('now')"),
    byStatus: all('SELECT status, COUNT(*) AS n FROM orders GROUP BY status'),
  };

  const dealers = {
    total: n('SELECT COUNT(*) AS n FROM dealers'),
    active: n("SELECT COUNT(*) AS n FROM dealers WHERE status = 'Active'"),
    pendingOnboarding: n("SELECT COUNT(*) AS n FROM dealers WHERE status IN ('Created', 'Reviewed') AND created_by IS NOT NULL"),
  };

  const production = {
    byPlant: all("SELECT plant, status, COUNT(*) AS n FROM batches WHERE status NOT IN ('Transferred') GROUP BY plant, status"),
    waitingMaterials: n("SELECT COUNT(*) AS n FROM batches WHERE status = 'Waiting for Materials'"),
    inProduction: n("SELECT COUNT(*) AS n FROM batches WHERE status = 'In Production'"),
    qualityTesting: n("SELECT COUNT(*) AS n FROM batches WHERE status = 'Quality Testing'"),
    rework: n("SELECT COUNT(*) AS n FROM batches WHERE status = 'Rework'"),
    outputToday: all("SELECT plant, SUM(actual_output) AS qty FROM batches WHERE date(production_date) = date('now') GROUP BY plant"),
    openRequirements: n("SELECT COUNT(*) AS n FROM requirements WHERE status IN ('New', 'Under Review')"),
  };

  const transfers = {
    inTransit: all("SELECT id, type, qty, unit, vehicle, dispatched_at FROM transfers WHERE status = 'In Transit' ORDER BY dispatched_at"),
    requested: n("SELECT COUNT(*) AS n FROM transfers WHERE status = 'Requested'"),
  };

  const lowFinishedGoods = all(
    `SELECT t.item_code, t.shade, t.pack_size, t.reorder_level,
       COALESCE((SELECT SUM(qty - reserved) FROM fg_stock s WHERE s.item_code = t.item_code AND s.shade = t.shade AND s.pack_size = t.pack_size), 0) AS available
     FROM fg_thresholds t`,
  ).filter((x) => x.available <= x.reorder_level);

  const lowRawMaterials = all(
    `SELECT s.plant, m.name, m.unit, s.qty, s.reorder_level FROM raw_stock s JOIN raw_materials m ON m.id = s.material_id
     WHERE s.reorder_level IS NOT NULL AND s.qty <= s.reorder_level ORDER BY s.plant, m.name`,
  );
  const lowBoxes = all('SELECT * FROM packaging_boxes WHERE reorder_level IS NOT NULL AND qty <= reorder_level');

  const purchase = {
    openMaterialRequests: n("SELECT COUNT(*) AS n FROM material_requests WHERE status IN ('Sent to Purchase', 'Approved by Purchase')"),
    posToApprove: n("SELECT COUNT(*) AS n FROM purchase_orders WHERE status = 'Created'"),
    posOpen: n("SELECT COUNT(*) AS n FROM purchase_orders WHERE status IN ('Approved', 'Sent to Supplier', 'Part Received')"),
    overdue: all(
      `SELECT p.id, s.name AS supplier, p.committed_date FROM purchase_orders p JOIN suppliers s ON s.id = p.supplier_id
       WHERE p.status IN ('Sent to Supplier', 'Part Received') AND p.committed_date IS NOT NULL AND date(p.committed_date) < date('now')`,
    ),
    aboveListRate: n(
      `SELECT COUNT(DISTINCT p.id) AS n FROM purchase_orders p JOIN po_lines l ON l.po_id = p.id
       WHERE p.status = 'Created' AND l.list_rate IS NOT NULL AND l.rate > l.list_rate`,
    ),
  };

  const rewards = { claimsPending: n("SELECT COUNT(*) AS n FROM reward_claims WHERE status = 'Requested'") };

  const salesHistory = all('SELECT fy, SUM(nett_sale_amt) AS total FROM dealer_sales_history GROUP BY fy ORDER BY fy');

  const recentActivity = all(
    `SELECT a.*, u.name AS user_name FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
     WHERE a.action <> 'Signed in' ORDER BY a.id DESC LIMIT 12`,
  );

  res.json({
    orders, dealers, production, transfers, purchase, rewards, salesHistory, recentActivity,
    alerts: { lowFinishedGoods, lowRawMaterials, lowBoxes },
  });
});

export default r;
