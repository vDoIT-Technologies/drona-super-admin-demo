const inr0 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const inr2 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const num = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

export const money = (v, exact = false) => (v == null ? '—' : (exact ? inr2 : inr0).format(v));
export const number = (v) => (v == null ? '—' : num.format(v));

// Indian short form: ₹62.3 Cr, ₹4.5 L
export function crore(v) {
  if (v == null) return '—';
  const a = Math.abs(v);
  if (a >= 1e7) return `₹${(v / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `₹${(v / 1e5).toFixed(2)} L`;
  return inr0.format(v);
}

// SQLite stores UTC "YYYY-MM-DD HH:MM:SS".
const toDate = (v) => (v ? new Date(/Z$|T/.test(v) ? v : `${v.replace(' ', 'T')}Z`) : null);
export const dateTime = (v) => (v ? toDate(v).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : '—');
export const date = (v) => {
  if (!v) return '—';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00`) : toDate(v);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};
export const pct = (v, digits = 1) => (v == null ? '—' : `${Number(v).toFixed(digits)}%`);

// The sales sheet has some names in capitals: "AMIT KUMAR" → "Amit Kumar". Mixed-case words are left as they are.
export const nameCase = (v) => (v ? v.replace(/\b[A-Z]{2,}\b/g, (w) => w[0] + w.slice(1).toLowerCase()) : v);
