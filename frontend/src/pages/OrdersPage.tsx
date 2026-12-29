import { AlertCircle, ArrowRight, Package, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, api } from '../api';
import { OrderStatusBadge, PaymentStatusBadge } from '../components/StatusBadge';
import { useStore } from '../context/StoreContext';
import type { Order } from '../types';
import { formatDate, formatMoney } from '../utils';

export function OrdersPage() {
  const { user } = useStore();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.listOrders();
      setOrders(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load orders.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  if (!user) {
    return (
      <div className="container" style={{ paddingTop: 56, maxWidth: 480, textAlign: 'center' }}>
        <div className="card card-pad">
          <h1 className="serif" style={{ marginTop: 0, fontWeight: 400 }}>Sign in to view orders</h1>
          <Link to="/login" state={{ from: '/orders' }} className="btn btn-dark">Sign in</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="container" style={{ paddingTop: 32 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <h1 className="serif" style={{ fontSize: 34, margin: 0, fontWeight: 400 }}>
          Order History
        </h1>
        <button type="button" className="btn btn-outline btn-sm" onClick={load}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {error && (
        <div className="alert alert-danger" style={{ marginBottom: 18 }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="card" style={{ height: 220, background: 'var(--surface-alt)' }} />
      ) : orders.length === 0 ? (
        <div className="card card-pad" style={{ textAlign: 'center', padding: '56px 24px' }}>
          <Package size={36} color="var(--ink-subtle)" style={{ marginBottom: 12 }} />
          <p style={{ fontSize: 16, fontWeight: 600, margin: '0 0 6px' }}>No orders yet</p>
          <p style={{ color: 'var(--ink-muted)', marginBottom: 20, fontSize: 14 }}>
            Your completed and pending orders will appear here.
          </p>
          <Link to="/" className="btn btn-primary">Start shopping</Link>
        </div>
      ) : (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Date</th>
                <th>Items</th>
                <th>Status</th>
                <th>Payment</th>
                <th style={{ textAlign: 'right' }}>Total</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td className="mono" style={{ fontWeight: 600 }}>#{o.id}</td>
                  <td style={{ color: 'var(--ink-muted)', fontSize: 13 }}>{formatDate(o.created_at)}</td>
                  <td className="tabular">{o.items?.reduce((acc, i) => acc + i.quantity, 0) ?? 0}</td>
                  <td><OrderStatusBadge state={o.state} /></td>
                  <td><PaymentStatusBadge state={o.latest_payment_state} /></td>
                  <td className="tabular" style={{ textAlign: 'right', fontWeight: 600 }}>
                    {formatMoney(o.total_minor, o.currency)}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <Link to={`/orders/${o.id}`} className="btn btn-outline btn-sm">
                      Track <ArrowRight size={13} />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
