// Admin control room: blog posts, products, orders.
import { api, el, rupees } from "./site.js";

const $ = (s, r = document) => r.querySelector(s);

// ---------- tabs ----------
document.querySelectorAll("[data-tab]").forEach((t) => t.addEventListener("click", () => {
  document.querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-selected", String(b === t)));
  document.querySelectorAll("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== t.dataset.tab));
  if (t.dataset.tab === "orders") loadOrders();
}));

const flash = (node, msg, ok = true) => { node.className = `form-note ${ok ? "ok" : "err"}`; node.textContent = msg; if (ok) setTimeout(() => { if (node.textContent === msg) node.textContent = ""; }, 3000); };
const formData = (f) => Object.fromEntries(new FormData(f).entries());

// ---------- stats ----------
async function loadStats() {
  const s = await api("/api/admin/stats");
  $('[data-k="posts"]').textContent = s.posts;
  $('[data-k="orders"]').textContent = s.orders;
  $('[data-k="revenue"]').textContent = rupees(s.revenue_paise);
  $('[data-k="users"]').textContent = s.users;
  const ps = $("#pay-state");
  ps.className = `form-note ${s.payments_enabled ? "ok" : "err"}`;
  ps.textContent = s.payments_enabled ? "Razorpay payments are live." : "Payments are off: add the Razorpay keys in Cloudflare to switch on checkout.";
}

// ---------- posts ----------
let posts = [];
const pForm = $("#post-form"), pNote = $("#p-note"), pPrev = $("#p-preview"), pBody = $("#p-body");

async function loadPosts(selectId) {
  ({ posts } = await api("/api/admin/posts"));
  $("#post-list").replaceChildren(...posts.map((p) => el("li", {},
    el("button", { type: "button", class: selectId === p.id ? "on" : "", onclick: () => editPost(p) },
      el("strong", { text: p.title }),
      el("span", { class: `status ${p.status === "published" ? "" : "wip"}`, text: p.status })))));
  if (!posts.length) $("#post-list").append(el("li", { class: "muted", text: "No posts yet. Write your first one." }));
}

function editPost(p = {}) {
  pForm.hidden = false;
  for (const k of ["id", "title", "slug", "tags", "excerpt", "cover_url", "body_md", "status"]) pForm[k].value = p[k] ?? (k === "status" ? "draft" : "");
  $("#p-delete").hidden = !p.id;
  const view = $("#p-view");
  view.hidden = !(p.id && p.status === "published");
  view.href = `/blog/${p.slug || ""}`;
  showWrite();
  pNote.textContent = "";
  document.querySelectorAll("#post-list button").forEach((b) => b.classList.toggle("on", b.textContent.startsWith(p.title || "\u0000")));
  pForm.title.focus();
}

function showWrite() { pBody.hidden = false; pPrev.hidden = true; document.querySelectorAll("[data-md]").forEach((b) => b.classList.toggle("on", b.dataset.md === "write")); }
document.querySelectorAll("[data-md]").forEach((b) => b.addEventListener("click", async () => {
  if (b.dataset.md === "write") return showWrite();
  document.querySelectorAll("[data-md]").forEach((x) => x.classList.toggle("on", x === b));
  try {
    const { html } = await api("/api/admin/posts/preview", { method: "POST", body: { body_md: pBody.value } });
    pPrev.innerHTML = html || "<p class='muted'>Nothing to preview yet.</p>"; // server-rendered, sanitized markdown
    pBody.hidden = true; pPrev.hidden = false;
  } catch (e) { flash(pNote, e.message, false); }
}));

$("#new-post").addEventListener("click", () => editPost({}));
pForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const d = formData(pForm);
  try {
    const r = d.id ? await api(`/api/admin/posts/${d.id}`, { method: "PUT", body: d }) : await api("/api/admin/posts", { method: "POST", body: d });
    const id = Number(d.id || r.id);
    await loadPosts(id);
    const saved = posts.find((p) => p.id === id);
    if (saved) editPost(saved);
    flash(pNote, d.status === "published" ? "Published. It's live on the blog." : "Draft saved.");
    loadStats();
  } catch (err) { flash(pNote, err.message, false); }
});
$("#p-delete").addEventListener("click", async () => {
  const id = pForm.id.value;
  if (!id || !confirmDelete()) return;
  try { await api(`/api/admin/posts/${id}`, { method: "DELETE" }); pForm.hidden = true; await loadPosts(); loadStats(); }
  catch (err) { flash(pNote, err.message, false); }
});
let armed = 0;
function confirmDelete() { // two-click confirm instead of a blocking browser dialog
  const b = $("#p-delete");
  if (Date.now() - armed < 3000) { b.textContent = "Delete"; return true; }
  armed = Date.now(); b.textContent = "Click again to delete";
  setTimeout(() => (b.textContent = "Delete"), 3000);
  return false;
}

