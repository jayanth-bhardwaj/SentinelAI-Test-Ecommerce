import { Boxes, Edit3, Plus, RefreshCw, X } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiError, api } from '../../api';
import { useStore } from '../../context/StoreContext';
import type { Product } from '../../types';
import { formatMoney } from '../../utils';

export function AdminProductsPage() {
  const { notify } = useStore();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [stockTarget, setStockTarget] = useState<Product | null>(null);

  const [form, setForm] = useState({
    sku: '',
    name: '',
    description: '',
    category: 'Workspace',
    price_rupees: '1999',
    available: '10',
    image_url: '',
    is_active: true,
  });

  const [delta, setDelta] = useState('10');
  const [reason, setReason] = useState('Supplier restock');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.adminListProducts();
      setProducts(data);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Unable to load products', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      sku: '',
      name: '',
      description: '',
      category: 'Workspace',
      price_rupees: '1999',
      available: '10',
      image_url: '',
      is_active: true,
    });
    setShowCreate(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setForm({
      sku: p.sku,
      name: p.name,
      description: p.description,
      category: p.category,
      price_rupees: String(p.price_minor / 100),
      available: String(p.available),
      image_url: p.image_url || '',
      is_active: p.is_active,
    });
    setShowCreate(true);
  };

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const priceMinor = Math.round(Number(form.price_rupees) * 100);
    try {
      if (editing) {
        await api.adminUpdateProduct(editing.id, {
          name: form.name,
          description: form.description,
          category: form.category,
          image_url: form.image_url || null,
          price_minor: priceMinor,
          is_active: form.is_active,
        });
        notify(`Updated ${form.name}`, 'success');
      } else {
        await api.adminCreateProduct({
          sku: form.sku,
          name: form.name,
          description: form.description,
          category: form.category,
          image_url: form.image_url || null,
          price_minor: priceMinor,
          currency: 'INR',
          available: Number(form.available),
          is_active: form.is_active,
        });
        notify(`Created ${form.name}`, 'success');
      }
      setShowCreate(false);
      await load();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Save failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAdjustStock = async (e: FormEvent) => {
    e.preventDefault();
    if (!stockTarget) return;
    setBusy(true);
    try {
      await api.adminAdjustInventory(stockTarget.id, Number(delta), reason);
      notify(`Inventory adjusted for ${stockTarget.sku}`, 'success');
      setStockTarget(null);
      await load();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Adjustment failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h1 className="serif" style={{ fontSize: 32, margin: 0, fontWeight: 400 }}>Products &amp; Inventory</h1>
          <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--ink-muted)' }}>
            Manage catalog listings and audit-logged stock adjustments.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn btn-outline btn-sm" onClick={load} disabled={loading}>
            <RefreshCw size={14} /> Refresh
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
            <Plus size={14} /> New Product
          </button>
        </div>
      </div>

      <div className="card table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Product</th>
              <th>Category</th>
              <th style={{ textAlign: 'right' }}>Price</th>
              <th style={{ textAlign: 'center' }}>Available</th>
              <th style={{ textAlign: 'center' }}>Reserved</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id}>
                <td>
                  <div style={{ fontWeight: 600 }}>{p.name}</div>
                  <div className="mono" style={{ fontSize: 11, color: 'var(--ink-subtle)' }}>{p.sku}</div>
                </td>
                <td><span className="badge badge-neutral">{p.category}</span></td>
                <td className="tabular" style={{ textAlign: 'right', fontWeight: 600 }}>
                  {formatMoney(p.price_minor, p.currency)}
                </td>
                <td style={{ textAlign: 'center' }} className="tabular">
                  <span className={`badge ${p.available === 0 ? 'badge-danger' : p.available <= 5 ? 'badge-warning' : 'badge-success'}`}>
                    {p.available}
                  </span>
                </td>
                <td style={{ textAlign: 'center' }} className="tabular">
                  {p.reserved ?? 0}
                </td>
                <td>
                  <span className={`badge ${p.is_active ? 'badge-success' : 'badge-neutral'}`}>
                    {p.is_active ? 'Active' : 'Hidden'}
                  </span>
                </td>
                <td style={{ textAlign: 'right' }}>
                  <div style={{ display: 'inline-flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => {
                        setStockTarget(p);
                        setDelta('10');
                        setReason('Supplier restock');
                      }}
                    >
                      <Boxes size={13} /> Stock
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEdit(p)}>
                      <Edit3 size={14} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showCreate && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 style={{ margin: 0, fontSize: 20 }}>{editing ? 'Edit Product' : 'New Product'}</h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowCreate(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSaveProduct} style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="field">
                  <label className="label">SKU</label>
                  <input
                    className="input mono"
                    required
                    disabled={Boolean(editing)}
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    placeholder="LGT-NEW-01"
                  />
                </div>
                <div className="field">
                  <label className="label">Category</label>
                  <input
                    className="input"
                    required
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                  />
                </div>
              </div>
              <div className="field">
                <label className="label">Name</label>
                <input
                  className="input"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div className="field">
                <label className="label">Description</label>
                <textarea
                  className="textarea"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: editing ? '1fr' : '1fr 1fr', gap: 12 }}>
                <div className="field">
                  <label className="label">Price (INR)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    className="input"
                    required
                    value={form.price_rupees}
                    onChange={(e) => setForm({ ...form, price_rupees: e.target.value })}
                  />
                </div>
                {!editing && (
                  <div className="field">
                    <label className="label">Initial Available Stock</label>
                    <input
                      type="number"
                      min="0"
                      className="input"
                      required
                      value={form.available}
                      onChange={(e) => setForm({ ...form, available: e.target.value })}
                    />
                  </div>
                )}
              </div>
              <div className="field">
                <label className="label">Image URL (optional — uses built-in illustration if empty)</label>
                <input
                  className="input"
                  value={form.image_url}
                  onChange={(e) => setForm({ ...form, image_url: e.target.value })}
                  placeholder="https://..."
                />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                />
                Visible in storefront catalog
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                <button type="button" className="btn btn-outline" onClick={() => setShowCreate(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? 'Saving...' : editing ? 'Save Changes' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {stockTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal" style={{ maxWidth: 420 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h2 style={{ margin: 0, fontSize: 19 }}>Adjust Inventory</h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setStockTarget(null)}>
                <X size={16} />
              </button>
            </div>
            <p style={{ fontSize: 13, color: 'var(--ink-muted)', marginTop: 0 }}>
              <strong>{stockTarget.name}</strong> ({stockTarget.sku}) · Available: <strong>{stockTarget.available}</strong> · Reserved: <strong>{stockTarget.reserved ?? 0}</strong>
            </p>
            <form onSubmit={handleAdjustStock} style={{ display: 'grid', gap: 12 }}>
              <div className="field">
                <label className="label">Quantity delta (use negative to subtract)</label>
                <input
                  type="number"
                  className="input tabular"
                  required
                  value={delta}
                  onChange={(e) => setDelta(e.target.value)}
                />
              </div>
              <div className="field">
                <label className="label">Audit reason</label>
                <input
                  className="input"
                  required
                  minLength={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button type="button" className="btn btn-outline" onClick={() => setStockTarget(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? 'Applying...' : 'Apply Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
