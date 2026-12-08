// Cart kept in localStorage (prices are always recalculated on the server).
const KEY = "nn-cart-v1";
const read = () => { try { const c = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(c) ? c : []; } catch { return []; } };
const write = (c) => { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch {} dispatchEvent(new CustomEvent("cart")); };
export const cart = {
  items: read,
  add(p, size) {
    const c = read();
    const hit = c.find((i) => i.product_id === p.id && i.size === size);
    if (hit) hit.qty = Math.min(10, hit.qty + 1); else c.push({ product_id: p.id, name: p.name, size, qty: 1, price_paise: p.price_paise });
    write(c);
  },
  set(idx, qty) { const c = read(); if (!c[idx]) return; if (qty <= 0) c.splice(idx, 1); else c[idx].qty = Math.min(10, qty); write(c); },
  clear() { write([]); },
  count() { return read().reduce((n, i) => n + i.qty, 0); },
  total() { return read().reduce((n, i) => n + i.qty * (i.price_paise || 0), 0); },
};
