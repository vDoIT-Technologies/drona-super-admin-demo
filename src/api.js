// Without a backend the app answers its own requests (src/demo). Build with VITE_API=live to use the real API.
export const DEMO = import.meta.env.VITE_API !== 'live';
const demo = () => import('./demo/index.js');
export const resetDemo = async () => (await demo()).resetDemo();

const BASE = import.meta.env.VITE_API_BASE || '/api';
const TOKEN_KEY = 'drona.admin.token';

export const session = {
  get token() { return localStorage.getItem(TOKEN_KEY); },
  set(token) { localStorage.setItem(TOKEN_KEY, token); },
  clear() { localStorage.removeItem(TOKEN_KEY); },
};

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

async function send(method, path, body) {
  if (DEMO) return (await demo()).demoRequest(method, path, body, session.token);
  const res = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json', ...(session.token ? { authorization: `Bearer ${session.token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

async function request(method, path, body) {
  const { status, body: data } = await send(method, path, body);
  if (status === 401 && path !== '/auth/login') onUnauthorized();
  if (status >= 400) throw new ApiError(status, data?.error || `Request failed (${status})`);
  return data;
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body = {}) => request('POST', path, body),
  put: (path, body = {}) => request('PUT', path, body),
  patch: (path, body = {}) => request('PATCH', path, body),
};

// Downloads a CSV export with the session token.
async function csvFile(path) {
  if (DEMO) {
    const { status, body } = await send('GET', path);
    if (status >= 400) throw new ApiError(status, 'Export failed');
    return new Blob([body], { type: 'text/csv' });
  }
  const res = await fetch(BASE + path, { headers: { authorization: `Bearer ${session.token}` } });
  if (!res.ok) throw new ApiError(res.status, 'Export failed');
  return res.blob();
}
export async function downloadCsv(path, filename) {
  const blob = await csvFile(`${path}${path.includes('?') ? '&' : '?'}format=csv`);
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
}

export const qs = (params) => {
  const p = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return p.length ? `?${new URLSearchParams(p).toString()}` : '';
};
