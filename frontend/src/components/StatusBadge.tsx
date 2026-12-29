import { ORDER_STATE_LABEL } from '../utils';

export function OrderStatusBadge({ state }: { state: string }) {
  const cls =
    state === 'paid' || state === 'delivered'
      ? 'badge-success'
      : state === 'shipped'
        ? 'badge-info'
        : state === 'pending'
          ? 'badge-warning'
          : state === 'failed' || state === 'cancelled'
            ? 'badge-danger'
            : 'badge-neutral';
  return <span className={`badge ${cls}`}>{ORDER_STATE_LABEL[state] ?? state}</span>;
}

export function PaymentStatusBadge({ state }: { state?: string | null }) {
  if (!state) return <span className="badge badge-neutral">Unpaid</span>;
  const cls =
    state === 'succeeded'
      ? 'badge-success'
      : state === 'failed'
        ? 'badge-danger'
        : state === 'pending'
          ? 'badge-warning'
          : 'badge-neutral';
  return <span className={`badge ${cls}`}>{state}</span>;
}

export function JobStateBadge({ state }: { state: string }) {
  const cls =
    state === 'completed'
      ? 'badge-success'
      : state === 'failed'
        ? 'badge-danger'
        : state === 'leased'
          ? 'badge-info'
          : 'badge-warning';
  return <span className={`badge ${cls}`}>{state}</span>;
}
