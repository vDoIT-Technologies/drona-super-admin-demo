import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import { Loading } from './components/ui.jsx';
import Login from './pages/Login.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Orders from './pages/Orders.jsx';
import OrderDetail from './pages/OrderDetail.jsx';
import NewOrder from './pages/NewOrder.jsx';
import Dealers from './pages/Dealers.jsx';
import DealerDetail from './pages/DealerDetail.jsx';
import Catalogue from './pages/Catalogue.jsx';
import RangeDetail from './pages/RangeDetail.jsx';
import ShadeCard from './pages/ShadeCard.jsx';
import Inventory from './pages/Inventory.jsx';
import Dispatch from './pages/Dispatch.jsx';
import Requirements from './pages/Requirements.jsx';
import Batches from './pages/Batches.jsx';
import BatchDetail from './pages/BatchDetail.jsx';
import NewBatch from './pages/NewBatch.jsx';
import ProductionHome from './pages/production/ProductionHome.jsx';
import BatchCards from './pages/production/BatchCards.jsx';
import ProductionRuns from './pages/production/ProductionRuns.jsx';
import PlantMaterials from './pages/production/PlantMaterials.jsx';
import WarehouseHome from './pages/warehouse/WarehouseHome.jsx';
import FinishedGoods from './pages/warehouse/FinishedGoods.jsx';
import StockInward from './pages/warehouse/StockInward.jsx';
import SalesOrders from './pages/warehouse/SalesOrders.jsx';
import Packing from './pages/warehouse/Packing.jsx';
import WarehouseDispatch from './pages/warehouse/WarehouseDispatch.jsx';
import Transfers from './pages/Transfers.jsx';
import PurchaseRequirements from './pages/PurchaseRequirements.jsx';
import Purchases from './pages/Purchases.jsx';
import PurchaseOrderDetail from './pages/PurchaseOrderDetail.jsx';
import NewPurchaseOrder from './pages/NewPurchaseOrder.jsx';
import RawMaterials from './pages/RawMaterials.jsx';
import Suppliers from './pages/Suppliers.jsx';
import SupplierDetail from './pages/SupplierDetail.jsx';
import Rewards from './pages/Rewards.jsx';
import DealerHome from './pages/dealer/DealerHome.jsx';
import DealerShop, { DealerCategory, DealerRange } from './pages/dealer/DealerShop.jsx';
import DealerCart from './pages/dealer/DealerCart.jsx';
import DealerOrders, { DealerOrder } from './pages/dealer/DealerOrders.jsx';
import DealerLevel from './pages/dealer/DealerLevel.jsx';
import Users from './pages/Users.jsx';
import Reports from './pages/Reports.jsx';
import Profile from './pages/Profile.jsx';
import AuditLog from './pages/AuditLog.jsx';
import ToConfirm from './pages/ToConfirm.jsx';

export default function App() {
  const { user, ready } = useAuth();
  const { pathname } = useLocation();
  if (!ready) return <Loading />;
  if (pathname === '/reset-password') return <ResetPassword />;
  if (!user) return pathname === '/forgot-password' ? <ForgotPassword /> : <Login />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="orders" element={<Orders />} />
        <Route path="orders/new" element={<NewOrder />} />
        <Route path="orders/:id" element={<OrderDetail />} />
        <Route path="dealers" element={<Dealers />} />
        <Route path="dealers/:id" element={<DealerDetail />} />
        <Route path="catalogue" element={<Catalogue />} />
        <Route path="catalogue/:id" element={<RangeDetail />} />
        <Route path="shade-card" element={<ShadeCard />} />
        <Route path="rewards" element={<Rewards />} />
        <Route path="dealer" element={<DealerHome />} />
        <Route path="dealer/shop" element={<DealerShop />} />
        <Route path="dealer/shop/:category" element={<DealerCategory />} />
        <Route path="dealer/shop/:category/:id" element={<DealerRange />} />
        <Route path="dealer/cart" element={<DealerCart />} />
        <Route path="dealer/orders" element={<DealerOrders />} />
        <Route path="dealer/orders/:id" element={<DealerOrder />} />
        <Route path="dealer/level" element={<DealerLevel />} />
        <Route path="inventory" element={<Inventory />} />
        <Route path="dispatch" element={<Dispatch />} />
        <Route path="warehouse" element={<WarehouseHome />} />
        <Route path="warehouse/finished-goods" element={<FinishedGoods />} />
        <Route path="warehouse/inward" element={<StockInward />} />
        <Route path="warehouse/orders" element={<SalesOrders />} />
        <Route path="warehouse/packing" element={<Packing />} />
        <Route path="warehouse/dispatch" element={<WarehouseDispatch />} />
        <Route path="production" element={<ProductionHome />} />
        <Route path="production/batch-cards" element={<BatchCards />} />
        <Route path="production/runs" element={<ProductionRuns />} />
        <Route path="production/raw-materials" element={<PlantMaterials />} />
        <Route path="requirements" element={<Requirements />} />
        <Route path="batches" element={<Batches />} />
        <Route path="batches/new" element={<NewBatch />} />
        <Route path="batches/:id" element={<BatchDetail />} />
        <Route path="transfers" element={<Transfers />} />
        <Route path="purchases" element={<Purchases />} />
        <Route path="purchase-requirements" element={<PurchaseRequirements />} />
        <Route path="purchase-orders" element={<Navigate to="/purchase-requirements?tab=po" replace />} />
        <Route path="purchase-orders/new" element={<NewPurchaseOrder />} />
        <Route path="purchase-orders/:id" element={<PurchaseOrderDetail />} />
        <Route path="material-requests" element={<Navigate to="/purchase-requirements" replace />} />
        <Route path="raw-materials" element={<RawMaterials />} />
        <Route path="suppliers" element={<Suppliers />} />
        <Route path="suppliers/:id" element={<SupplierDetail />} />
        <Route path="reports" element={<Reports />} />
        <Route path="users" element={<Users />} />
        <Route path="profile" element={<Profile />} />
        <Route path="audit" element={<AuditLog />} />
        <Route path="to-confirm" element={<ToConfirm />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
