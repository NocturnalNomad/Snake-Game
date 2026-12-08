// Google sign-in (OIDC authorization code flow + PKCE) and database-backed sessions.
// Admin = the single verified Google account in env.ADMIN_EMAIL. Everyone else is a customer.
import {
  HttpError, redirect, html, esc, getCookie, setCookie, randomToken, sha256Hex, sha256B64url,
  signValue, unsignValue, safeEqual, b64urlDecode, assertSameOrigin, rateLimit, now,
} from "./lib.js";

const SESSION_COOKIE = "__Host-nn_session";
const OAUTH_COOKIE = "__Host-nn_oauth";
const SESSION_DAYS = 30;
const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";

export const isAdminEmail = (env, email) =>
  !!email && !!env.ADMIN_EMAIL && email.toLowerCase() === env.ADMIN_EMAIL.toLowerCase();

const safeNext = (n) => (typeof n === "string" && n.startsWith("/") && !n.startsWith("//") && !n.includes("\\") && n.length < 300 ? n : "/account");

function configured(env) { return !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.SESSION_SECRET); }

function notConfiguredPage() {
  return html(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign-in coming soon</title><link rel="stylesheet" href="/css/main.css"><body><main class="wrap" style="padding:140px 20px;text-align:center"><span class="eyebrow">Sign in</span><h1 class="section-title">Sign-in is almost ready.</h1><p class="lede" style="margin:0 auto 26px">Google sign-in is being connected. Check back shortly.</p><a class="btn" href="/">Back home</a></main></body>`, 503);
}

export async function login(req, env, url) {
  if (!configured(env)) return notConfiguredPage();
  await rateLimit(env, req, "auth");
  const state = randomToken(24), verifier = randomToken(48), nonce = randomToken(24);
  const next = safeNext(url.searchParams.get("next"));
  const payload = btoa(JSON.stringify({ state, verifier, nonce, next, t: now() }));
  const cookie = await signValue(env.SESSION_SECRET, payload);
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: `${url.origin}/auth/callback`,
    response_type: "code",
    scope: "openid email profile",
    state, nonce,
    code_challenge: await sha256B64url(verifier),
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return redirect(`${GOOGLE_AUTH}?${params}`, 302, { "Set-Cookie": setCookie(OAUTH_COOKIE, cookie, { maxAge: 600 }) });
}

export async function callback(req, env, url) {
  if (!configured(env)) return notConfiguredPage();
  await rateLimit(env, req, "auth");
  const fail = (msg) => html(`<!doctype html><meta charset="utf-8"><title>Sign-in failed</title><link rel="stylesheet" href="/css/main.css"><body><main class="wrap" style="padding:140px 20px;text-align:center"><h1 class="section-title">Sign-in didn't work.</h1><p class="lede" style="margin:0 auto 26px">${esc(msg)}</p><a class="btn" href="/auth/login">Try again</a></main></body>`, 400, { "Set-Cookie": setCookie(OAUTH_COOKIE, "", { maxAge: 0 }) });

  if (url.searchParams.get("error")) return fail("Google sign-in was cancelled.");
  const raw = await unsignValue(env.SESSION_SECRET, getCookie(req, OAUTH_COOKIE));
  if (!raw) return fail("Your sign-in session expired. Please try again.");
  let st;
  try { st = JSON.parse(atob(raw)); } catch { return fail("Invalid sign-in state."); }
  if (now() - st.t > 600_000) return fail("Your sign-in session expired. Please try again.");
  if (!safeEqual(url.searchParams.get("state") || "", st.state)) return fail("Sign-in state mismatch.");
  const code = url.searchParams.get("code");
  if (!code || code.length > 2000) return fail("Missing authorization code.");

  const tokenRes = await fetch(GOOGLE_TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: `${url.origin}/auth/callback`, grant_type: "authorization_code", code_verifier: st.verifier,
    }),
  });
  if (!tokenRes.ok) return fail("Google rejected the sign-in. Please try again.");
  const tokens = await tokenRes.json();
  // The ID token came straight from Google's token endpoint over TLS, so its claims can be trusted
  // once issuer, audience, expiry and nonce are checked (OIDC Core 3.1.3.7).
  let claims;
  try { claims = JSON.parse(new TextDecoder().decode(b64urlDecode(tokens.id_token.split(".")[1]))); }
  catch { return fail("Could not read the Google response."); }
  const issOk = claims.iss === "https://accounts.google.com" || claims.iss === "accounts.google.com";
  if (!issOk || claims.aud !== env.GOOGLE_CLIENT_ID || claims.exp * 1000 < now() || !safeEqual(claims.nonce || "", st.nonce))
    return fail("The Google response could not be verified.");
  if (!claims.email || claims.email_verified !== true) return fail("Your Google account email isn't verified.");

  const email = String(claims.email).toLowerCase().slice(0, 200);
  const role = isAdminEmail(env, email) ? "admin" : "customer";
  const t = now();
  await env.DB.prepare(
    `INSERT INTO users (google_sub, email, name, avatar, role, created_at, last_login) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
     ON CONFLICT(google_sub) DO UPDATE SET email = ?2, name = ?3, avatar = ?4, role = ?5, last_login = ?6`
  ).bind(String(claims.sub), email, String(claims.name || "").slice(0, 120), String(claims.picture || "").slice(0, 500), role, t).run();
  const user = await env.DB.prepare("SELECT id FROM users WHERE google_sub = ?").bind(String(claims.sub)).first();

  const token = randomToken(32);
  await env.DB.prepare("INSERT INTO sessions (id_hash, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)")
    .bind(await sha256Hex(token), user.id, t, t + SESSION_DAYS * 86400_000, (req.headers.get("User-Agent") || "").slice(0, 200)).run();
  // occasional cleanup of expired sessions
  if (Math.random() < 0.1) await env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(t).run();

  const headers = new Headers({ Location: role === "admin" && st.next === "/account" ? "/admin" : st.next, "Cache-Control": "no-store" });
  headers.append("Set-Cookie", setCookie(SESSION_COOKIE, token, { maxAge: SESSION_DAYS * 86400 }));
  headers.append("Set-Cookie", setCookie(OAUTH_COOKIE, "", { maxAge: 0 }));
  headers.append("Set-Cookie", setCookie("nn_li", "1", { maxAge: SESSION_DAYS * 86400, httpOnly: false })); // UI hint only, no secret
  return new Response(null, { status: 302, headers });
}

