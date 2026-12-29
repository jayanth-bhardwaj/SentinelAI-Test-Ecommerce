import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '../../api';
import { OrderStatusBadge, PaymentStatusBadge } from '../../components/StatusBadge';
import { useStore } from '../../context/StoreContext';
import type { Payment } from '../../types';
import { formatDate, formatMoney } from '../../utils';

export function AdminPaymentsPage() {
  const { notify } = useStore();
  const [payments, setPayments] = useState<Payment[]>([]);

  const load = useCallback(async () => {
    try {
      setPayments(await api.adminListPayments());
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Unable to load payments', 'error');
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
        <div>
          <h1 className="serif" style={{ fontSize: 32, margin: 0, fontWeight: 400 }}>Payments</h1>
          <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--ink-muted)' }}>
            Sandbox payment transactions and webhook event deduplication counts.
          </p>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={load}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      <div className="card table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Provider Ref</th>
              <th>Order</th>
              <th>Method</th>
              <th>Status</th>
              <th style={{ textAlign: 'center' }}>Events</th>
              <th style={{ textAlign: 'right' }}>Amount</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody>
            {payments.map((p) => (
              <tr key={p.id}>
                <td>
                  <div className="mono" style={{ fontSize: 12, fontWeight: 600 }}>{p.provider_ref}</div>
                  {p.provider_message && (
                    <div style={{ fontSize: 11, color: 'var(--ink-subtle)' }}>{p.provider_message}</div>
                  )}
                </td>
                <td>
                  <span className="mono">#{p.order_id}</span>{' '}
                  {p.order_state && <OrderStatusBadge state={p.order_state} />}
                </td>
                <td style={{ fontSize: 13 }}>{p.method}</td>
                <td><PaymentStatusBadge state={p.state} /></td>
                <td style={{ textAlign: 'center' }} className="tabular">{p.event_count ?? 0}</td>
                <td style={{ textAlign: 'right', fontWeight: 600 }} className="tabular">
                  {formatMoney(p.amount_minor, p.currency || 'INR')}
                </td>
                <td style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{formatDate(p.created_at)}</td>
              </tr>
            ))}
            {payments.length === 0 && (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', color: 'var(--ink-muted)', padding: 32 }}>
                  No payments recorded yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
