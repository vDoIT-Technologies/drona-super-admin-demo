// What the Dealer section keeps in this browser: which dealer is open, the language and each dealer's cart.
// Orders, prices, levels and reward requests are in the ERP database, like the rest of the panel.
import { useSyncExternalStore } from 'react';

const KEY = 'drona.dealer.v1'; // also cleared by resetDemo in src/demo/index.js
const read = () => {
  try { return { dealerId: null, lang: 'en', carts: {}, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return { dealerId: null, lang: 'en', carts: {} }; }
};
let state = read();
const listeners = new Set();
const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
function set(patch) {
  state = { ...state, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage is off: kept until reload */ }
  listeners.forEach((fn) => fn());
}

export const useDealerStore = () => useSyncExternalStore(subscribe, () => state);
export const setLang = (lang) => set({ lang });
export const openDealer = (dealerId) => set({ dealerId });

// A cart line: { code, shade, size, qty }
export const cartOf = (s, id = s.dealerId) => s.carts[id] || [];
export const setCart = (lines, id = state.dealerId) => set({ carts: { ...state.carts, [id]: lines } });
const same = (a, b) => a.code === b.code && a.size === b.size && a.shade === b.shade;
export function addToCart(lines, id = state.dealerId) {
  const cart = cartOf(state, id).map((l) => ({ ...l }));
  for (const l of lines) { const old = cart.find((x) => same(x, l)); if (old) old.qty += l.qty; else cart.push(l); }
  setCart(cart, id);
}
export const useCartCount = () => cartOf(useDealerStore()).reduce((a, l) => a + l.qty, 0);
