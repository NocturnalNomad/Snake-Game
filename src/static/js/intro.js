// Logo reveal: glyph storm -> ASCII nomad locks in from the eyes outward -> RGB-split glitch
// into the real artwork -> eye flare -> title decode -> zoom out into the site.
const KEY = "nn-intro-v1";
const RAMP = " .,:;-=+*cxoO#%@";
const NOISE = "アイウエオカキクケコサシスセソ01#%&*+=<>/\\|";
const EYES = [[0.481, 0.231], [0.535, 0.231]];
const EYE_C = [0.508, 0.231];

function seen() { try { return sessionStorage.getItem(KEY) === "1"; } catch { return false; } }
function markSeen() { try { sessionStorage.setItem(KEY, "1"); } catch {} }

export function shouldPlay() {
  if (new URLSearchParams(location.search).has("intro")) return true;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  return !seen();
}

export function playIntro() {
  return new Promise((resolve) => {
    const root = document.documentElement;
    root.classList.add("intro-lock");
    const wrap = document.createElement("div");
    wrap.className = "intro";
    wrap.setAttribute("role", "presentation");
    wrap.innerHTML = '<canvas></canvas><button class="skip-intro" type="button">SKIP ↵</button>';
    document.body.appendChild(wrap);
    const cv = wrap.querySelector("canvas");
    const ctx = cv.getContext("2d");
    let done = false, raf = 0;

    const finish = () => {
      if (done) return;
      done = true; markSeen();
      cancelAnimationFrame(raf);
      wrap.classList.add("out");
      root.classList.remove("intro-lock");
      removeEventListener("keydown", onKey);
      setTimeout(() => wrap.remove(), 950);
      resolve();
    };
    const onKey = (e) => { if (["Escape", "Enter", " "].includes(e.key)) finish(); };
    addEventListener("keydown", onKey);
    wrap.querySelector(".skip-intro").addEventListener("click", finish);
    wrap.addEventListener("pointerdown", (e) => { if (!e.target.closest("button")) finish(); });

    const img = new Image();
    img.src = "/img/nomad-512.webp";
    const fontsReady = Promise.race([document.fonts?.ready ?? Promise.resolve(), new Promise((r) => setTimeout(r, 1200))]);
    Promise.all([img.decode().catch(() => null), fontsReady]).then(() => start());
    setTimeout(() => { if (!raf && !done) finish(); }, 4000); // never trap the visitor

    function start() {
      if (done) return;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      let W, H, D, ox, oy, cols, rows, cw, chh, cells, tintR, tintC, rain;

      function layout() {
        W = innerWidth; H = innerHeight;
        cv.width = W * dpr; cv.height = H * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        D = Math.min(W * 0.86, H * 0.64, 640);
        ox = (W - D) / 2; oy = Math.max(20, H * 0.43 - D / 2);
        cols = Math.max(64, Math.min(132, Math.round(D / 6.2)));
        cw = D / cols; chh = cw * 1.75; rows = Math.floor(D / chh);
        // sample artwork into the ASCII grid
        const s = document.createElement("canvas");
        s.width = cols; s.height = rows;
        const sx = s.getContext("2d", { willReadFrequently: true });
        sx.drawImage(img, 0, 0, cols, rows);
        const px = sx.getImageData(0, 0, cols, rows).data;
        cells = [];
        const lum = [];
        for (let i = 0; i < px.length; i += 4) lum.push((0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255);
        const sorted = [...lum].sort((a, b) => a - b);
        const lo = sorted[Math.floor(sorted.length * 0.03)], hi = sorted[Math.floor(sorted.length * 0.985)];
        const Lg = (x, y) => lum[Math.min(rows - 1, Math.max(0, y)) * cols + Math.min(cols - 1, Math.max(0, x))];
        for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
          const i = (y * cols + x) * 4, r = px[i], g = px[i + 1], b = px[i + 2];
          const L = Math.pow(Math.min(1, Math.max(0, (lum[y * cols + x] - lo) / (hi - lo))), 0.75);
          // Sobel edges outline the dark silhouette
          const gx = (Lg(x + 1, y - 1) + 2 * Lg(x + 1, y) + Lg(x + 1, y + 1)) - (Lg(x - 1, y - 1) + 2 * Lg(x - 1, y) + Lg(x - 1, y + 1));
          const gy = (Lg(x - 1, y + 1) + 2 * Lg(x, y + 1) + Lg(x + 1, y + 1)) - (Lg(x - 1, y - 1) + 2 * Lg(x, y - 1) + Lg(x + 1, y - 1));
          const mag = Math.hypot(gx, gy) / (hi - lo);
          let ch, col;
          const k = 1.9;
          if (mag > 0.55) {
            const ang = ((Math.atan2(gy, gx) * 180 / Math.PI) + 180) % 180; // gradient dir; edge is perpendicular
            ch = ang < 22.5 || ang >= 157.5 ? "|" : ang < 67.5 ? "\\" : ang < 112.5 ? "-" : "/";
            col = `rgb(${Math.min(255, r * 2.4 + 70) | 0},${Math.min(255, g * 2.4 + 90) | 0},${Math.min(255, b * 2.4 + 85) | 0})`;
          } else {
            ch = RAMP[Math.min(RAMP.length - 1, Math.floor(L * RAMP.length))];
            col = `rgb(${Math.min(255, r * k + 12) | 0},${Math.min(255, g * k + 14) | 0},${Math.min(255, b * k + 16) | 0})`;
          }
          const nx = x / cols, ny = y / rows;
          const d = Math.hypot(nx - EYE_C[0], (ny - EYE_C[1]) * 0.9);
          cells.push({ x, y, ch, col, L: Math.max(L, mag > 0.55 ? 0.5 : 0), lock: 0.15 + d * 1.35 + Math.random() * 0.3, n: NOISE[(Math.random() * NOISE.length) | 0] });
        }
        // red-only and cyan-only copies for the RGB split
        const tint = (color) => {
          const c = document.createElement("canvas"); c.width = c.height = 512;
          const t = c.getContext("2d");
          t.drawImage(img, 0, 0, 512, 512);
          t.globalCompositeOperation = "multiply"; t.fillStyle = color; t.fillRect(0, 0, 512, 512);
          return c;
        };
        tintR = tint("#ff0000"); tintC = tint("#00ffff");
        rain = Array.from({ length: Math.round(W / 9) }, () => ({ x: Math.random() * W, y: Math.random() * H, v: 500 + Math.random() * 700, l: 8 + Math.random() * 22 }));
      }
      layout();
      addEventListener("resize", layout);

      const title = "NOCTURNAL NOMAD";
      const sub = "夜旅  ·  ENGINEER BY DAY / NOMAD BY NIGHT";
      const t0 = performance.now();
      let last = t0;

      const frame = (now) => {
        if (done) return;
        const t = (now - t0) / 1000, dt = Math.min(0.05, (now - last) / 1000); last = now;
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
        ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);

        // rain (behind)
        ctx.strokeStyle = "rgba(120,255,220,0.10)"; ctx.lineWidth = 1;
        ctx.beginPath();
        for (const r of rain) {
          r.y += r.v * dt; r.x -= r.v * dt * 0.08;
          if (r.y > H) { r.y = -r.l; r.x = Math.random() * W * 1.1; }
          ctx.moveTo(r.x, r.y); ctx.lineTo(r.x + r.l * 0.08, r.y + r.l);
        }
        ctx.stroke();

        // ASCII phase
        const asciiAlpha = t < 2.5 ? 1 : Math.max(0, 1 - (t - 2.5) / 0.7);
        if (asciiAlpha > 0) {
          ctx.font = `500 ${cw * 1.62}px "JetBrains Mono", monospace`;
          ctx.textBaseline = "top";
          const scan = t > 1.5 ? ((t - 1.5) / 0.9) * rows : -10;
          for (const c of cells) {
            const px = ox + c.x * cw, py = oy + c.y * chh;
            if (t < c.lock) {
              if (c.L < 0.06 && Math.random() > 0.08) continue;
              if (Math.random() < 0.12) c.n = NOISE[(Math.random() * NOISE.length) | 0];
              ctx.globalAlpha = asciiAlpha * Math.min(0.55, t * 0.8) * (0.25 + c.L);
              ctx.fillStyle = "#3be3b4";
              ctx.fillText(c.n, px, py);
            } else {
              if (c.ch === " ") continue;
              const fresh = Math.max(0, 1 - (t - c.lock) / 0.25);
              const nearScan = Math.max(0, 1 - Math.abs(c.y - scan) / 3);
              ctx.globalAlpha = asciiAlpha;
              ctx.fillStyle = fresh > 0 || nearScan > 0.3 ? "#eafff8" : c.col;
              ctx.fillText(c.ch, px, py);
            }
          }
          ctx.globalAlpha = 1;
        }

        // Glitch into the real artwork
        if (t > 2.3) {
          const g = Math.min(1, (t - 2.3) / 0.8);
          const jitter = (1 - g) * 26;
          ctx.globalAlpha = Math.min(1, g * 1.4);
          ctx.globalCompositeOperation = "lighter";
          const slices = 14;
          for (let i = 0; i < slices; i++) {
            const sy = (i / slices) * 512, sh = 512 / slices;
            const off = Math.random() < 0.35 ? (Math.random() - 0.5) * jitter * 3 : 0;
            const dy = oy + (i / slices) * D, dh = D / slices + 0.5;
            ctx.drawImage(tintR, 0, sy, 512, sh, ox + jitter * 0.6 + off, dy, D, dh);
            ctx.drawImage(tintC, 0, sy, 512, sh, ox - jitter * 0.6 + off, dy, D, dh);
          }
          ctx.globalCompositeOperation = "source-over";
          ctx.globalAlpha = 1;
          // soft edge vignette on the art
          const v = ctx.createRadialGradient(W / 2, oy + D / 2, D * 0.32, W / 2, oy + D / 2, D * 0.74);
          v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,1)");
          ctx.fillStyle = v; ctx.fillRect(ox - 2, oy - 2, D + 4, D + 4);
        }

        // Eyes ignite first, while the rest is still noise
        if (t > 0.25 && t < 3.2) {
          const a = Math.min(1, (t - 0.25) / 0.4) * (0.75 + Math.sin(t * 7) * 0.25);
          ctx.globalCompositeOperation = "lighter";
          for (const [ex, ey] of EYES) {
            const x = ox + ex * D, y = oy + ey * D, R = D * 0.035;
            const gr = ctx.createRadialGradient(x, y, 0, x, y, R);
            gr.addColorStop(0, `rgba(210,255,240,${a})`); gr.addColorStop(1, "rgba(94,242,201,0)");
            ctx.fillStyle = gr; ctx.fillRect(x - R, y - R, R * 2, R * 2);
          }
          ctx.globalCompositeOperation = "source-over";
        }
        // Eye flare
        if (t > 3.0) {
          const f = t - 3.0;
          const a = f < 0.18 ? f / 0.18 : Math.max(0.35, 1 - (f - 0.18) * 1.3) * (0.92 + Math.sin(t * 9) * 0.08);
          ctx.globalCompositeOperation = "lighter";
          for (const [ex, ey] of EYES) {
            const x = ox + ex * D, y = oy + ey * D, R = D * (0.05 + (f < 0.4 ? f * 0.12 : 0.05));
            const gr = ctx.createRadialGradient(x, y, 0, x, y, R);
            gr.addColorStop(0, `rgba(220,255,245,${a})`);
            gr.addColorStop(0.25, `rgba(94,242,201,${a * 0.7})`);
            gr.addColorStop(1, "rgba(94,242,201,0)");
            ctx.fillStyle = gr; ctx.fillRect(x - R, y - R, R * 2, R * 2);
          }
          if (f < 0.35) { // anamorphic streak
            const y = oy + EYE_C[1] * D, al = (1 - f / 0.35) * 0.6;
            const sg = ctx.createLinearGradient(0, 0, W, 0);
            sg.addColorStop(0, "rgba(94,242,201,0)"); sg.addColorStop(0.5, `rgba(180,255,235,${al})`); sg.addColorStop(1, "rgba(94,242,201,0)");
            ctx.fillStyle = sg; ctx.fillRect(0, y - 1.5, W, 3);
          }
          ctx.globalCompositeOperation = "source-over";
        }

        // Title decode
        if (t > 3.2) {
          const p = Math.min(1, (t - 3.2) / 0.9);
          let size = Math.min(W * 0.085, 64);
          ctx.font = `800 ${size}px Syne, sans-serif`;
          const tw = ctx.measureText(title).width;
          if (tw > W * 0.9) { size *= (W * 0.9) / tw; ctx.font = `800 ${size}px Syne, sans-serif`; }
          const ty = Math.min(H - size * 2.2, oy + D + size * 0.5);
          ctx.textAlign = "center"; ctx.textBaseline = "top";
          let s = "";
          for (let i = 0; i < title.length; i++) s += title[i] === " " || i / title.length < p ? title[i] : NOISE[(Math.random() * 20) | 0];
          ctx.shadowColor = "rgba(94,242,201,0.6)"; ctx.shadowBlur = 24;
          ctx.fillStyle = "#eafff8";
          ctx.fillText(s, W / 2, ty);
          ctx.shadowBlur = 0;
          ctx.globalAlpha = Math.max(0, (t - 3.7) / 0.5);
          ctx.font = `500 ${Math.max(10, size * 0.2)}px "JetBrains Mono", monospace`;
          ctx.fillStyle = "#ff3d81";
          ctx.fillText(sub, W / 2, ty + size * 1.12);
          ctx.globalAlpha = 1; ctx.textAlign = "left";
        }

        // scanlines + vignette over everything
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1);
        const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
        vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,0.75)");
        ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);

        if (t > 5.2) { removeEventListener("resize", layout); finish(); return; }
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    }
  });
}
