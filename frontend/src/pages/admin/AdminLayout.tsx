import {
  Activity,
  ArrowLeft,
  CreditCard,
  LayoutDashboard,
  Package,
  ShoppingCart,
  Users,
} from 'lucide-react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useStore } from '../../context/StoreContext';

export function AdminLayout() {
  const { user, authLoading } = useStore();

  if (authLoading) {
    return (
      <div className="container" style={{ paddingTop: 48 }}>
        <div className="card" style={{ height: 220, background: 'var(--surface-alt)' }} />
      </div>
    );
  }

  if (!user || user.role !== 'admin') {
    return (
      <div className="container" style={{ paddingTop: 56, maxWidth: 480, textAlign: 'center' }}>
        <div className="card card-pad" style={{ padding: 36 }}>
          <h1 className="serif" style={{ marginTop: 0, fontWeight: 400 }}>Administrator Access Required</h1>
          <p style={{ color: 'var(--ink-muted)', fontSize: 14, marginBottom: 20 }}>
            Sign in with an administrator account to manage inventory, orders, payments, and users.
          </p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
            <Link to="/login" state={{ from: '/admin' }} className="btn btn-primary">Sign in</Link>
            <Link to="/" className="btn btn-outline">Storefront</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container admin-shell">
      <aside className="card admin-sidebar" aria-label="Admin navigation">
        <NavLink to="/admin" end className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}>
          <LayoutDashboard size={16} /> Dashboard
        </NavLink>
        <NavLink to="/admin/products" className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}>
          <Package size={16} /> Products &amp; Stock
        </NavLink>
        <NavLink to="/admin/orders" className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}>
          <ShoppingCart size={16} /> Orders
        </NavLink>
        <NavLink to="/admin/payments" className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}>
          <CreditCard size={16} /> Payments
        </NavLink>
        <NavLink to="/admin/users" className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}>
          <Users size={16} /> Users
        </NavLink>
        <NavLink to="/admin/activity" className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}>
          <Activity size={16} /> Activity &amp; Jobs
        </NavLink>
        <div style={{ borderTop: '1px solid var(--border)', margin: '8px 0' }} />
        <Link to="/" className="sidebar-link">
          <ArrowLeft size={16} /> Back to Store
        </Link>
      </aside>

      <div style={{ minWidth: 0 }}>
        <Outlet />
      </div>
    </div>
  );
}
