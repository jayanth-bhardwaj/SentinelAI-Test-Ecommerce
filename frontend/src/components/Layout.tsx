import { LogOut, Package, ShieldCheck, ShoppingBag, Store, User } from 'lucide-react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useStore } from '../context/StoreContext';

export function Layout() {
  const { user, cart, logout } = useStore();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <header className="header">
        <div className="container header-inner">
          <Link to="/" className="brand">
            <span className="brand-mark">S</span>
            <span>Staging Store</span>
          </Link>

          <nav className="nav" aria-label="Main navigation">
            <NavLink to="/" end className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
              <Store size={15} />
              <span>Catalog</span>
            </NavLink>

            {user && (
              <NavLink to="/orders" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                <Package size={15} />
                <span>Orders</span>
              </NavLink>
            )}

            {user?.role === 'admin' && (
              <NavLink to="/admin" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                <ShieldCheck size={15} />
                <span>Admin</span>
              </NavLink>
            )}

            <NavLink to="/cart" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
              <ShoppingBag size={15} />
              <span>Cart</span>
              {cart.item_count > 0 && <span className="cart-badge tabular">{cart.item_count}</span>}
            </NavLink>

            {user ? (
              <>
                <span
                  className="nav-link"
                  style={{ cursor: 'default', maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis' }}
                  title={user.email}
                >
                  <User size={15} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {user.full_name || user.email.split('@')[0]}
                  </span>
                </span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={handleLogout} title="Sign out">
                  <LogOut size={15} />
                </button>
              </>
            ) : (
              <Link to="/login" className="btn btn-dark btn-sm" style={{ marginLeft: 4 }}>
                Sign in
              </Link>
            )}
          </nav>
        </div>
      </header>

      <main style={{ flex: 1 }}>
        <Outlet />
      </main>

      <footer className="footer">
        <div className="container footer-inner">
          <div>
            <strong>Staging Store</strong> — Full-stack FastAPI, PostgreSQL &amp; React reference commerce platform.
          </div>
          <div style={{ display: 'flex', gap: 16 }}>
            <span>Sandbox payments only</span>
            <span>·</span>
            <span>Idempotent checkout</span>
            <span>·</span>
            <span>OpenTelemetry ready</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
