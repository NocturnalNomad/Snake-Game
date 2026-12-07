// Shared UI: menu, sticky bar, scroll reveals, card spotlight, text scramble.
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

const bar = document.querySelector(".topbar");
const btn = document.querySelector(".menu-btn");
const nav = document.getElementById("nav");
if (btn && nav) {
  btn.addEventListener("click", () => {
    const open = btn.getAttribute("aria-expanded") !== "true";
    btn.setAttribute("aria-expanded", String(open));
    nav.classList.toggle("open", open);
    document.documentElement.style.overflow = open ? "hidden" : "";
  });
  nav.addEventListener("click", (e) => {
    if (e.target.closest("a")) { btn.setAttribute("aria-expanded", "false"); nav.classList.remove("open"); document.documentElement.style.overflow = ""; }
  });
}
if (bar) {
  const onScroll = () => bar.classList.toggle("scrolled", scrollY > 30);
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();
}

// Reveal on scroll
const io = "IntersectionObserver" in window ? new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
}, { rootMargin: "0px 0px -8% 0px" }) : null;
document.querySelectorAll(".reveal").forEach((el) => (io && !reduce ? io.observe(el) : el.classList.add("in")));

// Spotlight on cards
document.addEventListener("pointermove", (e) => {
  const card = e.target.closest?.(".card");
  if (!card) return;
  const r = card.getBoundingClientRect();
  card.style.setProperty("--mx", `${e.clientX - r.left}px`);
  card.style.setProperty("--my", `${e.clientY - r.top}px`);
}, { passive: true });

// Text scramble on hover
const GLYPHS = "!<>-_\\/[]{}=+*^?#ｱｲｳｴｵｶｷｸ01";
export function scramble(el, finalText = el.dataset.text || el.textContent, dur = 520) {
  if (reduce) { el.textContent = finalText; return; }
  el.dataset.text = finalText;
  const start = performance.now();
  cancelAnimationFrame(el._raf);
  const tick = (t) => {
    const p = Math.min(1, (t - start) / dur);
    let out = "";
    for (let i = 0; i < finalText.length; i++) {
      const ch = finalText[i];
      out += ch === " " || i / finalText.length < p ? ch : GLYPHS[(Math.random() * GLYPHS.length) | 0];
    }
    el.textContent = out;
    if (p < 1) el._raf = requestAnimationFrame(tick);
  };
  el._raf = requestAnimationFrame(tick);
}
document.querySelectorAll("[data-scramble]").forEach((el) => {
  el.dataset.text = el.textContent;
  el.addEventListener("mouseenter", () => scramble(el));
  el.addEventListener("focus", () => scramble(el));
});

// ---------- API + auth state ----------
export async function api(path, { method = "GET", body } = {}) {
  const res = await fetch(path, {
    method, credentials: "same-origin",
    headers: body !== undefined ? { "Content-Type": "application/json" } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch {}
  if (!res.ok) { const e = new Error(data?.message || "Something went wrong."); e.status = res.status; e.code = data?.error; throw e; }
  return data;
}

export const loggedInHint = () => document.cookie.split(/;\s*/).includes("nn_li=1");
export const me = loggedInHint() ? api("/api/me").then((d) => d.user).catch(() => null) : Promise.resolve(null);

const authLink = document.querySelector("[data-auth]");
if (authLink) {
  const next = location.pathname.startsWith("/auth") ? "/account" : location.pathname;
  authLink.href = `/auth/login?next=${encodeURIComponent(next)}`;
  me.then((u) => {
    if (!u) return;
    authLink.href = u.isAdmin ? "/admin" : "/account";
    authLink.textContent = u.isAdmin ? "Admin" : "Account";
    authLink.classList.add("signed-in");
    if (location.pathname === authLink.getAttribute("href")) authLink.setAttribute("aria-current", "page");
  });
}

document.addEventListener("click", async (e) => {
  const btn = e.target.closest?.("[data-logout]");
  if (!btn) return;
  btn.disabled = true;
  try { await api("/auth/logout", { method: "POST" }); } catch {}
  location.href = "/";
});

export const rupees = (paise) => paise == null ? "Price at drop" : "₹" + (paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
export const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === "class") n.className = v; else if (k === "text") n.textContent = v; else if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat()) if (k != null) n.append(k.nodeType ? k : document.createTextNode(String(k)));
  return n;
};
