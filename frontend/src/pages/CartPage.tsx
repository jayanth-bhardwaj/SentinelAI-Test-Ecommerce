import { AlertTriangle, ArrowRight, ShoppingBag, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError, api } from '../api';
import { ProductVisual } from '../components/ProductVisual';
import { useStore } from '../context/StoreContext';
import { formatMoney } from '../utils';

export function CartPage() {
  const { user, cart, refreshCart, notify } = useStore();
  const navigate = useNavigate();
  const [busyId, setBusyId] = useState<number | null>(null);

  if (!user) {
    return (
      <div className="container" style={{ paddingTop: 56, maxWidth: 520, textAlign: 'center' }}>
        <div className="card card-pad" style={{ padding: 40 }}>
          <ShoppingBag size={36} color="var(--ink-subtle)" style={{ marginBottom: 12 }} />
          <h1 className="serif" style={{ fontSize: 28, margin: '0 0 8px', fontWeight: 400 }}>
            Sign in to view your cart
          </h1>
          <p style={{ color: 'var(--ink-muted)', marginBottom: 22, fontSize: 14 }}>
            Your cart is saved securely in PostgreSQL across sessions.
          </p>
          <Link to="/login" state={{ from: '/cart' }} className="btn btn-dark">
            Sign in
          </Link>
        </div>
      </div>
    );
  }

  const updateQty = async (productId: number, qty: number) => {
    setBusyId(productId);
    try {
      await api.updateCartItem(productId, qty);
      await refreshCart();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to update quantity', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (productId: number) => {
    setBusyId(productId);
    try {
      await api.removeCartItem(productId);
      await refreshCart();
      notify('Removed item from cart', 'info');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to remove item', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="container" style={{ paddingTop: 32 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 24 }}>
        <h1 className="serif" style={{ fontSize: 34, margin: 0, fontWeight: 400 }}>
          Shopping Cart
        </h1>
        <span style={{ color: 'var(--ink-muted)', fontSize: 14 }}>
          {cart.item_count} item{cart.item_count === 1 ? '' : 's'}
        </span>
      </div>

      {cart.items.length === 0 ? (
        <div className="card card-pad" style={{ textAlign: 'center', padding: '60px 24px' }}>
          <ShoppingBag size={36} color="var(--ink-subtle)" style={{ marginBottom: 12 }} />
          <p style={{ fontSize: 17, fontWeight: 600, margin: '0 0 6px' }}>Your cart is empty</p>
          <p style={{ color: 'var(--ink-muted)', marginBottom: 20, fontSize: 14 }}>
            Explore the catalog to add items to your order.
          </p>
          <Link to="/" className="btn btn-primary">
            Browse catalog
          </Link>
        </div>
      ) : (
        <div className="split">
          <div className="card" style={{ overflow: 'hidden' }}>
            {cart.has_stock_issue && (
              <div className="alert alert-warning" style={{ margin: 16 }}>
                <AlertTriangle size={18} />
                <span>Some items exceed current available stock. Adjust quantities before checkout.</span>
              </div>
            )}
            {cart.items.map((item, idx) => (
              <div
                key={item.product_id}
                style={{
                  display: 'flex',
                  gap: 16,
                  padding: 18,
                  alignItems: 'center',
                  borderTop: idx > 0 ? '1px solid var(--border)' : undefined,
                  flexWrap: 'wrap',
                }}
              >
                <Link
                  to={`/products/${item.product_id}`}
                  style={{ width: 92, height: 70, borderRadius: 8, overflow: 'hidden', flexShrink: 0 }}
                >
                  <ProductVisual
                    name={item.name}
                    sku={item.sku}
                    category={item.category}
                    imageUrl={item.image_url}
                  />
                </Link>

                <div style={{ flex: '1 1 180px', minWidth: 160 }}>
                  <Link to={`/products/${item.product_id}`} style={{ fontWeight: 600, fontSize: 15 }}>
                    {item.name}
                  </Link>
                  <div style={{ fontSize: 12, color: 'var(--ink-subtle)', marginTop: 2 }}>
                    {formatMoney(item.unit_price_minor, item.currency)} each · {item.available} available
                  </div>
                  {!item.stock_ok && (
                    <span className="badge badge-danger" style={{ marginTop: 6 }}>
                      Adjust quantity (only {item.available} left)
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', border: '1px solid var(--border-strong)', borderRadius: 8 }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={busyId === item.product_id}
                      onClick={() => updateQty(item.product_id, item.quantity - 1)}
                    >
                      −
                    </button>
                    <span className="tabular" style={{ width: 30, textAlign: 'center', fontWeight: 600 }}>
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={busyId === item.product_id || item.quantity >= item.available}
                      onClick={() => updateQty(item.product_id, item.quantity + 1)}
                    >
                      +
                    </button>
                  </div>

                  <div className="tabular" style={{ fontWeight: 700, minWidth: 86, textAlign: 'right' }}>
                    {formatMoney(item.line_total_minor, item.currency)}
                  </div>

                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busyId === item.product_id}
                    onClick={() => remove(item.product_id)}
                    title="Remove item"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <aside className="card card-pad" style={{ position: 'sticky', top: 90 }}>
            <h2 style={{ fontSize: 17, margin: '0 0 16px' }}>Order Summary</h2>
            <div style={{ display: 'grid', gap: 10, fontSize: 14, color: 'var(--ink-muted)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Subtotal</span>
                <span className="tabular" style={{ color: 'var(--ink)', fontWeight: 500 }}>
                  {formatMoney(cart.total_minor, cart.currency)}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Shipping (staging)</span>
                <span style={{ color: 'var(--accent)', fontWeight: 500 }}>Free</span>
              </div>
              <div style={{ borderTop: '1px solid var(--border)', marginTop: 6, paddingTop: 12, display: 'flex', justifyContent: 'space-between', fontSize: 17, fontWeight: 700, color: 'var(--ink)' }}>
                <span>Total</span>
                <span className="tabular">{formatMoney(cart.total_minor, cart.currency)}</span>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary btn-lg"
              style={{ width: '100%', marginTop: 20 }}
              disabled={cart.has_stock_issue}
              onClick={() => navigate('/checkout')}
            >
              Proceed to Checkout <ArrowRight size={17} />
            </button>
            <p style={{ fontSize: 12, color: 'var(--ink-subtle)', marginTop: 12, textAlign: 'center' }}>
              Stock is reserved atomically once you submit checkout.
            </p>
          </aside>
        </div>
      )}
    </div>
  );
}