// ---------- products ----------
let products = [];
const mForm = $("#product-form"), mNote = $("#m-note");
async function loadProducts() {
  ({ products } = await api("/api/admin/products"));
  $("#product-list").replaceChildren(...products.map((p) => el("li", {},
    el("button", { type: "button", onclick: () => editProduct(p) },
      el("strong", { text: p.name }), el("span", { class: `status ${p.status === "active" ? "" : p.status === "hidden" ? "done" : "wip"}`, text: `${p.status} · ${rupees(p.price_paise)}` })))));
}
function editProduct(p = {}) {
  mForm.hidden = false;
  mForm.id.value = p.id || "";
  mForm.name.value = p.name || "";
  mForm.price.value = p.price_paise != null ? p.price_paise / 100 : "";
  mForm.sizes.value = (p.sizes || []).join(",");
  mForm.sort.value = p.sort ?? 0;
  mForm.description.value = p.description || "";
  mForm.image_url.value = p.image_url || "";
  mForm.badge.value = p.badge || "";
  mForm.ascii.value = p.ascii || "";
  mForm.status.value = p.status || "preview";
  mNote.textContent = "";
  mForm.name.focus();
}
$("#new-product").addEventListener("click", () => editProduct({}));
mForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const d = formData(mForm);
  try {
    if (d.id) await api(`/api/admin/products/${d.id}`, { method: "PUT", body: d });
    else { const r = await api("/api/admin/products", { method: "POST", body: d }); mForm.id.value = r.id; }
    await loadProducts();
    flash(mNote, "Saved.");
  } catch (err) { flash(mNote, err.message, false); }
});

// ---------- orders ----------
const STATUSES = ["pending_payment", "paid", "processing", "shipped", "delivered", "cancelled", "refunded"];
async function loadOrders() {
  const wrap = $("#order-admin");
  try {
    const { orders } = await api("/api/admin/orders");
    if (!orders.length) return wrap.replaceChildren(el("p", { class: "muted", text: "No orders yet." }));
    wrap.replaceChildren(...orders.map((o) => {
      const note = el("p", { class: "form-note" });
      const f = el("form", { class: "order-admin-form" },
        el("select", { name: "status", "aria-label": "Status" }, STATUSES.map((s) => el("option", { value: s, selected: s === o.status, text: s.replace("_", " ") }))),
        el("input", { name: "tracking_carrier", placeholder: "Carrier", value: o.tracking.carrier || "", maxlength: 60 }),
        el("input", { name: "tracking_number", placeholder: "Tracking no.", value: o.tracking.number || "", maxlength: 80 }),
        el("input", { name: "tracking_url", placeholder: "https://tracking link", value: o.tracking.url || "", maxlength: 1000 }),
        el("input", { name: "note", placeholder: "Note for timeline (optional)", maxlength: 300 }),
        el("button", { class: "btn solid", type: "submit", text: "Update" }));
      f.addEventListener("submit", async (e) => {
        e.preventDefault();
        try { await api(`/api/admin/orders/${o.id}`, { method: "PUT", body: formData(f) }); flash(note, "Updated."); loadStats(); }
        catch (err) { flash(note, err.message, false); }
      });
      const s = o.shipping;
      return el("article", { class: "card order" },
        el("div", { class: "order-head" }, el("div", {}, el("strong", { text: o.id }), el("span", { class: "muted", text: ` · ${o.email} · ${new Date(o.created_at).toLocaleString("en-IN")}` })), el("b", { text: rupees(o.amount_paise) })),
        el("ul", { class: "order-items" }, o.items.map((i) => el("li", { text: `${i.qty} × ${i.name}${i.size ? ` (${i.size})` : ""}` }))),
        el("p", { class: "muted", style: "font-size:13px", text: `${s.name} · ${s.phone} · ${s.line1}${s.line2 ? ", " + s.line2 : ""}, ${s.city}, ${s.state} ${s.pincode}` }),
        f, note);
    }));
  } catch (e) { wrap.replaceChildren(el("p", { class: "form-note err", text: e.message })); }
}

loadStats().catch(() => {});
loadPosts().catch((e) => flash(pNote, e.message, false));
loadProducts().catch(() => {});
