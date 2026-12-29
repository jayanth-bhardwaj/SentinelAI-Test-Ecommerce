import { AlertCircle, ArrowLeft, CheckCircle2, RefreshCw, Truck, XCircle } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ApiError, api } from '../api';
import { OrderStatusBadge, PaymentStatusBadge } from '../components/StatusBadge';
import { useStore } from '../context/StoreContext';
import type { Order } from '../types';
import { formatDate, formatMoney } from '../utils';

const STEPS = [
  { key: 'pending', label: 'Order Placed' },
  { key: 'paid', label: 'Payment Confirmed' },
  { key: 'shipped', label: 'Shipped' },
  { key: 'delivered', label: 'Delivered' },
];

export function OrderDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const { notify } = useStore();
  const justPaid = Boolean((location.state as { justPaid?: boolean } | null)?.justPaid);

  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getOrder(Number(id));
      setOrder(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load order.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleRetryPayment = async () => {
    if (!order) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await api.payOrder(order.id, { outcome: 'success' });
      setOrder(updated);
      notify(`Payment succeeded for order #${order.id}`, 'success');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Retry failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    if (!order) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await api.cancelOrder(order.id);
      setOrder(updated);
      notify('Order cancelled and stock released.', 'info');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not cancel order.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="container" style={{ paddingTop: 32 }}>
        <div className="card" style={{ height: 320, background: 'var(--surface-alt)' }} />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="container" style={{ paddingTop: 40 }}>
        <div className="alert alert-danger">
          <AlertCircle size={18} />
          <span>{error ?? 'Order not found.'}</span>
        </div>
      </div>
    );
  }

  const stageOrder = ['pending', 'paid', 'shipped', 'delivered'];
  const currentIdx = stageOrder.indexOf(order.state);

  return (
    <div className="container" style={{ paddingTop: 28 }}>
      <Link to="/orders" className="nav-link" style={{ marginBottom: 16, paddingLeft: 0 }}>
        <ArrowLeft size={16} /> Back to orders
      </Link>

      {justPaid && order.state === 'paid' && (
        <div className="alert alert-success" style={{ marginBottom: 18 }}>
          <CheckCircle2 size={18} />
          <span>
            <strong>Order confirmed!</strong> A receipt email job has been queued for our background worker.
          </span>
        </div>
      )}

      {error && (
        <div className="alert alert-danger" style={{ marginBottom: 18 }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      <div className="card card-pad" style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 14 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <h1 className="serif" style={{ fontSize: 30, margin: 0, fontWeight: 400 }}>
                Order #{order.id}
              </h1>
              <OrderStatusBadge state={order.state} />
            </div>
            <div style={{ fontSize: 13, color: 'var(--ink-muted)', marginTop: 4 }}>
              Placed {formatDate(order.created_at)}
              {order.retry_key && (
                <>
                  {' '}· Key: <code className="mono" style={{ fontSize: 12 }}>{order.retry_key}</code>
                </>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {order.can_retry_payment && (
              <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={handleRetryPayment}>
                <RefreshCw size={14} /> Retry Payment
              </button>
            )}
            {order.can_cancel && (
              <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={handleCancel}>
                <XCircle size={14} /> Cancel Order
              </button>
            )}
            <button type="button" className="btn btn-outline btn-sm" onClick={load}>
              <RefreshCw size={14} /> Refresh
            </button>
          </div>
        </div>

        {order.state === 'failed' || order.state === 'cancelled' ? (
          <div className="alert alert-danger" style={{ marginTop: 18 }}>
            <AlertCircle size={18} />
            <span>{order.failure_reason || `This order is ${order.state}.`}</span>
          </div>
        ) : (
          <div className="stepper">
            {STEPS.map((step, idx) => {
              const cls = idx < currentIdx ? 'done' : idx === currentIdx ? 'current' : '';
              return (
                <div key={step.key} className={`step ${cls}`}>
                  <span style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Step {idx + 1}
                  </span>
                  <span>{step.label}</span>
                </div>
              );
            })}
          </div>
        )}

        {order.tracking_number && (
          <div className="alert alert-info" style={{ marginTop: 12 }}>
            <Truck size={18} />
            <span>
              Tracking number: <strong className="mono">{order.tracking_number}</strong>
            </span>
          </div>
        )}
      </div>

      <div className="split">
        <div style={{ display: 'grid', gap: 20 }}>
          <div className="card table-wrap">
            <div style={{ padding: '16px 18px', borderBottom: '1px solid var(--border)', fontWeight: 600 }}>
              Items
            </div>
            <table className="table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th style={{ textAlign: 'center' }}>Qty</th>
                  <th style={{ textAlign: 'right' }}>Unit Price</th>
                  <th style={{ textAlign: 'right' }}>Subtotal</th>
                </tr>
              </thead>
              <tbody>
                {(order.items ?? []).map((item) => (
                  <tr key={item.product_id}>
                    <td>
                      <div style={{ fontWeight: 500 }}>{item.name}</div>
                      <div className="mono" style={{ fontSize: 11, color: 'var(--ink-subtle)' }}>{item.sku}</div>
                    </td>
                    <td style={{ textAlign: 'center' }} className="tabular">{item.quantity}</td>
                    <td style={{ textAlign: 'right' }} className="tabular">
                      {formatMoney(item.unit_price_minor, order.currency)}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 600 }} className="tabular">
                      {formatMoney(item.line_total_minor ?? item.unit_price_minor * item.quantity, order.currency)}
                    </td>
                  </tr>
                ))}
                <tr>
                  <td colSpan={3} style={{ textAlign: 'right', fontWeight: 700 }}>Total</td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }} className="tabular">
                    {formatMoney(order.total_minor, order.currency)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="card table-wrap">
            <div style={{ padding: '16px 18px', borderBottom: '1px solid var(--border)', fontWeight: 600 }}>
              Payment Attempts
            </div>
            {!order.payments || order.payments.length === 0 ? (
              <div style={{ padding: 20, fontSize: 14, color: 'var(--ink-muted)' }}>
                No payment attempts recorded yet.
              </div>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Reference</th>
                    <th>Status</th>
                    <th>Method</th>
                    <th style={{ textAlign: 'right' }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {order.payments.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <div className="mono" style={{ fontSize: 12 }}>{p.provider_ref}</div>
                        {p.provider_message && (
                          <div style={{ fontSize: 12, color: 'var(--ink-subtle)' }}>{p.provider_message}</div>
                        )}
                      </td>
                      <td><PaymentStatusBadge state={p.state} /></td>
                      <td style={{ fontSize: 13 }}>{p.method}</td>
                      <td className="tabular" style={{ textAlign: 'right', fontWeight: 600 }}>
                        {formatMoney(p.amount_minor, order.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <aside className="card card-pad">
          <h2 style={{ fontSize: 16, margin: '0 0 12px' }}>Shipping Address</h2>
          <div style={{ fontSize: 14, color: 'var(--ink-muted)', display: 'grid', gap: 2 }}>
            <strong style={{ color: 'var(--ink)' }}>{order.shipping_name || '—'}</strong>
            <span>{order.shipping_address || '—'}</span>
            <span>
              {order.shipping_city || ''} {order.shipping_postal || ''}
            </span>
            <span>{order.shipping_country || ''}</span>
          </div>
        </aside>
      </div>
    </div>
  );
}
