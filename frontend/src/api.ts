import type {
  AuditEvent,
  Cart,
  DashboardData,
  Job,
  Order,
  Payment,
  Product,
  ProductListResponse,
  ReconciliationReport,
  User,
} from './types';

const API_BASE = import.meta.env.VITE_API_BASE ?? '/api';

export class ApiError extends Error {
  status: number;
  retryable: boolean;
  traceId: string | null;
  payload: unknown;

  constructor(
    message: string,
    status: number,
    options?: { retryable?: boolean; traceId?: string | null; payload?: unknown }
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.retryable = options?.retryable ?? status >= 500;
    this.traceId = options?.traceId ?? null;
    this.payload = options?.payload;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiError('Network error. Check your connection and retry.', 0, { retryable: true });
  }

  const traceId = response.headers.get('X-Trace-ID');
  if (response.status === 204) {
    return undefined as T;
  }

  let data: Record<string, unknown> | null = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { detail: text };
    }
  }

  if (!response.ok) {
    const detail =
      typeof data?.detail === 'string'
        ? data.detail
        : Array.isArray(data?.detail)
          ? data.detail.map((d: { msg?: string }) => d.msg || 'Validation error').join(', ')
          : `Request failed (${response.status})`;
    throw new ApiError(detail, response.status, {
      retryable: Boolean(data?.retryable ?? response.status >= 500),
      traceId,
      payload: data,
    });
  }

  return data as unknown as T;
}

export const api = {
  // Auth
  me: () => request<User>('/auth/me'),
  register: (body: { email: string; password: string; full_name?: string }) =>
    request<User>('/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  login: (body: { email: string; password: string }) =>
    request<User>('/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  logout: () => request<void>('/auth/logout', { method: 'POST' }),

  // Catalog
  listProducts: (params: {
    q?: string;
    category?: string;
    in_stock?: boolean;
    sort?: string;
    limit?: number;
    offset?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params.q) sp.set('q', params.q);
    if (params.category) sp.set('category', params.category);
    if (params.in_stock) sp.set('in_stock', 'true');
    if (params.sort) sp.set('sort', params.sort);
    if (params.limit) sp.set('limit', String(params.limit));
    if (params.offset) sp.set('offset', String(params.offset));
    const qs = sp.toString();
    return request<ProductListResponse>(`/products${qs ? `?${qs}` : ''}`);
  },
  getProduct: (id: number) => request<Product>(`/products/${id}`),

  // Cart
  getCart: () => request<Cart>('/cart'),
  addToCart: (product_id: number, quantity = 1) =>
    request<Cart>('/cart/items', { method: 'POST', body: JSON.stringify({ product_id, quantity }) }),
  updateCartItem: (product_id: number, quantity: number) =>
    request<Cart>(`/cart/items/${product_id}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    }),
  removeCartItem: (product_id: number) =>
    request<Cart>(`/cart/items/${product_id}`, { method: 'DELETE' }),
  clearCart: () => request<Cart>('/cart', { method: 'DELETE' }),

  // Orders & Sandbox Payment
  checkout: (
    body: {
      shipping_name: string;
      shipping_address: string;
      shipping_city: string;
      shipping_postal: string;
      shipping_country: string;
    },
    idempotencyKey: string
  ) =>
    request<Order>('/orders/checkout', {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(body),
    }),
  payOrder: (
    orderId: number,
    body: { outcome: 'success' | 'decline' | 'transient_error'; payment_method?: string; card_last4?: string },
    idempotencyKey?: string
  ) =>
    request<Order>(`/orders/${orderId}/pay`, {
      method: 'POST',
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
      body: JSON.stringify(body),
    }),
  cancelOrder: (orderId: number) => request<Order>(`/orders/${orderId}/cancel`, { method: 'POST' }),
  listOrders: () => request<Order[]>('/orders'),
  getOrder: (orderId: number) => request<Order>(`/orders/${orderId}`),

  // Admin
  adminDashboard: () => request<DashboardData>('/admin/dashboard'),
  adminReconciliation: () => request<ReconciliationReport>('/admin/reconciliation'),
  adminListProducts: () => request<Product[]>('/admin/products'),
  adminCreateProduct: (body: {
    sku: string;
    name: string;
    description: string;
    category: string;
    image_url?: string | null;
    price_minor: number;
    currency: string;
    available: number;
    is_active: boolean;
  }) => request<Product>('/admin/products', { method: 'POST', body: JSON.stringify(body) }),
  adminUpdateProduct: (
    id: number,
    body: Partial<Pick<Product, 'name' | 'description' | 'category' | 'image_url' | 'price_minor' | 'is_active'>>
  ) => request<Product>(`/admin/products/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  adminAdjustInventory: (id: number, delta: number, reason: string) =>
    request<Product>(`/admin/products/${id}/inventory`, {
      method: 'POST',
      body: JSON.stringify({ delta, reason }),
    }),
  adminListOrders: (state?: string) =>
    request<Order[]>(`/admin/orders${state ? `?state=${encodeURIComponent(state)}` : ''}`),
  adminGetOrder: (id: number) => request<Order>(`/admin/orders/${id}`),
  adminUpdateOrderStatus: (id: number, state: 'shipped' | 'delivered' | 'cancelled', tracking_number?: string) =>
    request<Order>(`/admin/orders/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ state, tracking_number }),
    }),
  adminListPayments: () => request<Payment[]>('/admin/payments'),
  adminListUsers: () => request<User[]>('/admin/users'),
  adminUpdateUser: (id: number, body: { role?: 'customer' | 'admin'; is_active?: boolean }) =>
    request<User>(`/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  adminListAudit: (params?: { action?: string; outcome?: string }) => {
    const sp = new URLSearchParams();
    if (params?.action) sp.set('action', params.action);
    if (params?.outcome) sp.set('outcome', params.outcome);
    const qs = sp.toString();
    return request<AuditEvent[]>(`/admin/audit${qs ? `?${qs}` : ''}`);
  },
  adminListJobs: () => request<Job[]>('/admin/jobs'),
  adminRetryJob: (id: number) => request<{ id: number; state: string }>(`/admin/jobs/${id}/retry`, { method: 'POST' }),
};
