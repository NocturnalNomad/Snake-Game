// ASCII dojo: a hooded ronin in a rain-soaked neon street.
// Move ← → / A D · jump ↑ W Space (double jump) · dash Shift · slash click / X / J · enter gate E / ↓ / Enter.
// Clicking a gate runs to it and walks through. Idle for a while and he trains on his own.

const PAL = [
  null,
  "#d5dde0", // 1 body
  "#7d8a90", // 2 body shade
  "#5ef2c9", // 3 eye
  "#ff3d81", // 4 scarf
  "#eef7fa", // 5 steel
  "#1f5a50", // 6 rain
  "#4fa595", // 7 rain bright
  "#46555c", // 8 ground
  "#2a5f54", // 9 grass
  "#121920", // 10 far ridge
  "#1b252e", // 11 near ridge
  "#1e2a33", // 12 building edge
  "#d6ad5f", // 13 window warm
  "#ff5c95", // 14 window pink
  "#63e8c6", // 15 window teal
  "#cfe9e2", // 16 moon
  "#e2283a", // 17 torii
  "#8a1f2c", // 18 torii shade
  "#ff8fb4", // 19 petal
  "#ffffff", // 20 spark
  "#bafff0", // 21 slash
  "#56626a", // 22 dust
  "#2c3a42", // 23 street detail
];

// ---- sprite parts (facing right). mask: b body, d shade, e eye, k steel, ' ' none
const P = (art, mask) => ({ art, mask });
const HEAD = P(["   ___   ", "  /   \\  ", "  | --|  ", "   \\_/   "],
               ["   ddd   ", "  b   b  ", "  b ee b ", "   ddd   "]);
const HEAD_BLINK = P(["   ___   ", "  /   \\  ", "  | __|  ", "   \\_/   "], HEAD.mask);
const TORSO = {
  idle: P(["  /[#]\\  ", " / [#] | "], ["  b ddb  ", " b  dd k "]),
  run:  P([" _/[#]\\  ", "   [#] \\ "], [" bb ddb  ", "    dd b "]),
  air:  P([" \\ [#] / ", "   [#]   "], [" b  dd b ", "    dd   "]),
  slash: P(["  /[#]==-", "   [#]   "], ["  b ddkkk", "    dd   "]),
  guard: P(["  /[#]\\| ", "   [#]/  "], ["  b ddbk ", "    ddk  "]),
};
const LEGS = {
  stand: P(["   / \\   ", "  _| |_  "], ["   d d   ", "  dd dd  "]),
  run0:  P(["   /  \\  ", "  /    \\ "], ["   d  d  ", "  d    d "]),
  run1:  P(["   | /   ", "   |/    "], ["   d d   ", "   dd    "]),
  run2:  P(["   \\ |   ", "    \\|   "], ["   d d   ", "    dd   "]),
  run3:  P(["   / |   ", "  /  |   "], ["   d d   ", "  d  d   "]),
  jump:  P(["   \\_\\   ", "     \\   "], ["   ddd   ", "     d   "]),
  land:  P(["  _/ \\_  ", "         "], ["  dd dd  ", "         "]),
};
const RUN = [LEGS.run0, LEGS.run1, LEGS.run2, LEGS.run3];
const MIRROR = { "/": "\\", "\\": "/", "(": ")", ")": "(", "[": "]", "]": "[", "<": ">", ">": "<", "{": "}", "}": "{" };
const flip = (s) => [...s].reverse().map((c) => MIRROR[c] || c).join("");
const flipPart = (p) => P(p.art.map(flip), p.mask.map((m) => [...m].reverse().join("")));
const cacheL = new Map();
const left = (p) => { if (!cacheL.has(p)) cacheL.set(p, flipPart(p)); return cacheL.get(p); };
const MASKCOL = { b: 1, d: 2, e: 3, k: 5 };

const GATES = [
  { label: "ABOUT", href: "/about" },
  { label: "PROJECTS", href: "/projects" },
  { label: "BLOG", href: "/blog/" },
  { label: "MERCH", href: "/merch" },
  { label: "ARCADE", href: "/arcade/" },
];
const TORII = [
  "/===========\\",
  "  H=======H  ",
  "  |       |  ",
  "  |       |  ",
  "  |       |  ",
  " _|_     _|_ ",
];

