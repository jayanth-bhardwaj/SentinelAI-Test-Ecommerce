import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '../../api';
import { useStore } from '../../context/StoreContext';
import type { User } from '../../types';
import { formatDate } from '../../utils';

export function AdminUsersPage() {
  const { user: currentUser, notify } = useStore();
  const [users, setUsers] = useState<User[]>([]);

  const load = useCallback(async () => {
    try {
      setUsers(await api.adminListUsers());
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Unable to load users', 'error');
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleRole = async (u: User) => {
    const nextRole = u.role === 'admin' ? 'customer' : 'admin';
    try {
      await api.adminUpdateUser(u.id, { role: nextRole });
      notify(`Updated ${u.email} to ${nextRole}`, 'success');
      await load();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Update failed', 'error');
    }
  };

  const toggleActive = async (u: User) => {
    try {
      await api.adminUpdateUser(u.id, { is_active: !u.is_active });
      notify(`${u.is_active ? 'Deactivated' : 'Activated'} ${u.email}`, 'info');
      await load();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Update failed', 'error');
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
        <div>
          <h1 className="serif" style={{ fontSize: 32, margin: 0, fontWeight: 400 }}>Users</h1>
          <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--ink-muted)' }}>
            Manage customer and administrator access permissions.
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
              <th>User</th>
              <th>Role</th>
              <th>Status</th>
              <th style={{ textAlign: 'center' }}>Orders</th>
              <th>Joined</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const isSelf = currentUser?.id === u.id;
              return (
                <tr key={u.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>
                      {u.full_name || '—'} {isSelf && <span className="badge badge-info">You</span>}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--ink-subtle)' }}>{u.email}</div>
                  </td>
                  <td>
                    <span className={`badge ${u.role === 'admin' ? 'badge-info' : 'badge-neutral'}`}>
                      {u.role}
                    </span>
                  </td>
                  <td>
                    <span className={`badge ${u.is_active ? 'badge-success' : 'badge-danger'}`}>
                      {u.is_active ? 'Active' : 'Disabled'}
                    </span>
                  </td>
                  <td style={{ textAlign: 'center' }} className="tabular">{u.order_count ?? 0}</td>
                  <td style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{formatDate(u.created_at)}</td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={isSelf}
                        onClick={() => toggleRole(u)}
                      >
                        Make {u.role === 'admin' ? 'Customer' : 'Admin'}
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${u.is_active ? 'btn-danger' : 'btn-primary'}`}
                        disabled={isSelf}
                        onClick={() => toggleActive(u)}
                      >
                        {u.is_active ? 'Disable' : 'Enable'}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
