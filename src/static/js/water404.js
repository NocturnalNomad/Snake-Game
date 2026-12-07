// 404 water pool: three rigid "4 0 4" digits (Matter.js) dropped into a 1D spring-mass water surface.
// Grab and throw the digits, or shake the browser window to slosh the water.
const { Engine, Bodies, Body, Composite, Mouse, MouseConstraint, Events } = window.Matter;

const cv = document.getElementById("pool");
const ctx = cv.getContext("2d");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

// water tuning (Hooke's law springs + neighbour spread)
const SPACING = 8, K = 0.025, DAMP = 0.025, SPREAD = 0.25, PASSES = 6;
const BUOYANCY = 0.86;           // < 1: the digits slowly sink, like in the reel
const AIR = 0.01, WATER_AIR = 0.15;

let W = 0, H = 0, dpr = 1, rest = 0;
let h = [], v = [], lD = [], rD = [];
let walls = [], digits = [], drops = [];
let lastSX = window.screenX, lastSY = window.screenY;
let fontSize = 200;

const engine = Engine.create({ gravity: { x: 0, y: 1, scale: 0.001 } });
const world = engine.world;
const mouse = Mouse.create(cv);
const grab = MouseConstraint.create(engine, { mouse, constraint: { stiffness: 0.18, damping: 0.1, render: { visible: false } } });
Composite.add(world, grab);
// Matter's mouse swallows wheel events; the page doesn't scroll anyway, but keep the wheel harmless.
cv.removeEventListener("wheel", mouse.mousewheel); cv.removeEventListener("mousewheel", mouse.mousewheel); cv.removeEventListener("DOMMouseScroll", mouse.mousewheel);
Events.on(grab, "startdrag", () => cv.classList.add("grabbing"));
Events.on(grab, "enddrag", () => cv.classList.remove("grabbing"));

function waterAt(x) {
  const f = Math.max(0, Math.min(h.length - 1.001, x / SPACING));
  const i = Math.floor(f), t = f - i;
  return h[i] * (1 - t) + h[i + 1] * t;
}

function resize() {
  dpr = Math.min(devicePixelRatio || 1, 2);
  const oldW = W;
  W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  mouse.pixelRatio = dpr;
  rest = H * (W < 700 ? 0.6 : 0.58);
  const n = Math.ceil(W / SPACING) + 2;
  h = Array(n).fill(rest); v = Array(n).fill(0); lD = Array(n).fill(0); rD = Array(n).fill(0);

  Composite.remove(world, walls);
  const T = 200;
  walls = [
    Bodies.rectangle(W / 2, H + T / 2, W * 3, T, { isStatic: true }),            // floor
    Bodies.rectangle(-T / 2, H / 2 - H, T, H * 5, { isStatic: true }),           // left
    Bodies.rectangle(W + T / 2, H / 2 - H, T, H * 5, { isStatic: true }),        // right
    Bodies.rectangle(W / 2, -H * 2 - T / 2, W * 3, T, { isStatic: true }),       // ceiling, far above
  ];
  Composite.add(world, walls);
  if (oldW && digits.length) for (const d of digits) {
    Body.setPosition(d.body, { x: Math.min(W - 40, Math.max(40, d.body.position.x * (W / oldW))), y: Math.min(H - 40, d.body.position.y) });
  }
}

