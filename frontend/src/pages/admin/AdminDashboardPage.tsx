import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, api } from '../../api';
import type { DashboardData, ReconciliationReport } from '../../types';
import { formatDate, formatMoney } from '../../utils';

export function AdminDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [recon, setRecon] = useState<ReconciliationReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dash, rec] = await Promise.all([api.adminDashboard(), api.adminReconciliation()]);
      setData(dash);
      setRecon(rec);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <div>
          <h1 className="serif" style={{ fontSize: 32, margin: 0, fontWeight: 400 }}>Dashboard</h1>
          <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--ink-muted)' }}>
            Live metrics, inventory reservation health, and reconciliation checks.
          </p>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={load} disabled={loading}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {error && (
        <div className="alert alert-danger" style={{ marginBottom: 16 }}>
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      )}

      {recon && (
        <div
          className={`alert ${recon.ok ? 'alert-success' : 'alert-danger'}`}
          style={{ marginBottom: 20, justifyContent: 'space-between', alignItems: 'center' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {recon.ok ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
            <span>
              {recon.ok
                ? 'Reconciliation passed: stock reservations, order totals, payments, and receipt jobs are all consistent.'
                : `Reconciliation found ${recon.issues.length} mismatch(es): ${recon.issues.map((i) => i.type).join(', ')}`}
            </span>
          </div>
          <span className={`badge ${recon.ok ? 'badge-success' : 'badge-danger'}`}>
            {recon.ok ? 'Healthy' : 'Attention'}
          </span>
        </div>
      )}

      {data && (
        <>
          <div className="kpi-grid">
            <div className="card kpi-card">
              <div className="kpi-label">Revenue (Paid+)</div>
              <div className="kpi-value">{formatMoney(data.revenue_minor)}</div>
              <div className="kpi-sub">Across {data.total_orders} total order(s)</div>
            </div>
            <div className="card kpi-card">
              <div className="kpi-label">Reserved Stock</div>
              <div className="kpi-value">{data.reserved_units}</div>
              <div className="kpi-sub">Units held in pending checkouts</div>
            </div>
            <div className="card kpi-card">
              <div className="kpi-label">Catalog &amp; Alerts</div>
              <div className="kpi-value">{data.total_products}</div>
              <div className="kpi-sub">{data.low_stock_products} active item(s) at ≤5 units</div>
            </div>
            <div className="card kpi-card">
              <div className="kpi-label">Registered Users</div>
              <div className="kpi-value">{data.total_users}</div>
              <div className="kpi-sub">
                Jobs: {data.jobs.completed} done · {data.jobs.queued} queued · {data.jobs.failed} failed
              </div>
            </div>
          </div>

          <div className="split">
            <div className="card card-pad">
              <h2 style={{ fontSize: 16, margin: '0 0 16px' }}>Orders by Status</h2>
              <div style={{ display: 'grid', gap: 12 }}>
                {['pending', 'paid', 'shipped', 'delivered', 'failed', 'cancelled'].map((state) => {
                  const count = data.orders_by_state[state] ?? 0;
                  const pct = data.total_orders > 0 ? Math.round((count / data.total_orders) * 100) : 0;
                  return (
                    <div key={state} style={{ display: 'grid', gap: 4 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                        <span style={{ textTransform: 'capitalize', fontWeight: 500 }}>{state}</span>
                        <span className="tabular" style={{ color: 'var(--ink-muted)' }}>
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div style={{ height: 8, background: 'var(--surface-alt)', borderRadius: 99, overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${pct}%`,
                            height: '100%',
                            background:
                              state === 'paid' || state === 'delivered'
                                ? 'var(--accent)'
                                : state === 'shipped'
                                  ? 'var(--info)'
                                  : state === 'pending'
                                    ? 'var(--amber)'
                                    : 'var(--danger)',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="card table-wrap">
              <div
                style={{
                  padding: '14px 18px',
                  borderBottom: '1px solid var(--border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span style={{ fontWeight: 600 }}>Recent Activity</span>
                <Link to="/admin/activity" style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 500 }}>
                  View all
                </Link>
              </div>
              <table className="table">
                <tbody>
                  {data.recent_activity.map((ev) => (
                    <tr key={ev.id}>
                      <td>
                        <div style={{ fontSize: 13, fontWeight: 500 }}>{ev.action}</div>
                        <div className="mono" style={{ fontSize: 11, color: 'var(--ink-subtle)' }}>
                          {ev.actor_alias} · {formatDate(ev.at)}
                        </div>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <span
                          className={`badge ${
                            ev.outcome === 'success' || ev.outcome === 'completed' || ev.outcome === 'accepted'
                              ? 'badge-success'
                              : ev.outcome === 'denied' || ev.outcome === 'failure' || ev.outcome === 'failed'
                                ? 'badge-danger'
                                : 'badge-warning'
                          }`}
                        >
                          {ev.outcome}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {data.recent_activity.length === 0 && (
                    <tr>
                      <td style={{ color: 'var(--ink-muted)', fontSize: 13 }}>No activity yet.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
