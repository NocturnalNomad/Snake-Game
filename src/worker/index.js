// nocturnalnomad.me edge worker. Static assets are served directly by Cloudflare;
// this worker only runs for the paths listed in wrangler.jsonc → assets.run_worker_first.
import { HttpError, json, redirect, secure, rateLimit } from "./lib.js";
import { login, callback, logout, currentUser, requireUser, requireAdmin } from "./auth.js";
import { blogIndex, blogPost, adminPosts } from "./blog.js";
import { listProducts, adminProducts, createOrder, verifyPayment, razorpayWebhook, myOrders, adminOrders, adminStats } from "./shop.js";

const CANONICAL_HOST = "nocturnalnomad.me";

async function notFound(env, url) {
  const res = await env.ASSETS.fetch(new Request(`${url.origin}/404`));
  return new Response(res.body, { status: 404, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

async function gatedPage(req, env, url, { admin = false } = {}) {
  const user = await currentUser(req, env);
  if (!user) return redirect(`/auth/login?next=${encodeURIComponent(url.pathname)}`);
  if (admin && !user.isAdmin) return redirect("/account");
  const res = await env.ASSETS.fetch(req);
  const r = new Response(res.body, res);
  r.headers.set("Cache-Control", "no-store");
  return r;
}

async function api(req, env, url, parts) {
  const [, , area, id, action] = parts; // ["", "api", area, id?, action?]
  const m = req.method;

  if (area === "me" && m === "GET") {
    const u = await currentUser(req, env);
    return json({ user: u ? { name: u.name, email: u.email, avatar: u.avatar, isAdmin: u.isAdmin } : null });
  }
  if (area === "products" && m === "GET" && !id) return listProducts(env);
  if (area === "razorpay" && id === "webhook" && m === "POST") return razorpayWebhook(req, env);

  if (area === "orders") {
    const user = await requireUser(req, env);
    if (m === "POST" && !id) return createOrder(req, env, url, user);
    if (m === "POST" && id && action === "verify") return verifyPayment(req, env, url, user, id);
    if (m === "GET") return myOrders(env, user, id || null);
  }

  if (area === "admin") {
    await requireAdmin(req, env);
    await rateLimit(env, req, "admin");
    const [, , , section, sid] = parts;
    if (section === "stats" && m === "GET") return adminStats(env);
    if (section === "posts") return adminPosts(req, env, url, sid);
    if (section === "products") return adminProducts(req, env, url, sid);
    if (section === "orders") return adminOrders(req, env, url, sid);
  }
  throw new HttpError(404, "not_found");
}

async function route(req, env, url) {
  const path = url.pathname;
  const parts = path.split("/");

  if (path.startsWith("/api/")) return api(req, env, url, parts);
  if (path === "/auth/login" && req.method === "GET") return login(req, env, url);
  if (path === "/auth/callback" && req.method === "GET") return callback(req, env, url);
  if (path === "/auth/logout" && req.method === "POST") return logout(req, env, url);

  if (path === "/admin" || path === "/admin/") return gatedPage(req, env, url, { admin: true });
  if (path === "/account" || path === "/checkout") return gatedPage(req, env, url);

  if (path === "/blog") return redirect("/blog/", 301);
  if (path === "/blog/") return blogIndex(env, url);
  if (path.startsWith("/blog/")) return (await blogPost(env, url, parts[2])) || notFound(env, url);

  return notFound(env, url); // /_shell and anything else routed here by mistake
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.hostname === `www.${CANONICAL_HOST}`) return redirect(`https://${CANONICAL_HOST}${url.pathname}${url.search}`, 301);
    try {
      return secure(await route(req, env, url));
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error("unhandled", e?.stack || e);
      const message = e instanceof HttpError ? e.message : "Something went wrong.";
      if (url.pathname.startsWith("/api/")) return secure(json({ error: e.code || "server_error", message }, status));
      if (status === 404) return secure(await notFound(env, url));
      return secure(json({ error: e.code || "server_error", message }, status));
    }
  },
};