export async function logout(req, env, url) {
  assertSameOrigin(req, url);
  const token = getCookie(req, SESSION_COOKIE);
  if (token) await env.DB.prepare("DELETE FROM sessions WHERE id_hash = ?").bind(await sha256Hex(token)).run();
  const headers = new Headers();
  headers.append("Set-Cookie", setCookie(SESSION_COOKIE, "", { maxAge: 0 }));
  headers.append("Set-Cookie", setCookie("nn_li", "", { maxAge: 0, httpOnly: false }));
  headers.set("Content-Type", "application/json");
  headers.set("Cache-Control", "no-store");
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
}

export async function currentUser(req, env) {
  const token = getCookie(req, SESSION_COOKIE);
  if (!token || token.length > 100) return null;
  const row = await env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.avatar FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.id_hash = ? AND s.expires_at > ?`
  ).bind(await sha256Hex(token), now()).first();
  if (!row) return null;
  return { ...row, isAdmin: isAdminEmail(env, row.email) }; // role always re-derived from config
}

export async function requireUser(req, env) {
  const u = await currentUser(req, env);
  if (!u) throw new HttpError(401, "login_required", "Please sign in.");
  return u;
}
export async function requireAdmin(req, env) {
  const u = await requireUser(req, env);
  if (!u.isAdmin) throw new HttpError(403, "forbidden", "Admins only.");
  return u;
}
