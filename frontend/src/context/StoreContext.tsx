import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { ApiError, api } from '../api';
import type { Cart, User } from '../types';

interface Toast {
  id: number;
  message: string;
  kind: 'info' | 'success' | 'error';
}

interface StoreContextValue {
  user: User | null;
  authLoading: boolean;
  cart: Cart;
  refreshUser: () => Promise<void>;
  refreshCart: () => Promise<void>;
  login: (email: string, password: string) => Promise<User>;
  register: (email: string, password: string, full_name?: string) => Promise<void>;
  logout: () => Promise<void>;
  addToCart: (productId: number, quantity?: number) => Promise<boolean>;
  notify: (message: string, kind?: 'info' | 'success' | 'error') => void;
}

const EMPTY_CART: Cart = {
  items: [],
  item_count: 0,
  total_minor: 0,
  currency: 'INR',
  has_stock_issue: false,
};

const StoreContext = createContext<StoreContextValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [cart, setCart] = useState<Cart>(EMPTY_CART);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const notify = useCallback((message: string, kind: 'info' | 'success' | 'error' = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, message, kind }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const refreshCart = useCallback(async () => {
    try {
      const data = await api.getCart();
      setCart(data);
    } catch {
      setCart(EMPTY_CART);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    setAuthLoading(true);
    try {
      const me = await api.me();
      setUser(me);
      await refreshCart();
    } catch {
      setUser(null);
      setCart(EMPTY_CART);
    } finally {
      setAuthLoading(false);
    }
  }, [refreshCart]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = useCallback(
    async (email: string, password: string) => {
      const me = await api.login({ email, password });
      setUser(me);
      await refreshCart();
      notify(`Welcome back${me.full_name ? `, ${me.full_name}` : ''}`, 'success');
      return me;
    },
    [notify, refreshCart]
  );

  const register = useCallback(async (email: string, password: string, full_name?: string) => {
    await api.register({ email, password, full_name });
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setUser(null);
      setCart(EMPTY_CART);
      notify('Signed out', 'info');
    }
  }, [notify]);

  const addToCart = useCallback(
    async (productId: number, quantity = 1): Promise<boolean> => {
      if (!user) {
        notify('Please sign in to add items to your cart.', 'info');
        return false;
      }
      try {
        const updated = await api.addToCart(productId, quantity);
        setCart(updated);
        notify('Added to cart', 'success');
        return true;
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Could not update cart';
        notify(msg, 'error');
        return false;
      }
    },
    [notify, user]
  );

  return (
    <StoreContext.Provider
      value={{
        user,
        authLoading,
        cart,
        refreshUser,
        refreshCart,
        login,
        register,
        logout,
        addToCart,
        notify,
      }}
    >
      {children}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.message}
          </div>
        ))}
      </div>
    </StoreContext.Provider>
  );
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
