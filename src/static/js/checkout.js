import { api, el, rupees, me } from "./site.js";
import { cart } from "./cart.js";

const list = document.getElementById("co-items");
const totalEl = document.getElementById("co-total");
const form = document.getElementById("co-form");
const note = document.getElementById("co-note");
const payBtn = document.getElementById("co-pay");

function render() {
  const items = cart.items();
  if (!items.length) {
    list.replaceChildren(el("p", { class: "muted" }, "Your bag is empty. ", el("a", { href: "/merch", class: "arrow-link", text: "Browse merch" })));
    payBtn.disabled = true;
  } else {
    list.replaceChildren(...items.map((i, idx) => el("div", { class: "co-item" },
      el("div", {}, el("strong", { text: i.name }), el("span", { class: "muted", text: i.size ? ` · ${i.size}` : "" })),
      el("div", { class: "qty" },
        el("button", { type: "button", "aria-label": "Fewer", text: "−", onclick: () => cart.set(idx, i.qty - 1) }),
        el("span", { text: String(i.qty) }),
        el("button", { type: "button", "aria-label": "More", text: "+", onclick: () => cart.set(idx, i.qty + 1) })),
      el("span", { class: "price", text: rupees(i.price_paise * i.qty) }))));
    payBtn.disabled = false;
  }
  totalEl.textContent = rupees(cart.total());
}
addEventListener("cart", render);
render();
me.then((u) => { if (u?.name && !form.name.value) form.name.value = u.name; });

function loadRazorpay() {
  return new Promise((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = resolve; s.onerror = () => reject(new Error("Couldn't load the payment window."));
    document.head.appendChild(s);
  });
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!form.reportValidity()) return;
  payBtn.disabled = true; note.className = "form-note"; note.textContent = "Creating your order…";
  try {
    const shipping = Object.fromEntries(["name", "phone", "line1", "line2", "city", "state", "pincode"].map((k) => [k, form[k].value]));
    const order = await api("/api/orders", { method: "POST", body: { items: cart.items().map(({ product_id, size, qty }) => ({ product_id, size, qty })), shipping } });
    if (!order.payments_enabled) {
      note.className = "form-note err";
      note.textContent = `Order ${order.order_id} saved, but online payments aren't switched on yet. You'll be able to pay from your account soon.`;
      return;
    }
    await loadRazorpay();
    const rz = new window.Razorpay({
      ...order.razorpay, description: `Order ${order.order_id}`, theme: { color: "#5ef2c9" },
      handler: async (resp) => {
        note.textContent = "Confirming payment…";
        try {
          await api(`/api/orders/${order.order_id}/verify`, { method: "POST", body: resp });
          cart.clear();
          location.href = `/account#${order.order_id}`;
        } catch (err) { note.className = "form-note err"; note.textContent = err.message; }
      },
      modal: { ondismiss: () => { payBtn.disabled = false; note.textContent = "Payment cancelled. Your order is saved; you can try again."; } },
    });
    rz.open();
  } catch (err) {
    note.className = "form-note err"; note.textContent = err.message;
    if (err.status === 401) location.href = "/auth/login?next=/checkout";
  } finally { payBtn.disabled = cart.count() === 0; }
});
