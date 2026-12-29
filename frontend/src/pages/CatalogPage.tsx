import { AlertCircle, ArrowRight, Check, RefreshCw, Search, ShoppingBag } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError, api } from '../api';
import { ProductVisual } from '../components/ProductVisual';
import { useStore } from '../context/StoreContext';
import type { Product } from '../types';
import { formatMoney } from '../utils';

export function CatalogPage() {
  const { user, addToCart } = useStore();
  const navigate = useNavigate();

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [inStock, setInStock] = useState(false);
  const [sort, setSort] = useState('newest');
  const [addedId, setAddedId] = useState<number | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setQ(searchInput.trim()), 240);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.listProducts({
        q: q || undefined,
        category: category || undefined,
        in_stock: inStock || undefined,
        sort,
        limit: 48,
      });
      setProducts(data.items);
      setCategories(data.categories);
      setTotal(data.total);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load products.');
    } finally {
      setLoading(false);
    }
  }, [category, inStock, q, sort]);

  useEffect(() => {
    load();
  }, [load]);

  const handleQuickAdd = async (product: Product) => {
    if (!user) {
      navigate('/login');
      return;
    }
    const ok = await addToCart(product.id, 1);
    if (ok) {
      setAddedId(product.id);
      window.setTimeout(() => setAddedId((cur) => (cur === product.id ? null : cur)), 1400);
    }
  };

  return (
    <div className="container">
      <section className="hero">
        <div>
          <div className="hero-eyebrow">Staging Collection</div>
          <h1 className="hero-title">Thoughtful tools for focused work &amp; calm spaces.</h1>
          <p className="hero-sub">
            Genuine database-backed inventory, atomic stock reservations, duplicate-order protection, and a full sandbox payment flow.
          </p>
        </div>
        <div className="badge badge-success" style={{ padding: '6px 12px', fontSize: 13 }}>
          <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--accent)' }} />
          {total} product{total === 1 ? '' : 's'} available in catalog
        </div>
      </section>

      <div className="toolbar">
        <div className="search-wrap">
          <Search size={16} className="search-icon" />
          <input
            type="search"
            className="input"
            placeholder="Search by name, SKU, or description..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            aria-label="Search products"
          />
        </div>

        <label
          className="btn btn-outline"
          style={{ gap: 8, cursor: 'pointer', fontWeight: 500 }}
        >
          <input
            type="checkbox"
            checked={inStock}
            onChange={(e) => setInStock(e.target.checked)}
            style={{ accentColor: 'var(--accent)' }}
          />
          In stock only
        </label>

        <select
          className="select"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          aria-label="Sort products"
        >
          <option value="newest">Sort: Newest</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          <option value="name">Name: A to Z</option>
        </select>
      </div>

      {categories.length > 0 && (
        <div className="chip-row" role="group" aria-label="Filter by category">
          <button
            type="button"
            className={`chip${category === '' ? ' active' : ''}`}
            onClick={() => setCategory('')}
          >
            All Categories
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`chip${category === cat ? ' active' : ''}`}
              onClick={() => setCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div className="alert alert-danger" style={{ marginBottom: 20, justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={load}>
            <RefreshCw size={14} /> Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="product-grid">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="card" style={{ height: 340, background: 'var(--surface-alt)', opacity: 0.7 }} />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="card card-pad" style={{ textAlign: 'center', padding: '56px 24px' }}>
          <p style={{ fontSize: 16, fontWeight: 600, margin: '0 0 6px' }}>No matching products found</p>
          <p style={{ color: 'var(--ink-muted)', margin: '0 0 18px', fontSize: 14 }}>
            Try clearing your search or selecting another category.
          </p>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              setSearchInput('');
              setCategory('');
              setInStock(false);
            }}
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="product-grid">
          {products.map((p) => {
            const isOut = p.available <= 0;
            const isLow = p.available > 0 && p.available <= 5;
            return (
              <article key={p.id} className="card product-card">
                <Link to={`/products/${p.id}`} className="product-media">
                  <ProductVisual name={p.name} sku={p.sku} category={p.category} imageUrl={p.image_url} />
                </Link>
                <div className="product-body">
                  <div className="product-meta">
                    <span>{p.category}</span>
                    <span
                      className={`badge ${isOut ? 'badge-danger' : isLow ? 'badge-warning' : 'badge-success'}`}
                    >
                      {isOut ? 'Out of stock' : isLow ? `Only ${p.available} left` : 'In stock'}
                    </span>
                  </div>
                  <Link to={`/products/${p.id}`}>
                    <h2 className="product-name">{p.name}</h2>
                  </Link>
                  <p className="product-desc">{p.description || 'Crafted for everyday durability.'}</p>
                  <div className="product-foot">
                    <span className="price">{formatMoney(p.price_minor, p.currency)}</span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <Link to={`/products/${p.id}`} className="btn btn-ghost btn-sm" title="View details">
                        <ArrowRight size={15} />
                      </Link>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={isOut}
                        onClick={() => handleQuickAdd(p)}
                      >
                        {addedId === p.id ? <Check size={14} /> : <ShoppingBag size={14} />}
                        {isOut ? 'Sold out' : addedId === p.id ? 'Added' : 'Add'}
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
