export interface User {
  id: number;
  email: string;
  full_name: string | null;
  role: 'customer' | 'admin';
  is_active: boolean;
  created_at?: string;
  order_count?: number;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  description: string;
  category: string;
  image_url: string | null;
  price_minor: number;
  currency: string;
  available: number;
  reserved?: number;
  total_stock?: number;
  in_stock?: boolean;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface ProductListResponse {
  items: Product[];
  total: number;
  limit: number;
  offset: number;
  categories: string[];
}

export interface CartItem {
  product_id: number;
  sku: string;
  name: string;
  category: string;
  image_url: string | null;
  unit_price_minor: number;
  currency: string;
  quantity: number;
  line_total_minor: number;
  available: number;
  is_active: boolean;
  stock_ok: boolean;
}

export interface Cart {
  items: CartItem[];
  item_count: number;
  total_minor: number;
  currency: string;
  has_stock_issue: boolean;
}

export interface OrderItem {
  product_id: number;
  sku: string;
  name: string;
  category?: string;
  unit_price_minor: number;
  quantity: number;
  line_total_minor?: number;
}

export interface Payment {
  id: number;
  order_id?: number;
  order_state?: string | null;
  provider_ref: string;
  state: 'pending' | 'succeeded' | 'failed';
  amount_minor: number;
  currency?: string;
  method: string;
  provider_message: string | null;
  event_count?: number;
  created_at: string;
}

export type OrderState = 'pending' | 'paid' | 'shipped' | 'delivered' | 'failed' | 'cancelled';

export interface Order {
  id: number;
  user_id: number;
  customer_email?: string | null;
  retry_key?: string;
  state: OrderState;
  total_minor: number;
  currency: string;
  shipping_name: string | null;
  shipping_address?: string | null;
  shipping_city: string | null;
  shipping_postal?: string | null;
  shipping_country?: string | null;
  tracking_number: string | null;
  failure_reason: string | null;
  payment_expires_at?: string | null;
  can_retry_payment?: boolean;
  can_cancel?: boolean;
  latest_payment_state?: string | null;
  item_count?: number;
  created_at: string;
  updated_at: string;
  items?: OrderItem[];
  payments?: Payment[];
  jobs?: Job[];
}

export interface Job {
  id: number;
  order_id: number;
  type: string;
  state: 'queued' | 'leased' | 'completed' | 'failed';
  attempts: number;
  due_at?: string;
  lease_until?: string | null;
  last_error: string | null;
  completed_at?: string | null;
}

export interface AuditEvent {
  id: number;
  actor_alias: string;
  action: string;
  outcome: string;
  entity_type: string | null;
  entity_id: string | null;
  details: string | null;
  trace_id: string | null;
  at: string;
}

export interface DashboardData {
  revenue_minor: number;
  total_orders: number;
  orders_by_state: Record<string, number>;
  total_users: number;
  total_products: number;
  low_stock_products: number;
  reserved_units: number;
  jobs: {
    queued: number;
    failed: number;
    completed: number;
  };
  recent_activity: AuditEvent[];
}

export interface ReconciliationReport {
  ok: boolean;
  issues: Array<{
    type: string;
    product_id?: number;
    order_id?: number;
    reserved?: number;
    expected?: number;
  }>;
}
