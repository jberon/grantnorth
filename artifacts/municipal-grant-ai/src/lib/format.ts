export function apiErrorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (err && typeof err === 'object') {
    const data = (err as { data?: unknown }).data;
    if (data && typeof data === 'object' && typeof (data as { error?: unknown }).error === 'string') {
      const details = (data as { details?: unknown }).details;
      const detailText = Array.isArray(details) ? details.filter((x): x is string => typeof x === 'string').slice(0, 3).join(' ') : '';
      return `${(data as { error: string }).error}${detailText ? ` ${detailText}` : ''}`;
    }
    const status = (err as { status?: unknown }).status;
    if (status === 403) return 'You do not have permission to perform this action.';
    if (status === 401) return 'Please sign in to continue.';
  }
  return fallback;
}

export function errorStatus(err: unknown): number | undefined {
  if (err && typeof err === 'object' && typeof (err as { status?: unknown }).status === 'number') {
    return (err as { status: number }).status;
  }
  return undefined;
}

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2, minimumFractionDigits: 0 });
const usdCompact = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 });

export function money(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  return usd.format(n);
}
export function moneyCompact(n: number): string {
  return n >= 100000 ? usdCompact.format(n) : usd.format(n);
}

export function fundingRange(min: number | null, max: number | null): string {
  if (min === null && max === null) return 'See details';
  if (min !== null && max !== null) return min === max ? money(max) : `${moneyCompact(min)} – ${moneyCompact(max)}`;
  if (max !== null) return `Up to ${moneyCompact(max)}`;
  return `From ${moneyCompact(min as number)}`;
}

function parse(d: string): Date {
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(d + 'T00:00:00') : new Date(d);
}

export function dateLabel(d: string | null | undefined): string {
  if (!d) return '—';
  const dt = parse(d);
  if (isNaN(dt.getTime())) return d;
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function dateTimeLabel(d: string | null | undefined): string {
  if (!d) return '—';
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return d;
  return dt.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function daysUntil(d: string | null | undefined): number | null {
  if (!d) return null;
  const dt = parse(d);
  if (isNaN(dt.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((dt.getTime() - today.getTime()) / 86400000);
}

export function relativeTime(d: string): string {
  const diff = Date.now() - new Date(d).getTime();
  const m = Math.round(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  const days = Math.round(h / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  return dateLabel(d);
}

export function toNumOrNull(v: string): number | null {
  const t = v.replace(/[$,\s]/g, '');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export const US_STATES = ['AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY','AS','GU','MP','PR','VI'];

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function fileSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
