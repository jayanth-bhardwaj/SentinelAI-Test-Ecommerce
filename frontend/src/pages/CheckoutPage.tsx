import { AlertCircle, CheckCircle2, CreditCard, Lock, RefreshCw, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError, api } from '../api';
import { useStore } from '../context/StoreContext';
import type { Order } from '../types';
import { formatMoney, generateKey } from '../utils';

type SandboxOutcome = 'success' | 'decline' | 'transient_error';

export function CheckoutPage() {
  const { user, cart, refreshCart, notify } = useStore();
  const navigate = useNavigate();

  const [shippingName, setShippingName] = useState(user?.full_name || '');
  const [shippingAddress, setShippingAddress] = useState('');
  const [shippingCity, setShippingCity] = useState('');
  const [shippingPostal, setShippingPostal] = useState('');
  const [shippingCountry, setShippingCountry] = useState('India');
  const [outcome, setOutcome] = useState<SandboxOutcome>('success');
  const [cardLast4, setCardLast4] = useState('4242');

  const [idempotencyKey] = useState(() => generateKey('chk'));
  const [pendingOrder, setPendingOrder] = useState<Order | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ message: string; retryable: boolean; traceId?: string | null } | null>(null);

  if (!user) {
    return (
      <div className="container" style={{ paddingTop: 56, maxWidth: 480, textAlign: 'center' }}>
        <div className="card card-pad">
          <h1 className="serif" style={{ marginTop: 0, fontWeight: 400 }}>Sign in to check out</h1>
          <Link to="/login" state={{ from: '/checkout' }} className="btn btn-dark">Sign in</Link>
        </div>
      </div>
    );
  }

  if (!pendingOrder && cart.items.length === 0) {
    return (
      <div className="container" style={{ paddingTop: 56, maxWidth: 480, textAlign: 'center' }}>
        <div className="card card-pad">
          <h1 className="serif" style={{ marginTop: 0, fontWeight: 400 }}>Nothing to check out</h1>
          <p style={{ color: 'var(--ink-muted)', fontSize: 14 }}>Your cart is currently empty.</p>
          <Link to="/" className="btn btn-primary">Return to catalog</Link>
        </div>
      </div>
    );
  }

  const processPayment = async (order: Order, selectedOutcome: SandboxOutcome) => {
    setSubmitting(true);
    setError(null);
    try {
      const paidOrder = await api.payOrder(order.id, {
        outcome: selectedOutcome,
        payment_method: 'sandbox_card',
        card_last4: cardLast4.replace(/\D/g, '').padStart(4, '0').slice(-4),
      });
      notify(`Order #${paidOrder.id} confirmed!`, 'success');
      navigate(`/orders/${paidOrder.id}`, { state: { justPaid: true } });
    } catch (err) {
      if (err instanceof ApiError) {
        setError({
          message: err.message,
          retryable: err.retryable,
          traceId: err.traceId,
        });
      } else {
        setError({ message: 'Payment request failed. You can safely retry.', retryable: true });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (pendingOrder) {
      await processPayment(pendingOrder, outcome);
      return;
    }

    setSubmitting(true);
    try {
      const created = await api.checkout(
        {
          shipping_name: shippingName,
          shipping_address: shippingAddress,
          shipping_city: shippingCity,
          shipping_postal: shippingPostal,
          shipping_country: shippingCountry,
        },
        idempotencyKey
      );
      setPendingOrder(created);
      await refreshCart();
      await processPayment(created, outcome);
    } catch (err) {
      setSubmitting(false);
      if (err instanceof ApiError) {
        setError({ message: err.message, retryable: err.retryable, traceId: err.traceId });
      } else {
        setError({ message: 'Checkout failed. Please retry.', retryable: true });
      }
    }
  };

  const summaryItems = pendingOrder
    ? (pendingOrder.items ?? []).map((i) => ({
        key: i.product_id,
        name: i.name,
        qty: i.quantity,
        total: i.line_total_minor ?? i.unit_price_minor * i.quantity,
        currency: pendingOrder.currency,
      }))
    : cart.items.map((i) => ({
        key: i.product_id,
        name: i.name,
        qty: i.quantity,
        total: i.line_total_minor,
        currency: i.currency,
      }));

  const summaryTotal = pendingOrder ? pendingOrder.total_minor : cart.total_minor;
  const summaryCurrency = pendingOrder ? pendingOrder.currency : cart.currency;

  return (
    <div className="container" style={{ paddingTop: 32 }}>
      <h1 className="serif" style={{ fontSize: 34, margin: '0 0 8px', fontWeight: 400 }}>
        Checkout
      </h1>
      <p style={{ color: 'var(--ink-muted)', marginTop: 0, marginBottom: 24, fontSize: 14 }}>
        Protected by idempotency key <code className="mono" style={{ fontSize: 12 }}>{idempotencyKey}</code>
      </p>

      <div className="split">
        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 20 }}>
          {error && (
            <div className="alert alert-danger" style={{ flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <div style={{ fontWeight: 600 }}>Payment or checkout error</div>
                  <div>{error.message}</div>
                  {error.traceId && (
                    <div className="mono" style={{ fontSize: 11, marginTop: 4, opacity: 0.8 }}>
                      Trace ID: {error.traceId}
                    </div>
                  )}
                </div>
              </div>
              {pendingOrder && error.retryable && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={submitting}
                    onClick={() => processPayment(pendingOrder, 'success')}
                  >
                    <RefreshCw size={14} /> Retry with Success Scenario
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={submitting}
                    onClick={() => processPayment(pendingOrder, outcome)}
                  >
                    Retry Selected Scenario
                  </button>
                  <Link to={`/orders/${pendingOrder.id}`} className="btn btn-ghost btn-sm">
                    View Order #{pendingOrder.id}
                  </Link>
                </div>
              )}
            </div>
          )}

          {pendingOrder && (
            <div className="alert alert-info">
              <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>Order #{pendingOrder.id} created &amp; stock reserved.</strong> Complete payment below — retrying will not create duplicate orders.
              </div>
            </div>
          )}

          <div className="card card-pad">
            <h2 style={{ fontSize: 17, margin: '0 0 16px' }}>1. Shipping Details</h2>
            <div style={{ display: 'grid', gap: 14 }}>
              <div className="field">
                <label className="label" htmlFor="ship-name">Full name</label>
                <input
                  id="ship-name"
                  className="input"
                  required
                  disabled={Boolean(pendingOrder)}
                  value={shippingName}
                  onChange={(e) => setShippingName(e.target.value)}
                  placeholder="Aarav Sharma"
                />
              </div>
              <div className="field">
                <label className="label" htmlFor="ship-addr">Street address</label>
                <input
                  id="ship-addr"
                  className="input"
                  required
                  disabled={Boolean(pendingOrder)}
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  placeholder="42 Residency Road, Apt 4B"
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="field">
                  <label className="label" htmlFor="ship-city">City</label>
                  <input
                    id="ship-city"
                    className="input"
                    required
                    disabled={Boolean(pendingOrder)}
                    value={shippingCity}
                    onChange={(e) => setShippingCity(e.target.value)}
                    placeholder="Bengaluru"
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="ship-postal">Postal code</label>
                  <input
                    id="ship-postal"
                    className="input"
                    required
                    disabled={Boolean(pendingOrder)}
                    value={shippingPostal}
                    onChange={(e) => setShippingPostal(e.target.value)}
                    placeholder="560025"
                  />
                </div>
              </div>
              <div className="field">
                <label className="label" htmlFor="ship-country">Country</label>
                <input
                  id="ship-country"
                  className="input"
                  required
                  disabled={Boolean(pendingOrder)}
                  value={shippingCountry}
                  onChange={(e) => setShippingCountry(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="card card-pad">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h2 style={{ fontSize: 17, margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                <CreditCard size={18} /> 2. Payment Sandbox
              </h2>
              <span className="badge badge-info">Test Mode</span>
            </div>

            <p style={{ fontSize: 13, color: 'var(--ink-muted)', marginTop: 0, marginBottom: 14 }}>
              Select a sandbox outcome to verify transaction handling, stock release, and retry recovery:
            </p>

            <div style={{ display: 'grid', gap: 8, marginBottom: 16 }}>
              {(
                [
                  { id: 'success', title: 'Approve payment (Success)', desc: 'Captures order, decrements reserved stock, queues receipt email.' },
                  { id: 'decline', title: 'Simulate declined card (402)', desc: 'Records failed payment attempt and keeps stock reserved for retry.' },
                  { id: 'transient_error', title: 'Simulate gateway timeout (502)', desc: 'Shows error handling and safe retry without duplicating the order.' },
                ] as const
              ).map((opt) => (
                <label
                  key={opt.id}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    padding: 12,
                    borderRadius: 8,
                    border: `1px solid ${outcome === opt.id ? 'var(--accent)' : 'var(--border)'}`,
                    background: outcome === opt.id ? 'var(--accent-soft)' : 'var(--surface)',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="radio"
                    name="sandbox_outcome"
                    checked={outcome === opt.id}
                    onChange={() => setOutcome(opt.id)}
                    style={{ marginTop: 3, accentColor: 'var(--accent)' }}
                  />
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>{opt.title}</div>
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{opt.desc}</div>
                  </div>
                </label>
              ))}
            </div>

            <div className="field" style={{ maxWidth: 200 }}>
              <label className="label" htmlFor="card-last4">Mock card last 4 digits</label>
              <input
                id="card-last4"
                className="input mono"
                maxLength={4}
                value={cardLast4}
                onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
              />
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-lg" disabled={submitting}>
            <Lock size={16} />
            {submitting
              ? 'Processing...'
              : pendingOrder
                ? `Retry Payment — ${formatMoney(summaryTotal, summaryCurrency)}`
                : `Reserve Stock & Pay ${formatMoney(summaryTotal, summaryCurrency)}`}
          </button>
        </form>

        <aside className="card card-pad" style={{ position: 'sticky', top: 90 }}>
          <h2 style={{ fontSize: 17, margin: '0 0 14px' }}>Summary</h2>
          <div style={{ display: 'grid', gap: 10 }}>
            {summaryItems.map((it) => (
              <div key={it.key} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
                <span style={{ color: 'var(--ink-muted)' }}>
                  {it.name} × {it.qty}
                </span>
                <span className="tabular" style={{ fontWeight: 500 }}>
                  {formatMoney(it.total, it.currency)}
                </span>
              </div>
            ))}
            <div
              style={{
                borderTop: '1px solid var(--border)',
                marginTop: 6,
                paddingTop: 12,
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 17,
                fontWeight: 700,
              }}
            >
              <span>Total</span>
              <span className="tabular">{formatMoney(summaryTotal, summaryCurrency)}</span>
            </div>
          </div>
          <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border)', fontSize: 12, color: 'var(--ink-muted)', display: 'flex', gap: 8 }}>
            <ShieldCheck size={16} color="var(--accent)" style={{ flexShrink: 0 }} />
            <span>No real card is charged. All payments run against the built-in sandbox ledger.</span>
          </div>
        </aside>
      </div>
    </div>
  );
}
