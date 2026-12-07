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
