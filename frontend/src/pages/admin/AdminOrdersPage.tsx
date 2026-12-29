import { RefreshCw, Truck, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '../../api';
import { OrderStatusBadge, PaymentStatusBadge } from '../../components/StatusBadge';
import { useStore } from '../../context/StoreContext';
import type { Order } from '../../types';
import { formatDate, formatMoney } from '../../utils';

export function AdminOrdersPage() {
  const { notify } = useStore();
  const [orders, setOrders] = useState<Order[]>([]);
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState<Order | null>(null);
  const [tracking, setTracking] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api.adminListOrders(filter || undefined);
      setOrders(data);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Unable to load orders', 'error');
    }
  }, [filter, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const openDetail = async (id: number) => {
    try {
      const detail = await api.adminGetOrder(id);
      setSelected(detail);
      setTracking(detail.tracking_number || `TRK-${String(id).padStart(5, '0')}`);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not fetch order detail', 'error');
    }
  };

  const transition = async (state: 'shipped' | 'delivered' | 'cancelled') => {
    if (!selected) return;
    setBusy(true);
    try {
      const updated = await api.adminUpdateOrderStatus(
        selected.id,
        state,
        state === 'shipped' ? tracking : undefined
      );
      setSelected(updated);
      notify(`Order #${selected.id} marked ${state}`, 'success');
      await load();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Status update failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h1 className="serif" style={{ fontSize: 32, margin: 0, fontWeight: 400 }}>Orders</h1>
          <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--ink-muted)' }}>
            Inspect orders, payment references, and advance fulfillment states.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <select className="select" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">All states</option>
            <option value="pending">Pending</option>
            <option value="paid">Paid</option>
            <option value="shipped">Shipped</option>
            <option value="delivered">Delivered</option>
            <option value="failed">Failed</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <button type="button" className="btn btn-outline btn-sm" onClick={load}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      <div className="card table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Customer</th>
              <th>Date</th>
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
                <td style={{ fontSize: 13 }}>{o.customer_email || `user-${o.user_id}`}</td>
                <td style={{ fontSize: 13, color: 'var(--ink-muted)' }}>{formatDate(o.created_at)}</td>
                <td><OrderStatusBadge state={o.state} /></td>
                <td><PaymentStatusBadge state={o.latest_payment_state} /></td>
                <td className="tabular" style={{ textAlign: 'right', fontWeight: 600 }}>
                  {formatMoney(o.total_minor, o.currency)}
                </td>
                <td style={{ textAlign: 'right' }}>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => openDetail(o.id)}>
                    Manage
                  </button>
                </td>
              </tr>
            ))}
            {orders.length === 0 && (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', color: 'var(--ink-muted)', padding: 32 }}>
                  No orders match this filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {selected && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal" style={{ maxWidth: 620 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <h2 style={{ margin: 0, fontSize: 20 }}>Order #{selected.id}</h2>
                <OrderStatusBadge state={selected.state} />
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelected(null)}>
                <X size={16} />
              </button>
            </div>

            <div style={{ fontSize: 13, color: 'var(--ink-muted)', marginBottom: 14 }}>
              <div><strong>Customer:</strong> {selected.customer_email || `user-${selected.user_id}`}</div>
              <div><strong>Ship to:</strong> {selected.shipping_name}, {selected.shipping_address}, {selected.shipping_city} {selected.shipping_postal}</div>
            </div>

            <div className="card table-wrap" style={{ marginBottom: 14 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th style={{ textAlign: 'center' }}>Qty</th>
                    <th style={{ textAlign: 'right' }}>Unit Price</th>
                  </tr>
                </thead>
                <tbody>
                  {(selected.items ?? []).map((it) => (
                    <tr key={it.product_id}>
                      <td>{it.name} <span className="mono" style={{ fontSize: 11, color: 'var(--ink-subtle)' }}>({it.sku})</span></td>
                      <td style={{ textAlign: 'center' }} className="tabular">{it.quantity}</td>
                      <td style={{ textAlign: 'right' }} className="tabular">{formatMoney(it.unit_price_minor, selected.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {selected.state === 'paid' && (
              <div style={{ display: 'flex', gap: 8, alignItems: 'end', marginBottom: 12 }}>
                <div className="field" style={{ flex: 1 }}>
                  <label className="label">Tracking number</label>
                  <input className="input mono" value={tracking} onChange={(e) => setTracking(e.target.value)} />
                </div>
                <button type="button" className="btn btn-primary" disabled={busy} onClick={() => transition('shipped')}>
                  <Truck size={15} /> Mark Shipped
                </button>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: 8 }}>
                {selected.state === 'shipped' && (
                  <button type="button" className="btn btn-primary" disabled={busy} onClick={() => transition('delivered')}>
                    Mark Delivered
                  </button>
                )}
                {selected.state === 'pending' && (
                  <button type="button" className="btn btn-danger" disabled={busy} onClick={() => transition('cancelled')}>
                    Cancel &amp; Release Stock
                  </button>
                )}
              </div>
              <button type="button" className="btn btn-outline" onClick={() => setSelected(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
