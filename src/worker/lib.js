// Shared helpers: responses, security headers, cookies, crypto, validation, rate limiting.

export const SECURITY_HEADERS = {
  "Content-Security-Policy": [
    "default-src 'self'",
    "script-src 'self' https://checkout.razorpay.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: https:",
    "connect-src 'self' https://formspree.io https://lumberjack.razorpay.com",
    "frame-src https://api.razorpay.com https://checkout.razorpay.com",
    "form-action 'self' https://formspree.io",
    "frame-ancestors 'none'", "base-uri 'self'", "object-src 'none'", "upgrade-insecure-requests",
  ].join("; "),
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), usb=(), interest-cohort=()",
  "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
};

export function secure(res) {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) if (!r.headers.has(k)) r.headers.set(k, v);
  return r;
}

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers } });

export const html = (body, status = 200, headers = {}) =>
  new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", ...headers } });

export const redirect = (location, status = 302, headers = {}) =>
  new Response(null, { status, headers: { Location: location, "Cache-Control": "no-store", ...headers } });

export class HttpError extends Error {
  constructor(status, code, message) { super(message || code); this.status = status; this.code = code; }
}

export const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---- cookies ----
export function getCookie(req, name) {
  const raw = req.headers.get("Cookie") || "";
  for (const part of raw.split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i) === name) return decodeURIComponent(part.slice(i + 1));
  }
  return null;
}
export function setCookie(name, value, { maxAge, httpOnly = true, sameSite = "Lax" } = {}) {
  let c = `${name}=${encodeURIComponent(value)}; Path=/; Secure; SameSite=${sameSite}`;
  if (httpOnly) c += "; HttpOnly";
  if (maxAge !== undefined) c += `; Max-Age=${maxAge}`;
  return c;
}

// ---- crypto ----
const enc = new TextEncoder();
export const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const b64urlDecode = (s) => {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
};
export const randomToken = (bytes = 32) => b64url(crypto.getRandomValues(new Uint8Array(bytes)));
export async function sha256Hex(text) {
  const d = await crypto.subtle.digest("SHA-256", enc.encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export async function sha256B64url(text) { return b64url(await crypto.subtle.digest("SHA-256", enc.encode(text))); }
async function hmacKey(secret) {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
export async function hmacHex(secret, data) {
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(data));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = enc.encode(a), y = enc.encode(b);
  if (x.length !== y.length) return false;
  let r = 0;
  for (let i = 0; i < x.length; i++) r |= x[i] ^ y[i];
  return r === 0;
}
export async function signValue(secret, value) { return `${value}.${await hmacHex(secret, value)}`; }
export async function unsignValue(secret, signed) {
  if (!signed) return null;
  const i = signed.lastIndexOf(".");
  if (i < 1) return null;
  const value = signed.slice(0, i), sig = signed.slice(i + 1);
  return safeEqual(sig, await hmacHex(secret, value)) ? value : null;
}

// ---- request guards ----
export function assertSameOrigin(req, url) {
  const origin = req.headers.get("Origin");
  if (!origin || origin !== url.origin) throw new HttpError(403, "bad_origin", "Cross-site request blocked.");
}
export async function readJson(req, maxBytes = 200_000) {
  const type = req.headers.get("Content-Type") || "";
  if (!type.includes("application/json")) throw new HttpError(415, "json_required");
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, "too_large");
  try { return JSON.parse(text); } catch { throw new HttpError(400, "bad_json"); }
}
export async function rateLimit(env, req, bucket) {
  const rl = env.RATE_LIMITER;
  if (!rl) return;
  const ip = req.headers.get("CF-Connecting-IP") || "local";
  const { success } = await rl.limit({ key: `${bucket}:${ip}` });
  if (!success) throw new HttpError(429, "rate_limited", "Too many requests. Slow down a little.");
}

// ---- validation ----
export function str(v, { max = 200, min = 0, required = false, name = "field" } = {}) {
  if (v === undefined || v === null) v = "";
  if (typeof v !== "string") throw new HttpError(400, "invalid", `${name} must be text`);
  v = v.trim();
  if (required && !v) throw new HttpError(400, "invalid", `${name} is required`);
  if (v.length < min || v.length > max) throw new HttpError(400, "invalid", `${name} must be ${min}–${max} characters`);
  return v;
}
export function int(v, { min = 0, max = Number.MAX_SAFE_INTEGER, name = "number", nullable = false } = {}) {
  if (nullable && (v === null || v === undefined || v === "")) return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, "invalid", `${name} must be a whole number between ${min} and ${max}`);
  return n;
}
export function oneOf(v, list, name = "value") {
  if (!list.includes(v)) throw new HttpError(400, "invalid", `${name} must be one of ${list.join(", ")}`);
  return v;
}
export function httpsUrl(v, name = "URL") {
  v = str(v, { max: 1000, name });
  if (!v) return "";
  if (v.startsWith("/") && !v.startsWith("//")) return v;
  let u;
  try { u = new URL(v); } catch { throw new HttpError(400, "invalid", `${name} is not a valid URL`); }
  if (u.protocol !== "https:") throw new HttpError(400, "invalid", `${name} must start with https://`);
  return u.toString();
}
export const slugify = (s) => s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 80);
export const now = () => Date.now();
