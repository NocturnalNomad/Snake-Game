// 404: drifting ash and embers in ASCII, plus a hold-to-resurrect button that returns home.
const cv = document.getElementById("ash");
const ctx = cv.getContext("2d");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
let W, H, dpr, motes = [];
const CH = ["·", ".", "'", "`", "*", "°"];
function size() {
  dpr = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight;
  cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  motes = Array.from({ length: reduce ? 30 : Math.round(W / 9) }, () => mk(true));
}
const mk = (any) => ({ x: Math.random() * W, y: any ? Math.random() * H : H + 10, v: 12 + Math.random() * 40, s: 9 + Math.random() * 10, ph: Math.random() * 6, ch: CH[(Math.random() * CH.length) | 0], ember: Math.random() < 0.18 });
size(); addEventListener("resize", size);
let last = performance.now();
(function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  ctx.clearRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W / 2, H * 0.42, 0, W / 2, H * 0.42, Math.max(W, H) * 0.6);
  g.addColorStop(0, "rgba(90,8,16,0.35)"); g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (const m of motes) {
    m.y -= m.v * dt; m.x += Math.sin(now / 900 + m.ph) * 12 * dt;
    if (m.y < -10) Object.assign(m, mk(false));
    ctx.font = `${m.s}px "JetBrains Mono", monospace`;
    ctx.globalAlpha = Math.min(1, m.y / H + 0.15) * (m.ember ? 0.9 : 0.35);
    ctx.fillStyle = m.ember ? "#ff4a3d" : "#8f8f8f";
    ctx.shadowColor = "#ff4a3d"; ctx.shadowBlur = m.ember ? 10 : 0;
    ctx.fillText(m.ch, m.x, m.y);
  }
  ctx.globalAlpha = 1; ctx.shadowBlur = 0;
  requestAnimationFrame(frame);
})(last);

const btn = document.getElementById("resurrect");
const bar = btn.querySelector("i");
let hold = 0, t0 = 0, raf = 0;
const HOLD = 900;
const tick = (now) => {
  const p = Math.min(1, (now - t0) / HOLD);
  bar.style.transform = `scaleX(${p})`;
  if (p >= 1) { btn.textContent = "Resurrected"; location.href = "/"; return; }
  raf = requestAnimationFrame(tick);
};
const start = (e) => { e.preventDefault(); t0 = performance.now(); raf = requestAnimationFrame(tick); };
const stop = () => { cancelAnimationFrame(raf); bar.style.transform = "scaleX(0)"; };
btn.addEventListener("pointerdown", start);
["pointerup", "pointerleave", "pointercancel"].forEach((ev) => btn.addEventListener(ev, stop));
btn.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && !e.repeat) start(e); });
btn.addEventListener("keyup", (e) => { if (e.key === "Enter" || e.key === " ") stop(); });
