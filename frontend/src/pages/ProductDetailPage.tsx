import { AlertCircle, ArrowLeft, CheckCircle2, RefreshCw, ShieldCheck, ShoppingBag, Truck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError, api } from '../api';
import { ProductVisual } from '../components/ProductVisual';
import { useStore } from '../context/StoreContext';
import type { Product } from '../types';
import { formatMoney } from '../utils';

export function ProductDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, addToCart } = useStore();

  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getProduct(Number(id));
      setProduct(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Product could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async () => {
    if (!product) return;
    if (!user) {
      navigate('/login', { state: { from: `/products/${product.id}` } });
      return;
    }
    setSubmitting(true);
    const ok = await addToCart(product.id, quantity);
    setSubmitting(false);
    if (ok) {
      navigate('/cart');
    }
  };

  if (loading) {
    return (
      <div className="container" style={{ paddingTop: 32 }}>
        <div className="card" style={{ height: 420, background: 'var(--surface-alt)' }} />
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="container" style={{ paddingTop: 40 }}>
        <div className="alert alert-danger" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <AlertCircle size={18} />
            <span>{error ?? 'Product not found.'}</span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={load}>
              <RefreshCw size={14} /> Retry
            </button>
            <Link to="/" className="btn btn-dark btn-sm">Back to catalog</Link>
          </div>
        </div>
      </div>
    );
  }

  const isOut = product.available <= 0;

  return (
    <div className="container" style={{ paddingTop: 28 }}>
      <Link to="/" className="nav-link" style={{ marginBottom: 20, paddingLeft: 0 }}>
        <ArrowLeft size={16} /> Back to catalog
      </Link>

      <div className="detail-split">
        <div className="card" style={{ overflow: 'hidden' }}>
          <div style={{ aspectRatio: '4 / 3', background: 'var(--surface-alt)' }}>
            <ProductVisual
              name={product.name}
              sku={product.sku}
              category={product.category}
              imageUrl={product.image_url}
            />
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="badge badge-neutral">{product.category}</span>
            <span className="mono" style={{ fontSize: 12, color: 'var(--ink-subtle)' }}>
              SKU: {product.sku}
            </span>
          </div>

          <h1 className="serif" style={{ fontSize: 38, lineHeight: 1.12, margin: 0, fontWeight: 400 }}>
            {product.name}
          </h1>

          <div className="price" style={{ fontSize: 28 }}>
            {formatMoney(product.price_minor, product.currency)}
          </div>

          <p style={{ color: 'var(--ink-muted)', fontSize: 15, margin: 0 }}>
            {product.description || 'Designed for quiet durability and daily utility.'}
          </p>

          <div className="card card-pad" style={{ background: 'var(--bg)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <span style={{ fontSize: 13, fontWeight: 500 }}>Live Inventory</span>
              <span className={`badge ${isOut ? 'badge-danger' : product.available <= 5 ? 'badge-warning' : 'badge-success'}`}>
                {isOut ? 'Currently out of stock' : `${product.available} unit${product.available === 1 ? '' : 's'} available`}
              </span>
            </div>

            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', border: '1px solid var(--border-strong)', borderRadius: 8, background: '#fff' }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={isOut || quantity <= 1}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                >
                  −
                </button>
                <span className="tabular" style={{ width: 34, textAlign: 'center', fontWeight: 600 }}>
                  {isOut ? 0 : quantity}
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={isOut || quantity >= product.available}
                  onClick={() => setQuantity((q) => Math.min(product.available, q + 1))}
                >
                  +
                </button>
              </div>

              <button
                type="button"
                className="btn btn-primary btn-lg"
                style={{ flex: 1 }}
                disabled={isOut || submitting}
                onClick={handleAdd}
              >
                <ShoppingBag size={18} />
                {isOut ? 'Out of stock' : submitting ? 'Adding...' : 'Add to cart'}
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gap: 10, paddingTop: 6, fontSize: 13, color: 'var(--ink-muted)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <ShieldCheck size={16} color="var(--accent)" />
              <span>Stock is atomically reserved for 15 minutes during checkout.</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <CheckCircle2 size={16} color="var(--accent)" />
              <span>Idempotent payment retries prevent duplicate charges and orders.</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Truck size={16} color="var(--accent)" />
              <span>Instant order confirmation receipt via background email worker.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
