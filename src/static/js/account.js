import { api, el, rupees } from "./site.js";

const LABEL = { pending_payment: "Awaiting payment", paid: "Paid", processing: "Printing", shipped: "Shipped", delivered: "Delivered", cancelled: "Cancelled", refunded: "Refunded" };
const STEPS = ["paid", "processing", "shipped", "delivered"];
const fmt = (t) => new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const wrap = document.getElementById("orders");

api("/api/me").then(({ user }) => {
  if (!user) return (location.href = "/auth/login?next=/account");
  document.getElementById("acct-hello").textContent = `Welcome back, ${(user.name || "nomad").split(" ")[0]}.`;
  document.getElementById("acct-email").textContent = user.email;
  if (user.isAdmin) document.getElementById("acct-admin").hidden = false;
});

function orderCard(o) {
  const step = STEPS.indexOf(o.status);
  return el("article", { class: "card order", id: o.id },
    el("div", { class: "order-head" },
      el("div", {}, el("strong", { text: o.id }), el("span", { class: "muted", text: ` · ${fmt(o.created_at)}` })),
      el("span", { class: `status ${o.status === "delivered" ? "done" : o.status === "pending_payment" ? "wip" : ""}`, text: LABEL[o.status] || o.status })),
    el("ul", { class: "order-items" }, o.items.map((i) => el("li", {}, `${i.qty} × ${i.name}${i.size ? ` (${i.size})` : ""}`, el("span", { text: rupees(i.price_paise * i.qty) })))),
    step >= 0 ? el("ol", { class: "track" }, STEPS.map((s, j) => el("li", { class: j <= step ? "on" : "", text: LABEL[s] }))) : null,
    o.tracking?.number ? el("p", { class: "muted" }, `${o.tracking.carrier || "Courier"}: ${o.tracking.number} `,
      o.tracking.url ? el("a", { class: "arrow-link", href: o.tracking.url, target: "_blank", rel: "noopener", text: "Track" }) : null) : null,
    el("div", { class: "order-total" }, el("span", { text: "Total" }), el("b", { text: rupees(o.amount_paise) })));
}

api("/api/orders").then(({ orders }) => {
  if (!orders.length) return wrap.replaceChildren(el("div", { class: "empty-state" }, el("h2", { text: "No orders yet" }), el("p", {}, "When you buy something it'll show up here with live tracking. ", el("a", { class: "arrow-link", href: "/merch", text: "Shop merch" }))));
  wrap.replaceChildren(...orders.map(orderCard));
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "smooth" });
}).catch((e) => wrap.replaceChildren(el("p", { class: "form-note err", text: e.message })));
