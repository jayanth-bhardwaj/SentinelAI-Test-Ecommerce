import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '../../api';
import { JobStateBadge } from '../../components/StatusBadge';
import { useStore } from '../../context/StoreContext';
import type { AuditEvent, Job } from '../../types';
import { formatDate } from '../../utils';

export function AdminActivityPage() {
  const { notify } = useStore();
  const [tab, setTab] = useState<'audit' | 'jobs'>('audit');
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);

  const load = useCallback(async () => {
    try {
      const [ev, jb] = await Promise.all([api.adminListAudit(), api.adminListJobs()]);
      setEvents(ev);
      setJobs(jb);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Unable to load activity', 'error');
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const retryJob = async (id: number) => {
    try {
      await api.adminRetryJob(id);
      notify(`Job #${id} re-queued`, 'success');
      await load();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Retry failed', 'error');
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h1 className="serif" style={{ fontSize: 32, margin: 0, fontWeight: 400 }}>Activity &amp; Worker Jobs</h1>
          <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--ink-muted)' }}>
            Immutable audit trail with request trace IDs and background notification queue.
          </p>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={load}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      <div className="chip-row">
        <button type="button" className={`chip${tab === 'audit' ? ' active' : ''}`} onClick={() => setTab('audit')}>
          Audit History ({events.length})
        </button>
        <button type="button" className={`chip${tab === 'jobs' ? ' active' : ''}`} onClick={() => setTab('jobs')}>
          Background Jobs ({jobs.length})
        </button>
      </div>

      {tab === 'audit' ? (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Outcome</th>
                <th>Details</th>
                <th>Trace ID</th>
              </tr>
            </thead>
            <tbody>
              {events.map((ev) => (
                <tr key={ev.id}>
                  <td style={{ fontSize: 12, color: 'var(--ink-muted)', whiteSpace: 'nowrap' }}>{formatDate(ev.at)}</td>
                  <td className="mono" style={{ fontSize: 12 }}>{ev.actor_alias}</td>
                  <td style={{ fontWeight: 500 }}>{ev.action}</td>
                  <td>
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
                  <td style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                    {ev.entity_type ? `${ev.entity_type}#${ev.entity_id ?? ''} ` : ''}
                    {ev.details || ''}
                  </td>
                  <td className="mono" style={{ fontSize: 11, color: 'var(--ink-subtle)' }}>
                    {ev.trace_id ? `${ev.trace_id.slice(0, 12)}…` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Job</th>
                <th>Order</th>
                <th>Type</th>
                <th>Status</th>
                <th style={{ textAlign: 'center' }}>Attempts</th>
                <th>Error</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {jobs.map((j) => (
                <tr key={j.id}>
                  <td className="mono">#{j.id}</td>
                  <td className="mono">#{j.order_id}</td>
                  <td>{j.type}</td>
                  <td><JobStateBadge state={j.state} /></td>
                  <td style={{ textAlign: 'center' }} className="tabular">{j.attempts}</td>
                  <td style={{ fontSize: 12, color: 'var(--danger)' }}>{j.last_error || '—'}</td>
                  <td style={{ textAlign: 'right' }}>
                    {j.state === 'failed' && (
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => retryJob(j.id)}>
                        <RefreshCw size={13} /> Retry
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {jobs.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: 'var(--ink-muted)', padding: 32 }}>
                    No background jobs queued yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