function makeDigits() {
  fontSize = Math.round(Math.min(W * 0.24, H * 0.36, 300));
  ctx.font = `800 ${fontSize}px Syne, "Space Grotesk", sans-serif`;
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  const chars = ["4", "0", "4"];
  const gap = fontSize * 0.12;
  const metrics = chars.map((c) => ctx.measureText(c));
  const widths = metrics.map((m) => m.actualBoundingBoxLeft + m.actualBoundingBoxRight);
  const total = widths.reduce((a, b) => a + b, 0) + gap * 2;
  let x = W / 2 - total / 2;
  digits = chars.map((ch, i) => {
    const m = metrics[i];
    const w = widths[i], hh = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    const body = Bodies.rectangle(x + w / 2, -hh - i * fontSize * 0.55 - 40, w * 0.94, hh * 0.96, {
      density: 0.0016, frictionAir: AIR, restitution: 0.2, friction: 0.35, chamfer: { radius: Math.min(w, hh) * 0.08 },
    });
    Body.setAngle(body, (Math.random() - 0.5) * 0.5);
    Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.04);
    x += w + gap;
    return {
      ch, body, inWater: false,
      ox: (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2,
      oy: (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2,
    };
  });
  Composite.add(world, digits.map((d) => d.body));
}

function splash(x0, x1, force) {
  const a = Math.max(0, Math.floor(x0 / SPACING)), b = Math.min(h.length - 1, Math.ceil(x1 / SPACING));
  for (let i = a; i <= b; i++) v[i] += force;
}

function spawnDrops(x, y, speed, count) {
  if (reduce) count = Math.min(count, 4);
  for (let i = 0; i < count; i++) {
    drops.push({ x: x + (Math.random() - 0.5) * 60, y, vx: (Math.random() - 0.5) * 6, vy: -(2 + Math.random() * Math.min(10, speed * 0.6)), r: 1.2 + Math.random() * 2.4 });
  }
}

Events.on(engine, "beforeUpdate", () => {
  const g = engine.gravity.y * engine.gravity.scale;
  for (const d of digits) {
    const b = d.body, bb = b.bounds;
    const wy = waterAt(b.position.x);
    const span = bb.max.y - bb.min.y;
    const frac = Math.max(0, Math.min(1, (bb.max.y - wy) / span));
    if (frac > 0) Body.applyForce(b, b.position, { x: 0, y: -frac * b.mass * g * BUOYANCY });
    b.frictionAir = AIR + (WATER_AIR - AIR) * frac;
    if (frac > 0) Body.setAngularVelocity(b, b.angularVelocity * (1 - 0.03 * frac));

    // crossing the surface makes a splash (in or out)
    const nowIn = b.position.y > wy;
    if (nowIn !== d.inWater) {
      const vy = b.velocity.y;
      if (nowIn) {
        splash(bb.min.x, bb.max.x, vy * 1.1);
        if (Math.abs(vy) > 3) spawnDrops(b.position.x, wy, Math.abs(vy), 8 + Math.round(Math.min(7, Math.abs(vy) / 3)));
      } else if (Math.abs(vy) > 2) {
        splash(bb.min.x, bb.max.x, -Math.abs(vy) * 0.35);
        spawnDrops(b.position.x, wy, Math.abs(vy) * 0.6, 6);
      }
      d.inWater = nowIn;
    }
    // bodies moving through the surface push the water around
    if (frac > 0 && frac < 1) splash(bb.min.x, bb.max.x, b.velocity.y * 0.03 + Math.abs(b.velocity.x) * 0.015);
  }
});

function stepWater() {
  const n = h.length;
  for (let i = 0; i < n; i++) {
    const x = h[i] - rest;
    v[i] += -K * x - DAMP * v[i];
    h[i] += v[i];
  }
  for (let p = 0; p < PASSES; p++) {
    for (let i = 0; i < n; i++) {
      if (i > 0) { lD[i] = SPREAD * (h[i] - h[i - 1]); v[i - 1] += lD[i]; }
      if (i < n - 1) { rD[i] = SPREAD * (h[i] - h[i + 1]); v[i + 1] += rD[i]; }
    }
    for (let i = 0; i < n; i++) {
      if (i > 0) h[i - 1] += lD[i];
      if (i < n - 1) h[i + 1] += rD[i];
    }
  }
}

function shake() {
  const dx = window.screenX - lastSX, dy = window.screenY - lastSY;
  lastSX = window.screenX; lastSY = window.screenY;
  if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
  const n = h.length, band = Math.max(4, Math.round(n * 0.08));
  const slosh = Math.max(-40, Math.min(40, dx)) * 0.35;
  for (let i = 0; i < band; i++) {
    const f = 1 - i / band;
    v[i] += slosh * f;            // window moves right: water piles up on the left
    v[n - 1 - i] -= slosh * f;
  }
  if (Math.abs(dy) >= 2) for (let i = 0; i < n; i++) v[i] += Math.max(-30, Math.min(30, dy)) * 0.05 * Math.sin(i * 0.3);
  const g = engine.gravity.scale;
  for (const d of digits) {
    const b = d.body;
    if (b.position.y > waterAt(b.position.x) - 20) Body.applyForce(b, b.position, { x: -dx * b.mass * g * 0.6, y: -Math.abs(dy) * b.mass * g * 0.2 });
  }
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  // digits
  ctx.font = `800 ${fontSize}px Syne, "Space Grotesk", sans-serif`;
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  for (const d of digits) {
    const b = d.body;
    ctx.save();
    ctx.translate(b.position.x, b.position.y); ctx.rotate(b.angle);
    ctx.shadowColor = "rgba(94,242,201,0.35)"; ctx.shadowBlur = 30;
    ctx.fillStyle = "#eef6ff";
    ctx.fillText(d.ch, d.ox, d.oy);
    ctx.restore();
  }
  // water body layered over the digits
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let i = 0; i < h.length; i++) ctx.lineTo(i * SPACING, h[i]);
  ctx.lineTo(W, H); ctx.closePath();
  const wg = ctx.createLinearGradient(0, rest - 60, 0, H);
  wg.addColorStop(0, "rgba(0,140,255,0.55)");
  wg.addColorStop(0.5, "rgba(0,95,210,0.62)");
  wg.addColorStop(1, "rgba(0,40,120,0.82)");
  ctx.fillStyle = wg; ctx.fill();
  // soft caustics under the surface
  ctx.save(); ctx.clip();
  ctx.strokeStyle = "rgba(170,220,255,0.07)"; ctx.lineWidth = 2;
  const t = performance.now() / 1000;
  for (let k = 0; k < 6; k++) {
    ctx.beginPath();
    for (let x = 0; x <= W; x += 16) {
      const y = rest + 40 + k * (H - rest) / 6 + Math.sin(x * 0.012 + t * (0.8 + k * 0.15) + k) * 10;
      x ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
  // crisp highlight along the surface
  ctx.beginPath();
  for (let i = 0; i < h.length; i++) i ? ctx.lineTo(i * SPACING, h[i]) : ctx.moveTo(0, h[0]);
  ctx.strokeStyle = "rgba(255,255,255,0.85)"; ctx.lineWidth = 2; ctx.stroke();
  // droplets
  ctx.fillStyle = "rgba(160,215,255,0.95)";
  for (const p of drops) { ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); }
}

function stepDrops() {
  for (const p of drops) { p.vy += 0.35; p.x += p.vx; p.y += p.vy; }
  drops = drops.filter((p) => !(p.vy > 0 && p.y > waterAt(p.x)) && p.y < H + 10);
}

let acc = 0, last = performance.now();
function frame(now) {
  acc += Math.min(100, now - last); last = now;
  shake();
  const STEP = 1000 / 60;
  while (acc >= STEP) { Engine.update(engine, STEP); stepWater(); stepDrops(); acc -= STEP; }
  draw();
  requestAnimationFrame(frame);
}

resize();
addEventListener("resize", resize);
const fontReady = document.fonts ? Promise.race([document.fonts.load(`800 100px Syne`), new Promise((r) => setTimeout(r, 1500))]) : Promise.resolve();
fontReady.then(() => { makeDigits(); requestAnimationFrame((t) => { last = t; frame(t); }); });
