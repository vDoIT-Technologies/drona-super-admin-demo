import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  ArrowDownToLine, BookOpen, ChartColumn, CircleHelp, Factory, FlaskRound, Gift, History, House, Inbox, IndianRupee, LayoutDashboard,
  Package, PaintBucket, Palette, PanelLeft, ReceiptText, ShoppingBag, ShoppingCart, SquareText, Store, Truck, Users,
} from 'lucide-react';
import { DronaMark } from './icons.jsx';
import UserMenu from './UserMenu.jsx';
import { useCartCount } from '../services/dealer.js';

// Navigation follows the five apps and the central ERP described in the documents.
const NAV = [
  { section: 'Overview', items: [{ to: '/', label: 'Dashboard', end: true, icon: LayoutDashboard }] },
  { section: 'Sales', items: [{ to: '/orders', label: 'Orders', icon: ShoppingCart }, { to: '/dealers', label: 'Dealers', icon: Store }, { to: '/catalogue', label: 'Price list', icon: BookOpen }, { to: '/shade-card', label: 'Shade card', icon: Palette }, { to: '/rewards', label: 'Rewards', icon: Gift }] },
  // Same pages as the Dealer App, except Profile: dealer details are in Users & access. What the Super Admin sets for dealers (prices, shades, rewards) is under Sales.
  { section: 'Dealer', items: [{ to: '/dealer', label: 'Home', end: true, icon: House }, { to: '/dealer/shop', label: 'Shop', icon: ShoppingBag }, { to: '/dealer/cart', label: 'Cart', icon: ShoppingCart, cart: true }, { to: '/dealer/orders', label: 'Orders', icon: ReceiptText }] },
  // Same six pages as the Warehouse App. /inventory and /dispatch still open from links elsewhere.
  { section: 'Inventory', items: [{ to: '/warehouse', label: 'Dashboard', end: true, icon: LayoutDashboard }, { to: '/warehouse/finished-goods', label: 'Finished Goods', icon: PaintBucket }, { to: '/warehouse/inward', label: 'Stock Inward', icon: ArrowDownToLine }, { to: '/warehouse/orders', label: 'Sales Orders', icon: ShoppingCart }, { to: '/warehouse/packing', label: 'Packing & Labels', icon: Package }, { to: '/warehouse/dispatch', label: 'Dispatch', icon: Truck }] },
  // Same four pages as the Production App. /requirements, /batches and /transfers still open from links elsewhere.
  { section: 'Production', items: [{ to: '/production', label: 'Home', end: true, icon: House }, { to: '/production/raw-materials', label: 'Raw Materials', icon: FlaskRound }, { to: '/production/batch-cards', label: 'Batch Cards', icon: SquareText }, { to: '/production/runs', label: 'Production', icon: Factory }] },
  // Same pages as the Purchase App. Its Profile is in Users & access and its Reports in Reports; Suppliers, which it opens from Purchases, is also here for the ledger.
  { section: 'Purchase', items: [{ to: '/purchases', label: 'Purchases', icon: IndianRupee }, { to: '/purchase-requirements', label: 'Purchase requirements', icon: Inbox }, { to: '/raw-materials', label: 'Materials', icon: Package }, { to: '/suppliers', label: 'Suppliers', icon: Factory }] },
  { section: 'Administration', items: [{ to: '/reports', label: 'Reports', icon: ChartColumn }, { to: '/users', label: 'Users & access', icon: Users }, { to: '/audit', label: 'Audit log', icon: History }, { to: '/to-confirm', label: 'To confirm', icon: CircleHelp }] },
];

const inIndia = (options) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', ...options });
const DAY = inIndia({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const TIME = inIndia({ hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  return <div className="topbar-clock"><span>{DAY.format(now)}</span><strong>{TIME.format(now)} (IST)</strong></div>;
}

export default function Layout() {
  const [open, setOpen] = useState(false); // slide-in menu on small screens
  const [collapsed, setCollapsed] = useState(false); // icons only on wide screens
  const loc = useLocation();
  const inCart = useCartCount();
  const toggle = () => (window.matchMedia('(max-width: 900px)').matches ? setOpen(!open) : setCollapsed(!collapsed));
  return (
    <div className={`shell${open ? ' nav-open' : ''}${collapsed ? ' nav-collapsed' : ''}`}>
      <aside className="sidebar" onClick={(e) => e.target.closest('a') && setOpen(false)}>
        <div className="brand">
          <div className="brand-mark"><DronaMark /></div>
          <div className="brand-text"><strong>DRONA</strong><span>Super Admin</span></div>
        </div>
        <nav>
          {NAV.map((g) => (
            <div key={g.section} className="nav-group">
              <div className="nav-section">{g.section}</div>
              {g.items.map((i) => (
                <NavLink key={i.to} to={i.to} end={i.end} className="nav-link" title={collapsed ? i.label : undefined} aria-label={i.label}>
                  <i.icon size={17} aria-hidden="true" /><span>{i.label}</span>{i.cart && inCart > 0 && <b className="nav-count">{inCart}</b>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      {open && <div className="nav-scrim" onClick={() => setOpen(false)} />}
      <div className="main">
        <header className="topbar">
          <button className="topbar-btn" onClick={toggle} aria-label="Toggle menu"><PanelLeft size={18} aria-hidden="true" /></button>
          <div className="topbar-title"><strong>Drona ERP</strong><span>Drona Industries Pvt. Ltd</span></div>
          <Clock />
          <UserMenu />
        </header>
        <main className="content" key={loc.pathname}><Outlet /></main>
      </div>
    </div>
  );
}
