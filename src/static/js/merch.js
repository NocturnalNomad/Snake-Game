import { api, el, rupees } from "./site.js";
import { cart } from "./cart.js";

const grid = document.querySelector("[data-products]");
const bagBtn = document.querySelector("[data-bag]");
const bagCount = document.querySelector("[data-bag-count]");

function updateBag() {
  const n = cart.count();
  if (bagCount) bagCount.textContent = String(n);
  if (bagBtn) bagBtn.hidden = n === 0;
}
addEventListener("cart", updateBag);
updateBag();

function card(p, i) {
  let size = p.sizes[0] || "";
  const buyable = p.status === "active" && p.price_paise;
  const stage = el("div", { class: "product-stage" },
    p.badge ? el("span", { class: "badge", text: p.badge }) : null,
    p.image_url ? el("img", { src: p.image_url, alt: p.name, loading: "lazy", class: "product-img" }) : el("pre", { "aria-hidden": "true", text: p.ascii || "" }));
  const sizes = el("span", { class: "sizes" }, p.sizes.map((s, j) => el("button", {
    type: "button", class: j === 0 ? "on" : "", text: s, "aria-pressed": j === 0 ? "true" : "false", disabled: !buyable,
    onclick: (e) => { size = s; e.currentTarget.parentElement.querySelectorAll("button").forEach((b) => { b.classList.toggle("on", b === e.currentTarget); b.setAttribute("aria-pressed", String(b === e.currentTarget)); }); },
  })));
  const add = el("button", {
    class: "btn solid add-btn", type: "button", disabled: !buyable,
    text: buyable ? "Add to bag" : p.status === "soldout" ? "Sold out" : "Coming at drop",
    onclick: (e) => { cart.add(p, size); const b = e.currentTarget; b.textContent = "Added ✓"; setTimeout(() => (b.textContent = "Add to bag"), 1200); },
  });
  return el("article", { class: "card product reveal in", style: `--d:${(i % 3) * 0.08}s` }, stage,
    el("div", { class: "product-body" },
      el("h3", { text: p.name }), el("p", { class: "muted", text: p.description }),
      el("div", { class: "row" }, el("span", { class: "price", text: p.status === "soldout" ? "Sold out" : rupees(p.price_paise) }), sizes),
      add));
}

api("/api/products").then(({ products }) => {
  if (!grid || !products.length) return;
  grid.replaceChildren(...products.map(card));
  const live = products.some((p) => p.status === "active");
  const banner = document.querySelector("[data-drop-banner]");
  if (banner && live) banner.hidden = true;
}).catch(() => {});
