// Dates are plain YYYY-MM-DD strings in Indian time.
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
export const addDays = (day, by) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + by); return d.toISOString().slice(0, 10); };
const show = (options) => (day) => (day ? new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', options) : '—');
export const shortDay = show({ day: '2-digit', month: 'short' });
export const weekday = show({ weekday: 'short' });

export const greeting = () => {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
};

export const round2 = (n) => Math.round(n * 100) / 100;
export const sumQty = (rows) => rows.reduce((a, r) => a + (Number(r.qty) || 0), 0);
export const packedLitres = (packs, containers) => round2(containers.reduce((a, c) => a + c.litres * (Number(packs?.[c.id]) || 0), 0));
export const stockStatus = ({ stock, min }) => (stock <= 0 || stock < min * 0.5 ? 'Critical' : stock < min ? 'Low stock' : 'In stock');

// Printed fields of the RPI Pro batch card: [key, label].
export const CHARGING_GROUPS = ['Resin', 'Solvent', 'Additive', 'Pigments'];
export const LETDOWN_GROUPS = ['Resin', 'Solvent', 'Additive', 'Tinters'];
export const PARAMS = [
  ['hg', 'HG'], ['density', 'Density'], ['solid', 'Solid %'], ['dry', 'Surface dry & thorough dry'], ['coverage', 'Coverage (SQM)'],
  ['gloss', 'Gloss (@60D)'], ['dft', 'DFT'], ['adhesion', 'Adhesion'], ['visc', 'Viscosity @ 30'], ['yield', 'Yield (in Ltrs)'],
];
export const TIMINGS = [
  ['attStart', 'ATT start date/time'], ['attStop', 'ATT stop date/time'], ['attHrs', 'ATT run time (hrs)'], ['dynoStart', 'Dyno start date/time'],
  ['dynoStop', 'Dyno stop date/time'], ['dynoHrs', 'Dyno run time (hrs)'], ['totalHrs', 'Total hours'], ['prevBatch', 'Previous batch'],
];
