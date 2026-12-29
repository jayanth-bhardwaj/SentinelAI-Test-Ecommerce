import { AlertCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ApiError } from '../api';
import { useStore } from '../context/StoreContext';

export function LoginPage() {
  const { login } = useStore();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const user = await login(email, password);
      navigate(user.role === 'admin' && from === '/' ? '/admin' : from, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container auth-wrap">
      <div className="card card-pad" style={{ padding: 30 }}>
        <h1 className="serif" style={{ fontSize: 32, margin: '0 0 6px', fontWeight: 400 }}>
          Sign in
        </h1>
        <p style={{ fontSize: 14, color: 'var(--ink-muted)', marginTop: 0, marginBottom: 22 }}>
          Access your orders, saved cart, or the admin console.
        </p>

        {error && (
          <div className="alert alert-danger" style={{ marginBottom: 16 }}>
            <AlertCircle size={18} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 14 }}>
          <div className="field">
            <label className="label" htmlFor="login-email">Email</label>
            <input
              id="login-email"
              type="email"
              className="input"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="login-pass">Password</label>
            <input
              id="login-pass"
              type="password"
              className="input"
              required
              minLength={8}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>
          <button type="submit" className="btn btn-primary btn-lg" disabled={busy} style={{ marginTop: 6 }}>
            {busy ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <p style={{ fontSize: 13, color: 'var(--ink-muted)', marginTop: 20, marginBottom: 0, textAlign: 'center' }}>
          New here? <Link to="/register" style={{ color: 'var(--accent)', fontWeight: 600 }}>Create an account</Link>
        </p>

        <div style={{ marginTop: 20, paddingTop: 14, borderTop: '1px solid var(--border)', fontSize: 12, color: 'var(--ink-subtle)' }}>
          <div><strong>Demo Admin (after seed):</strong> <span className="mono">admin@staging.local</span> / <span className="mono">admin-pass-1234</span></div>
          <div><strong>Demo Customer:</strong> <span className="mono">customer@staging.local</span> / <span className="mono">customer-pass-1234</span></div>
        </div>
      </div>
    </div>
  );
}

export function RegisterPage() {
  const { register, login } = useStore();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await register(email, password, fullName || undefined);
      await login(email, password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Registration failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container auth-wrap">
      <div className="card card-pad" style={{ padding: 30 }}>
        <h1 className="serif" style={{ fontSize: 32, margin: '0 0 6px', fontWeight: 400 }}>
          Create account
        </h1>
        <p style={{ fontSize: 14, color: 'var(--ink-muted)', marginTop: 0, marginBottom: 22 }}>
          Register with a secure Argon2-hashed session account.
        </p>

        {error && (
          <div className="alert alert-danger" style={{ marginBottom: 16 }}>
            <AlertCircle size={18} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 14 }}>
          <div className="field">
            <label className="label" htmlFor="reg-name">Full name</label>
            <input
              id="reg-name"
              className="input"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Aarav Sharma"
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="reg-email">Email</label>
            <input
              id="reg-email"
              type="email"
              className="input"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="reg-pass">Password (min 8 characters)</label>
            <input
              id="reg-pass"
              type="password"
              className="input"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Choose a strong password"
            />
          </div>
          <button type="submit" className="btn btn-primary btn-lg" disabled={busy} style={{ marginTop: 6 }}>
            {busy ? 'Creating account...' : 'Create account'}
          </button>
        </form>

        <p style={{ fontSize: 13, color: 'var(--ink-muted)', marginTop: 20, marginBottom: 0, textAlign: 'center' }}>
          Already have an account? <Link to="/login" style={{ color: 'var(--accent)', fontWeight: 600 }}>Sign in</Link>
        </p>
      </div>
    </div>
  );
}