export function startDojo(canvas, ui = {}) {
  const ctx = canvas.getContext("2d");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let W = 0, H = 0, dpr = 1, FS = 14, CW = 8, CH = 16, cols = 0, rows = 0, G = 0;
  let S = 1.8, HS = 14, HCW = 8, HCH = 16; // hero is drawn on a larger grid
  let heroBuf = [];
  let chars, colors, sky = [], gates = [], grass = [], signs = [];
  let ridgeFar = [], ridgeNear = [];
  const rand = (a, b) => a + Math.random() * (b - a);

  // ---------- state ----------
  const hero = { x: 20, y: 0, vx: 0, vy: 0, face: 1, ground: true, jumps: 0, slash: 0, slashA: 0, dash: 0, dashDir: 1, land: 0, blink: 0, target: null, trail: [] };
  const keys = new Set();
  const mouse = { x: 0.5, y: 0.5, inside: false };
  let rain = [], splash = [], petals = [], parts = [], pops = [], scarf = [];
  let bokeh = [], lanterns = [], flies = [], ripples = [], mist = [];
  let cut = 0, shake = 0, hitstop = 0, lastInput = performance.now(), auto = { t: 0, dir: 1 };
  let running = true, visible = true, raf = 0, last = performance.now(), time = 0, flash = 0;

  // ---------- layout ----------
  function resize() {
    const r = canvas.getBoundingClientRect();
    W = r.width; H = r.height; dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    FS = Math.max(11, Math.min(16, Math.round(W / 108)));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = `400 ${FS}px "JetBrains Mono", monospace`;
    CW = ctx.measureText("M").width; CH = Math.round(FS * 1.22);
    cols = Math.ceil(W / CW) + 1; rows = Math.ceil(H / CH) + 1;
    S = W < 700 ? 1.45 : 1.8;
    HS = FS * S; ctx.font = `700 ${HS}px "JetBrains Mono", monospace`;
    HCW = ctx.measureText("M").width; HCH = Math.round(HS * 1.12);
    G = rows - Math.max(5, Math.round(rows * (W < 700 ? 0.26 : 0.17)));
    chars = new Array(cols * rows); colors = new Uint8Array(cols * rows);

    // ridges
    const ph = [rand(0, 9), rand(0, 9), rand(0, 9)];
    ridgeFar = Array.from({ length: cols + 40 }, (_, x) => G - 10 - Math.round(rows * 0.18 * (0.55 + 0.25 * Math.sin(x * 0.045 + ph[0]) + 0.2 * Math.sin(x * 0.11 + ph[1]))));
    ridgeNear = Array.from({ length: cols + 40 }, (_, x) => G - 4 - Math.round(rows * 0.1 * (0.5 + 0.3 * Math.sin(x * 0.07 + ph[2]) + 0.2 * Math.sin(x * 0.17 + ph[0]))));

    // skyline at the two edges
    sky = [];
    const build = (from, to) => {
      let x = from;
      while (x < to - 4) {
        const w = Math.round(rand(5, 11)), h = Math.round(rand(5, Math.min(18, G * 0.45)));
        const win = [];
        for (let yy = 2; yy < h - 1; yy += 2) for (let xx = 2; xx < w - 1; xx += 2)
          win.push({ x: xx, y: yy, on: Math.random() < 0.55, c: [13, 13, 14, 15][(Math.random() * 4) | 0] });
        sky.push({ x, w, h, win });
        x += w + Math.round(rand(0, 3));
      }
    };
    build(0, Math.round(cols * 0.22));
    build(Math.round(cols * 0.8), cols);
    signs = [];
    const tallL = sky.filter((b) => b.x < cols * 0.3).sort((a, b) => b.h - a.h)[0];
    const tallR = sky.filter((b) => b.x > cols * 0.7).sort((a, b) => b.h - a.h)[0];
    if (tallL) signs.push({ text: "夜旅人", x: 1.5, top: Math.max(4, G - Math.max(tallL.h, 10) - 4), color: "#ff3d81", ph: rand(0, 6) });
    if (tallR) signs.push({ text: "忍者", x: cols - 4.5, top: Math.max(4, G - Math.max(tallR.h, 10) - 2), color: "#5ef2c9", ph: rand(0, 6) });

    // gates
    const n = Math.max(1, Math.min(GATES.length, Math.floor((cols - 6) / 17)));
    const span = cols * (n > 2 ? 0.76 : 0.6), start = (cols - span) / 2;
    gates = GATES.slice(0, n).map((g, i) => ({ ...g, cx: Math.round(start + (span * (i + 0.5)) / n), active: 0 }));

    grass = Array.from({ length: Math.round(cols * 0.35) }, () => ({ x: Math.round(rand(0, cols)), ch: [",", "'", "\"", ";"][(Math.random() * 4) | 0], ph: rand(0, 6) }));
    rain = Array.from({ length: Math.round(cols * (reduce ? 0.15 : 0.55)) }, () => newDrop(true));
    const BOKEH = ["255,122,168", "94,242,201", "255,196,120", "140,170,255"];
    bokeh = Array.from({ length: Math.round(Math.min(34, 10 + W / 60)) }, () => ({
      x: Math.random() * W, y: Math.random() * H * 0.85, r: rand(18, 90), c: BOKEH[(Math.random() * 4) | 0],
      a: rand(0.04, 0.13), vx: rand(-6, 6), vy: rand(-4, 2), ph: rand(0, 6), depth: rand(0.2, 1),
    }));
    const nl = Math.max(6, Math.min(14, Math.round(W / 120)));
    lanterns = Array.from({ length: nl }, (_, i) => ({ t: (i + 0.5) / nl, ph: rand(0, 6), c: Math.random() < 0.25 ? "255,122,168" : "255,190,110" }));
    flies = Array.from({ length: Math.round(W / 70) }, () => ({ x: Math.random() * W, y: 0, base: rand(0.55, 0.95), ph: rand(0, 6), sp: rand(0.3, 0.9) }));
    mist = Array.from({ length: 4 }, (_, i) => ({ y: 0.55 + i * 0.09, sp: rand(4, 12) * (i % 2 ? 1 : -1), off: rand(0, W), a: rand(0.05, 0.09) }));
    ripples = [];
    hero.y = G - 1; if (hero.x > cols - 5 || hero.x < 4) hero.x = Math.round(cols * 0.3);
    scarf = Array.from({ length: 7 }, () => ({ x: hero.x * CW, y: (hero.y + 1) * CH - 5 * HCH }));
  }
  const newDrop = (anywhere) => ({ x: rand(-10, cols + 10), y: anywhere ? rand(-rows, G) : rand(-8, -1), v: rand(32, 55), front: Math.random() < 0.18 });

  // ---------- grid helpers ----------
  const put = (x, y, ch, c) => {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= cols || y >= rows || ch === " ") return;
    const i = y * cols + x; chars[i] = ch; colors[i] = c;
  };
  const clear = (x, y) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < cols && y < rows) { const i = y * cols + x; chars[i] = undefined; colors[i] = 0; } };
  const text = (x, y, s, c) => { for (let i = 0; i < s.length; i++) put(x + i, y, s[i], c); };
  const part = (p, x, y, override) => {
    for (let r = 0; r < p.art.length; r++) for (let i = 0; i < p.art[r].length; i++) {
      const ch = p.art[r][i]; if (ch === " ") continue;
      put(x + i, y + r, ch, override || MASKCOL[p.mask[r][i]] || 1);
    }
  };

  const feetPx = (y) => (y + 1) * CH;
  const chest = () => ({ x: hero.x * CW + CW / 2, y: feetPx(hero.y) - 3.6 * HCH });
  const slashR = () => 3.3 * HCH;

  // ---------- input ----------
  const inView = () => { const r = canvas.getBoundingClientRect(); return r.bottom > innerHeight * 0.45 && r.top < innerHeight * 0.55; };
  const onKey = (e) => {
    if (e.target.closest?.("input, textarea, select, [contenteditable]")) return;
    if (!inView()) return;
    const k = e.key.toLowerCase();
    const handled = ["arrowleft", "arrowright", "arrowup", "arrowdown", " ", "a", "d", "w", "x", "j", "k", "e", "shift", "enter"].includes(k);
    if (!handled) return;
    if (k.startsWith("arrow") || k === " ") e.preventDefault();
    lastInput = performance.now();
    if (e.type === "keydown") {
      if (!keys.has(k)) {
        if (["arrowup", "w", " "].includes(k)) jump();
        if (["x", "j", "k"].includes(k)) slash(hero.face > 0 ? 0 : Math.PI);
        if (k === "shift") dash(hero.face);
        if (["e", "arrowdown", "enter"].includes(k)) enterNearby();
      }
      keys.add(k);
    } else keys.delete(k);
  };
  addEventListener("keydown", onKey); addEventListener("keyup", onKey);
  addEventListener("blur", () => keys.clear());

  const toCell = (e) => { const r = canvas.getBoundingClientRect(); return { cx: (e.clientX - r.left) / CW, cy: (e.clientY - r.top) / CH, nx: (e.clientX - r.left) / r.width, ny: (e.clientY - r.top) / r.height }; };
  canvas.addEventListener("pointermove", (e) => { const c = toCell(e); mouse.x = c.nx; mouse.y = c.ny; mouse.inside = true; mouse.cx = c.cx; mouse.cy = c.cy;
    canvas.style.cursor = gateAt(c.cx, c.cy) ? "pointer" : "crosshair"; });
  canvas.addEventListener("pointerleave", () => { mouse.inside = false; });
  canvas.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch" && e.target !== canvas) return;
    lastInput = performance.now();
    const c = toCell(e);
    const g = gateAt(c.cx, c.cy);
    if (g) { hero.target = g; return; }
    const px = c.cx * CW, py = c.cy * CH, ch = chest();
    if (Math.abs(px - ch.x) > slashR() * 2.2 && e.pointerType !== "touch") {
      dash(Math.sign(px - ch.x), () => { const k = chest(); slash(Math.atan2(py - k.y, px - k.x)); });
    } else slash(Math.atan2(py - ch.y, px - ch.x));
  });
  function gateAt(cx, cy) { return gates.find((g) => Math.abs(cx - g.cx) <= 7 && cy >= G - 9 && cy <= G + 1) || null; }

  // touch controls
  ui.touch?.querySelectorAll("button").forEach((b) => {
    const k = b.dataset.k;
    const down = (e) => { e.preventDefault(); b.classList.add("on"); lastInput = performance.now();
      if (k === "jump") jump(); else if (k === "slash") slash(hero.face > 0 ? 0 : Math.PI); else if (k === "enter") enterNearby(); else keys.add(k); };
    const up = () => { b.classList.remove("on"); keys.delete(k); };
    b.addEventListener("pointerdown", down); b.addEventListener("pointerup", up); b.addEventListener("pointercancel", up); b.addEventListener("pointerleave", up);
  });

  // ---------- actions ----------
  function jump() {
    if (hero.ground || hero.jumps < 2) {
      hero.vy = hero.ground ? -38 : -32; hero.ground = false; hero.jumps++;
      for (let i = 0; i < 5; i++) parts.push({ x: hero.x + rand(-2, 2), y: hero.y, vx: rand(-8, 8), vy: rand(-6, -1), life: 0.4, ch: ".", c: 22 });
    }
  }
  function slash(angle) {
    if (hero.slash > 0.06) return;
    hero.slash = 0.22; hero.slashA = angle;
    hero.face = Math.cos(angle) >= 0 ? 1 : -1;
  }
  function dash(dir, then) {
    if (hero.dash > 0) return;
    hero.dash = 0.2; hero.dashDir = dir; hero.face = dir; hero.afterDash = then || null;
  }
  function enterNearby() {
    const g = gates.find((g) => g.active > 0.5);
    if (g) go(g);
  }
  let leaving = false;
  function go(g) {
    if (leaving) return; leaving = true;
    flash = 1;
    ui.onEnter?.(g);
    setTimeout(() => { location.href = g.href; }, reduce ? 0 : 420);
  }

  // ---------- simulation ----------
  function update(dt) {
    time += dt;
    const now = performance.now();
    const idle = now - lastInput > 7000 && !hero.target;
    let move = 0;
    if (keys.has("arrowleft") || keys.has("a") || keys.has("left")) move -= 1;
    if (keys.has("arrowright") || keys.has("d") || keys.has("right")) move += 1;

    if (hero.target) {
      const dx = hero.target.cx - hero.x;
      if (Math.abs(dx) < 0.8 && hero.ground) { const g = hero.target; hero.target = null; go(g); }
      else move = Math.sign(dx);
    } else if (idle && !reduce) { // kata practice
      auto.t -= dt;
      if (auto.t <= 0) {
        const r = Math.random();
        if (r < 0.35) slash(auto.dir > 0 ? rand(-0.9, 0.3) : Math.PI + rand(-0.3, 0.9));
        else if (r < 0.5) jump();
        else if (r < 0.62) dash(auto.dir);
        else auto.dir = hero.x < cols * 0.25 ? 1 : hero.x > cols * 0.75 ? -1 : Math.random() < 0.5 ? 1 : -1;
        auto.t = rand(0.4, 1.3);
      }
      move = Math.random() < 0.985 ? auto.dir * 0.55 : 0;
    }

    if (hero.dash > 0) {
      hero.dash -= dt;
      hero.vx = hero.dashDir * 85;
      hero.trailT = (hero.trailT || 0) - dt;
      if (hero.trailT <= 0) { hero.trail.push({ x: hero.x, y: hero.y, face: hero.face, life: 0.16 }); hero.trailT = 0.035; }
      if (hero.dash <= 0) { hero.vx *= 0.25; const f = hero.afterDash; hero.afterDash = null; f?.(); }
    } else {
      const targetV = move * 24;
      hero.vx += (targetV - hero.vx) * Math.min(1, dt * (hero.ground ? 14 : 6));
      if (move) hero.face = move > 0 ? 1 : -1;
    }
    hero.vy += 110 * dt;
    hero.x += hero.vx * dt; hero.y += hero.vy * dt;
    if (hero.y >= G - 1) {
      if (!hero.ground && hero.vy > 30) { hero.land = 0.12; for (let i = 0; i < 8; i++) parts.push({ x: hero.x + rand(-3, 3), y: G - 1, vx: rand(-14, 14), vy: rand(-8, -2), life: 0.35, ch: [".", ",", "'"][i % 3], c: 7 }); }
      hero.y = G - 1; hero.vy = 0; hero.ground = true; hero.jumps = 0;
    }
    hero.x = Math.max(4, Math.min(cols - 6, hero.x));
    hero.slash = Math.max(0, hero.slash - dt);
    hero.land = Math.max(0, hero.land - dt);
    hero.blink -= dt; if (hero.blink < -3.2) hero.blink = 0.12;
    hero.trail = hero.trail.filter((t) => (t.life -= dt) > 0);

    // scarf follows neck with lag
    const nx = hero.x * CW + CW / 2 - hero.face * HCW * 1.2, ny = feetPx(hero.y) - 4.55 * HCH;
    scarf[0].x = nx; scarf[0].y = ny;
    for (let i = 1; i < scarf.length; i++) {
      const p = scarf[i], q = scarf[i - 1];
      const tx = q.x - hero.face * HCW * 0.95 - hero.vx * CW * 0.01, ty = q.y + HCH * 0.12 + Math.sin(time * 9 + i * 0.8) * HCH * 0.2;
      p.x += (tx - p.x) * Math.min(1, dt * 18); p.y += (ty - p.y) * Math.min(1, dt * 18);
    }

    // gates
    for (const g of gates) {
      const near = hero.ground && Math.abs(hero.x - g.cx) < 6 ? 1 : 0;
      g.active += (near - g.active) * Math.min(1, dt * 10);
    }

    // rain
    const wind = (mouse.inside ? (mouse.x - 0.5) * 18 : 0) - 4;
    for (const d of rain) {
      d.y += d.v * dt; d.x += wind * dt;
      if (d.y >= G) {
        if (Math.random() < 0.5) splash.push({ x: d.x, y: G - 1, life: 0.14 });
        if (Math.random() < 0.22 && ripples.length < 70) ripples.push({ x: d.x * CW + rand(-30, 30), y: (G + 1.2) * CH + Math.random() * (H - (G + 1.2) * CH), r: 0, life: 1 });
        Object.assign(d, newDrop(false));
      }
      if (d.x < -12) d.x += cols + 20; if (d.x > cols + 12) d.x -= cols + 20;
    }
    splash = splash.filter((s) => (s.life -= dt) > 0);
    for (const r of ripples) { r.r += dt * 38; r.life -= dt * 0.9; }
    ripples = ripples.filter((r) => r.life > 0);
    for (const b of bokeh) {
      b.x += b.vx * dt; b.y += b.vy * dt + Math.sin(time * 0.4 + b.ph) * 3 * dt;
      if (b.x < -100) b.x = W + 100; if (b.x > W + 100) b.x = -100;
      if (b.y < -100) b.y = H * 0.85; if (b.y > H * 0.9) b.y = -80;
    }

    // petals
    if (petals.length < Math.max(6, cols / 14) && Math.random() < dt * 2.2) petals.push({ x: rand(0, cols), y: -1, vx: rand(-3, 3), vy: rand(3, 7), ph: rand(0, 6), ch: ["*", "+", "°", "'"][(Math.random() * 4) | 0] });
    for (const p of petals) { p.x += (p.vx + Math.sin(time * 2 + p.ph) * 4 + wind * 0.3) * dt; p.y += p.vy * dt; }
    petals = petals.filter((p) => p.y < G && !p.dead);

    // slash hits
    if (hero.slash > 0.04) {
      const c = chest(), R = slashR();
      for (const p of petals) {
        const dx = p.x * CW - c.x, dy = p.y * CH - c.y;
        const d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
        let da = Math.abs(((a - hero.slashA + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        if (d < R + HCH * 1.2 && da < 1.35) {
          p.dead = true; cut++; hitstop = 0.05; shake = 0.15;
          for (let i = 0; i < 7; i++) parts.push({ x: p.x, y: p.y, vx: rand(-22, 22), vy: rand(-16, 8), life: rand(0.3, 0.6), ch: ["*", ".", "+", "'"][i % 4], c: i % 2 ? 19 : 20 });
          if (cut % 5 === 0) pops.push({ x: p.x, y: p.y, life: 0.7 });
          ui.onCut?.(cut);
        }
      }
    }
    for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 40 * dt; p.vx *= 0.96; }
    parts = parts.filter((p) => (p.life -= dt) > 0 && p.y < G);
    pops = pops.filter((p) => (p.life -= dt) > 0);
    for (const b of sky) for (const w of b.win) if (Math.random() < dt * 0.04) w.on = !w.on;
    shake = Math.max(0, shake - dt); flash = Math.max(0, flash - dt * 2.5);
  }

  // ---------- compose ----------
  function compose() {
    chars.fill(undefined); colors.fill(0);
    const par = mouse.inside ? (mouse.x - 0.5) : 0;

    // moon
    const narrow = W < 700;
    const mx = Math.round(cols * (narrow ? 0.68 : 0.72) - par * 3), my = Math.max(3, Math.round(G * (narrow ? 0.5 : 0.18))), mr = Math.max(3, Math.round(rows * (narrow ? 0.05 : 0.08)));
    for (let y = -mr; y <= mr; y++) for (let x = -mr * 2; x <= mr * 2; x++) {
      const d = Math.hypot(x / 2, y) / mr;
      if (d <= 1) put(mx + x, my + y, d > 0.86 ? "." : d > 0.6 ? ":" : (x + y) % 3 === 0 ? "o" : "@", 16);
    }
    // ridges
    const ridge = (arr, shift, c, fill) => {
      for (let x = 0; x < cols; x++) {
        const i = Math.max(1, Math.min(arr.length - 2, Math.round(x + 20 + shift)));
        const top = arr[i], l = arr[i - 1], r = arr[i + 1];
        const ch = r < top && l <= top ? "/" : l < top && r <= top ? "\\" : l > top && r > top ? "^" : "_";
        put(x, top, ch, c);
        for (let y = top + 1; y < G; y++) { clear(x, y); if ((x * 7 + y * 13) % fill === 0) put(x, y, ".", c); }
      }
    };
    ridge(ridgeFar, -par * 4, 10, 9);
    ridge(ridgeNear, -par * 8, 11, 6);
    // skyline
    for (const b of sky) {
      const top = G - b.h;
      for (let y = top; y < G; y++) for (let x = b.x; x < b.x + b.w; x++) clear(x, y);
      text(b.x, top, "_".repeat(b.w), 12);
      for (let y = top + 1; y < G; y++) { put(b.x, y, "|", 12); put(b.x + b.w - 1, y, "|", 12); }
      for (const w of b.win) put(b.x + w.x, top + w.y, w.on ? "▪" : ".", w.on ? w.c : 12);
    }
    // ground + street
    for (let x = 0; x < cols; x++) put(x, G, (x + Math.round(time * 2)) % 23 === 0 ? "~" : "_", 8);
    for (const g of grass) put(g.x, G - 1, Math.sin(time * 2 + g.ph + (hero.x - g.x) * 0.2) > 0.6 ? "/" : g.ch, 9);
    // gates
    for (const g of gates) {
      const gx = g.cx - 6, gy = G - TORII.length;
      for (let r = 0; r < TORII.length; r++) text(gx, gy + r, TORII[r], r < 2 ? 17 : 18);
      if (g.active > 0.5) for (let r = 2; r < 5; r++) for (let x = 3; x < 10; x++) if (Math.random() < 0.06) put(gx + x, gy + r, ".", 15);
    }
    // petals
    for (const p of petals) put(p.x, p.y, p.ch, 19);
    // background rain
    const slant = (mouse.inside ? (mouse.x - 0.5) : 0) - 0.1;
    const dropCh = slant < -0.15 ? "/" : slant > 0.15 ? "\\" : "|";
    for (const d of rain) if (!d.front) put(d.x, d.y, dropCh, 6);

    // hero (big grid, drawn in render)
    heroBuf = [];
    for (const t of hero.trail) drawHero(t.x, t.y, t.face, 22, true);
    for (let i = scarf.length - 1; i >= 1; i--) heroBuf.push({ x: scarf[i].x, y: scarf[i].y, ch: i % 2 ? "~" : "-", c: 4 });
    drawHero(hero.x, hero.y, hero.face);
    if (hero.slash > 0) {
      const p = 1 - hero.slash / 0.22, R = slashR(), c = chest();
      const a0 = hero.slashA - 1.25, a1 = hero.slashA + 1.25;
      const head = a0 + (a1 - a0) * Math.min(1, p * 1.6);
      const tail = a0 + (a1 - a0) * Math.max(0, p * 1.6 - 0.75);
      const step = HCW / R;
      for (let a = tail; a <= head; a += step) {
        const tan = ((a + Math.PI / 2) * 180 / Math.PI % 180 + 180) % 180;
        const ch = tan < 22.5 || tan >= 157.5 ? "-" : tan < 67.5 ? "\\" : tan < 112.5 ? "|" : "/";
        heroBuf.push({ x: c.x + Math.cos(a) * R - HCW / 2, y: c.y + Math.sin(a) * R - HCH / 2, ch, c: head - a < 0.5 ? 20 : 21, glow: true });
      }
    }
    for (const p of parts) put(p.x, p.y, p.ch, p.c);
    for (const s of splash) put(s.x, s.y, s.life > 0.07 ? "." : ",", 7);
    for (const d of rain) if (d.front) put(d.x, d.y, dropCh, 7);
  }

  function drawHero(x, y, face, tint, ghost) {
    const L = face < 0;
    const f = (p) => (L ? left(p) : p);
    const air = !hero.ground;
    let legs = LEGS.stand, torso = TORSO.idle;
    if (!ghost) {
      if (air) { legs = LEGS.jump; torso = TORSO.air; }
      else if (hero.land > 0) legs = LEGS.land;
      else if (Math.abs(hero.vx) > 2) { legs = RUN[Math.floor(time * 12) % 4]; torso = TORSO.run; }
      if (hero.slash > 0) torso = TORSO.slash;
    } else legs = RUN[1];
    const bob = !air && Math.abs(hero.vx) > 2 && !ghost ? (Math.floor(time * 12) % 2) * HCH * 0.12 : 0;
    const left0 = x * CW + CW / 2 - 4.5 * HCW, top0 = feetPx(y) - 8 * HCH;
    const emit = (p, row0, dy) => {
      for (let r = 0; r < p.art.length; r++) for (let i = 0; i < p.art[r].length; i++) {
        const ch = p.art[r][i]; if (ch === " ") continue;
        const c = tint || MASKCOL[p.mask[r][i]] || 1;
        heroBuf.push({ x: left0 + i * HCW, y: top0 + (row0 + r) * HCH + dy, ch, c, ghost, eye: c === 3 });
      }
    };
    emit(f(hero.blink > 0 && !ghost ? HEAD_BLINK : HEAD), 0, bob);
    emit(f(torso), 4, bob);
    emit(f(legs), 6, 0);
    if (!ghost) hero.eye = { x: left0 + (L ? 3.5 : 5) * HCW, y: top0 + 2.5 * HCH + bob };
  }

  // string of paper lanterns swaying over the street
  function this_lanterns(par) {
    const narrow = W < 700;
    const y0 = narrow ? H * 0.34 : Math.max(70, H * 0.1), x0 = (narrow ? -0.02 : 0.44) * W - par * 12, x1 = W * 1.02 - par * 12, sag = H * (narrow ? 0.05 : 0.1);
    const at = (t) => [x0 + (x1 - x0) * t, y0 + Math.sin(Math.PI * t) * sag + Math.sin(time * 0.9 + t * 4) * 3];
    ctx.strokeStyle = "rgba(200,210,220,0.18)"; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) { const [x, y] = at(i / 40); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke();
    for (const l of lanterns) {
      const [x, y] = at(l.t), sway = Math.sin(time * 1.4 + l.ph) * 0.12;
      const lx = x + Math.sin(sway) * 14, ly = y + 12;
      const flicker = 0.85 + Math.sin(time * 7 + l.ph * 5) * 0.08;
      ctx.globalCompositeOperation = "lighter";
      const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, 46);
      g.addColorStop(0, `rgba(${l.c},${0.45 * flicker})`); g.addColorStop(1, `rgba(${l.c},0)`);
      ctx.fillStyle = g; ctx.fillRect(lx - 46, ly - 46, 92, 92);
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = "rgba(200,210,220,0.25)"; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(lx, ly - 7); ctx.stroke();
      ctx.fillStyle = `rgba(${l.c},${0.9 * flicker})`;
      ctx.beginPath(); ctx.ellipse(lx, ly, 6.5, 8.5, sway, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(40,20,20,0.5)"; ctx.fillRect(lx - 4, ly - 9.5, 8, 2); ctx.fillRect(lx - 4, ly + 7.5, 8, 2);
    }
  }

  // ---------- render ----------
  function render() {
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const par = mouse.inside ? mouse.x - 0.5 : 0;
    const groundY = (G + 1) * CH;
    // soft night sky: deep indigo -> teal -> warm horizon haze
    const sky = ctx.createLinearGradient(0, 0, 0, groundY);
    sky.addColorStop(0, "#070a1c"); sky.addColorStop(0.45, "#0a1f2a"); sky.addColorStop(0.8, "#1a2333"); sky.addColorStop(1, "#2a1e33");
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, groundY);
    ctx.fillStyle = "#05070c"; ctx.fillRect(0, groundY, W, H - groundY);
    // moon halo
    const mxp = W * (W < 700 ? 0.68 : 0.72) - par * 3 * CW, myp = (W < 700 ? G * 0.5 : Math.max(3, G * 0.18)) * CH;
    const halo = ctx.createRadialGradient(mxp, myp, 0, mxp, myp, Math.max(W, H) * 0.45);
    halo.addColorStop(0, "rgba(210,255,240,0.22)"); halo.addColorStop(0.15, "rgba(120,220,210,0.10)"); halo.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = halo; ctx.fillRect(0, 0, W, H);
    // warm city glow on the horizon
    const hz = ctx.createLinearGradient(0, groundY - H * 0.28, 0, groundY);
    hz.addColorStop(0, "rgba(255,110,150,0)"); hz.addColorStop(1, "rgba(255,120,150,0.16)");
    ctx.fillStyle = hz; ctx.fillRect(0, groundY - H * 0.28, W, H * 0.28);
    // drifting bokeh
    ctx.globalCompositeOperation = "lighter";
    for (const b of bokeh) {
      const x = b.x - par * 40 * b.depth, y = b.y, a = b.a * (0.75 + 0.25 * Math.sin(time * 0.8 + b.ph));
      const g = ctx.createRadialGradient(x, y, 0, x, y, b.r);
      g.addColorStop(0, `rgba(${b.c},${a})`); g.addColorStop(0.6, `rgba(${b.c},${a * 0.5})`); g.addColorStop(1, `rgba(${b.c},0)`);
      ctx.fillStyle = g; ctx.fillRect(x - b.r, y - b.r, b.r * 2, b.r * 2);
    }
    ctx.globalCompositeOperation = "source-over";
    this_lanterns(par);
    if (shake > 0) ctx.translate(rand(-2, 2) * shake * 6, rand(-2, 2) * shake * 6);
    ctx.font = `400 ${FS}px "JetBrains Mono", monospace`;
    ctx.textBaseline = "top";

    const drawRow = (srcRow, dstRow, alpha, ripple) => {
      const base = srcRow * cols;
      const present = new Set();
      for (let x = 0; x < cols; x++) if (colors[base + x]) present.add(colors[base + x]);
      if (!present.size) return;
      ctx.globalAlpha = alpha;
      for (const c of present) {
        let s = "";
        for (let x = 0; x < cols; x++) s += colors[base + x] === c ? chars[base + x] : " ";
        ctx.fillStyle = PAL[c];
        ctx.fillText(s, ripple * CW, dstRow * CH);
      }
    };
    for (let y = 0; y <= G; y++) drawRow(y, y, 1, 0);
    // wet-street reflection
    for (let y = G + 1; y < rows; y++) {
      const src = G - (y - G);
      if (src < 0) break;
      drawRow(src, y, Math.max(0, 0.26 - (y - G) * 0.025), Math.sin(y * 1.7 + time * 3) * 0.35);
    }
    ctx.globalAlpha = 1;
    // puddle ripples on the wet street
    ctx.lineWidth = 1;
    for (const r of ripples) {
      ctx.strokeStyle = `rgba(150,240,220,${r.life * 0.22})`;
      ctx.beginPath(); ctx.ellipse(r.x, r.y, r.r, r.r * 0.28, 0, 0, Math.PI * 2); ctx.stroke();
    }
    // rolling mist
    for (const m of mist) {
      const y = m.y * groundY, off = (m.off + time * m.sp) % W;
      for (const dx of [off - W, off]) {
        const g = ctx.createRadialGradient(dx + W / 2, y, 0, dx + W / 2, y, W * 0.6);
        g.addColorStop(0, `rgba(190,225,235,${m.a})`); g.addColorStop(1, "rgba(190,225,235,0)");
        ctx.save(); ctx.translate(0, y); ctx.scale(1, 0.14); ctx.translate(0, -y);
        ctx.fillStyle = g; ctx.fillRect(dx, y - W * 0.6, W, W * 1.2); ctx.restore();
      }
    }
    // fireflies
    ctx.globalCompositeOperation = "lighter";
    for (const f of flies) {
      const x = (f.x + Math.sin(time * f.sp + f.ph) * 40 + time * 6 * f.sp) % (W + 40) - 20;
      const y = groundY * f.base + Math.sin(time * f.sp * 1.7 + f.ph) * 18;
      const a = Math.max(0, Math.sin(time * 1.6 + f.ph * 3)) * 0.9;
      if (a < 0.05) continue;
      const g = ctx.createRadialGradient(x, y, 0, x, y, 9);
      g.addColorStop(0, `rgba(255,236,160,${a})`); g.addColorStop(1, "rgba(255,200,120,0)");
      ctx.fillStyle = g; ctx.fillRect(x - 9, y - 9, 18, 18);
    }
    ctx.globalCompositeOperation = "source-over";
    // street sheen
    const fl = ctx.createLinearGradient(0, G * CH, 0, H);
    fl.addColorStop(0, "rgba(94,242,201,0.09)"); fl.addColorStop(0.5, "rgba(255,150,120,0.05)"); fl.addColorStop(1, "rgba(255,61,129,0.07)");
    ctx.fillStyle = fl; ctx.fillRect(0, (G + 1) * CH, W, H);

    // hero layer + its reflection
    ctx.font = `700 ${HS}px "JetBrains Mono", monospace`;
    const floor = (G + 1) * CH;
    for (const h of heroBuf) {
      const ry = 2 * floor - h.y - HCH;
      if (ry < H) { ctx.globalAlpha = h.ghost ? 0.05 : 0.16; ctx.fillStyle = PAL[h.c]; ctx.fillText(h.ch, h.x, ry); }
    }
    for (const h of heroBuf) {
      ctx.globalAlpha = h.ghost ? 0.35 : 1;
      ctx.fillStyle = PAL[h.c];
      if (h.glow || h.eye) { ctx.shadowColor = h.eye ? "#5ef2c9" : "#bafff0"; ctx.shadowBlur = 14; }
      ctx.fillText(h.ch, h.x, h.y);
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
    ctx.font = `400 ${FS}px "JetBrains Mono", monospace`;

    // neon kanji signs
    for (const s of signs) {
      const on = Math.sin(time * 1.3 + s.ph) > -0.92 || Math.random() < 0.5;
      const size = Math.max(16, CH * 1.6);
      ctx.font = `800 ${size}px "Shippori Mincho B1", serif`;
      ctx.fillStyle = s.color; ctx.shadowColor = s.color; ctx.shadowBlur = on ? 18 : 0;
      ctx.globalAlpha = on ? 0.9 : 0.25;
      [...s.text].forEach((ch, i) => ctx.fillText(ch, s.x * CW, s.top * CH + i * size * 1.05));
      ctx.globalAlpha = on ? 0.12 : 0.04; // reflection
      [...s.text].forEach((ch, i) => ctx.fillText(ch, s.x * CW, (2 * G + 1) * CH - (s.top * CH + (i + 1) * size * 1.05)));
    }
    ctx.shadowBlur = 0; ctx.globalAlpha = 1;

    // eye glow
    if (hero.eye && hero.blink <= 0) {
      const ex = hero.eye.x, ey = hero.eye.y, CW4 = HCW * 2.2;
      const g = ctx.createRadialGradient(ex, ey, 0, ex, ey, CW4);
      g.addColorStop(0, "rgba(94,242,201,0.55)"); g.addColorStop(1, "rgba(94,242,201,0)");
      ctx.globalCompositeOperation = "lighter"; ctx.fillStyle = g; ctx.fillRect(ex - CW4, ey - CW4, CW4 * 2, CW4 * 2);
      ctx.globalCompositeOperation = "source-over";
    }

    // gate labels
    ctx.textAlign = "center";
    for (const g of gates) {
      const x = (g.cx + 0.5) * CW, y = (G - TORII.length - 1.6) * CH;
      ctx.font = `600 ${Math.max(10, FS - 2)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = g.active > 0.5 ? "#5ef2c9" : "rgba(223,230,232,0.55)";
      ctx.shadowColor = "#5ef2c9"; ctx.shadowBlur = 16 * g.active;
      ctx.fillText(g.label.split("").join(" "), x, y);
      if (g.active > 0.05) {
        ctx.globalAlpha = g.active;
        ctx.font = `500 ${Math.max(9, FS - 4)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = "#ff3d81"; ctx.shadowColor = "#ff3d81";
        ctx.fillText(ui.touchMode ? "[ TAP ⏎ ]" : "[ E ] ENTER", x, y - CH * 1.3);
        ctx.globalAlpha = 1;
      }
    }
    ctx.shadowBlur = 0; ctx.textAlign = "left";

    // cut pops
    for (const p of pops) {
      ctx.globalAlpha = Math.min(1, p.life * 2);
      ctx.font = `800 ${CH * 2}px "Shippori Mincho B1", serif`;
      ctx.fillStyle = "#ff3d81"; ctx.shadowColor = "#ff3d81"; ctx.shadowBlur = 20;
      ctx.fillText("斬", p.x * CW, (p.y - (0.7 - p.life) * 4) * CH);
    }
    ctx.globalAlpha = 1; ctx.shadowBlur = 0;

    // cursor wisp
    if (mouse.inside && !ui.touchMode) {
      const x = mouse.x * W, y = mouse.y * H;
      const g = ctx.createRadialGradient(x, y, 0, x, y, 26);
      g.addColorStop(0, "rgba(94,242,201,0.35)"); g.addColorStop(1, "rgba(94,242,201,0)");
      ctx.fillStyle = g; ctx.fillRect(x - 26, y - 26, 52, 52);
    }
    // flash when entering a gate
    if (flash > 0) { ctx.fillStyle = `rgba(255,255,255,${flash * 0.5})`; ctx.fillRect(0, 0, W, H); }
    // scanlines + vignette
    ctx.fillStyle = "rgba(0,0,0,0.07)";
    for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1);
    const vg = ctx.createRadialGradient(W / 2, H * 0.55, Math.min(W, H) * 0.35, W / 2, H * 0.55, Math.max(W, H) * 0.8);
    vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,0.5)");
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function loop(now) {
    raf = 0;
    if (!running || !visible || document.hidden) return;
    let dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (hitstop > 0) { hitstop -= dt; dt *= 0.15; }
    update(dt); compose(); render();
    raf = requestAnimationFrame(loop);
  }
  const kick = () => { if (!raf && running && visible && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(loop); } };

  const ro = new ResizeObserver(() => { resize(); compose(); render(); });
  ro.observe(canvas);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; kick(); });
  io.observe(canvas);
  document.addEventListener("visibilitychange", kick);
  resize(); kick();

  return {
    pause() { running = false; },
    resume() { running = true; kick(); },
    hero,
  };
}
