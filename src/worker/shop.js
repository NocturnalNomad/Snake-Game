// Merch: products, orders, Razorpay checkout + webhook, admin order management.
import { HttpError, json, str, int, oneOf, httpsUrl, slugify, now, readJson, assertSameOrigin, hmacHex, safeEqual, randomToken, rateLimit } from "./lib.js";

const ORDER_STATUSES = ["pending_payment", "paid", "processing", "shipped", "delivered", "cancelled", "refunded"];
const PRODUCT_STATUSES = ["active", "preview", "soldout", "hidden"];

const productOut = (p) => ({
  id: p.id, slug: p.slug, name: p.name, description: p.description, price_paise: p.price_paise,
  sizes: p.sizes ? p.sizes.split(",").filter(Boolean) : [], image_url: p.image_url, ascii: p.ascii, badge: p.badge, status: p.status,
});

export async function listProducts(env) {
  const { results } = await env.DB.prepare("SELECT * FROM products WHERE status != 'hidden' ORDER BY sort ASC, id ASC").all();
  return json({ products: results.map(productOut) }, 200, { "Cache-Control": "public, max-age=30" });
}

export async function adminProducts(req, env, url, id) {
  const m = req.method;
  if (m !== "GET") assertSameOrigin(req, url);
  if (m === "GET") {
    const { results } = await env.DB.prepare("SELECT * FROM products ORDER BY sort ASC, id ASC").all();
    return json({ products: results.map(productOut).map((p, i) => ({ ...p, sort: results[i].sort })) });
  }
  const read = (b) => {
    const name = str(b.name, { max: 100, required: true, name: "Name" });
    const priceRupees = b.price === "" || b.price === null || b.price === undefined ? null : Number(b.price);
    if (priceRupees !== null && (!Number.isFinite(priceRupees) || priceRupees < 1 || priceRupees > 100000)) throw new HttpError(400, "invalid", "Price must be between ₹1 and ₹1,00,000, or empty");
    const status = oneOf(b.status || "preview", PRODUCT_STATUSES, "Status");
    if (status === "active" && priceRupees === null) throw new HttpError(400, "invalid", "An active product needs a price.");
    return {
      name, slug: slugify(str(b.slug, { max: 80, name: "Slug" }) || name),
      description: str(b.description, { max: 600, name: "Description" }),
      price_paise: priceRupees === null ? null : Math.round(priceRupees * 100),
      sizes: str(b.sizes, { max: 100, name: "Sizes" }).split(",").map((s) => s.trim().toUpperCase()).filter(Boolean).slice(0, 10).join(","),
      image_url: httpsUrl(b.image_url || "", "Image"),
      ascii: str(b.ascii, { max: 1200, name: "ASCII art" }).replace(/\r/g, ""),
      badge: str(b.badge, { max: 24, name: "Badge" }),
      status, sort: int(b.sort ?? 0, { min: 0, max: 9999, name: "Sort" }),
    };
  };
  const t = now();
  if (m === "POST" && !id) {
    const p = read(await readJson(req));
    try {
      const r = await env.DB.prepare("INSERT INTO products (slug,name,description,price_paise,sizes,image_url,ascii,badge,status,sort,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
        .bind(p.slug, p.name, p.description, p.price_paise, p.sizes, p.image_url, p.ascii, p.badge, p.status, p.sort, t, t).run();
      return json({ ok: true, id: r.meta.last_row_id }, 201);
    } catch (e) { if (String(e).includes("UNIQUE")) throw new HttpError(409, "slug_taken", "A product with that slug exists."); throw e; }
  }
  const pid = int(id, { min: 1, name: "id" });
  if (m === "PUT") {
    const p = read(await readJson(req));
    try {
      await env.DB.prepare("UPDATE products SET slug=?,name=?,description=?,price_paise=?,sizes=?,image_url=?,ascii=?,badge=?,status=?,sort=?,updated_at=? WHERE id=?")
        .bind(p.slug, p.name, p.description, p.price_paise, p.sizes, p.image_url, p.ascii, p.badge, p.status, p.sort, t, pid).run();
    } catch (e) { if (String(e).includes("UNIQUE")) throw new HttpError(409, "slug_taken", "A product with that slug exists."); throw e; }
    return json({ ok: true });
  }
  if (m === "DELETE") {
    await env.DB.prepare("UPDATE products SET status = 'hidden', updated_at = ? WHERE id = ?").bind(t, pid).run(); // keep order history intact
    return json({ ok: true });
  }
  throw new HttpError(405, "method_not_allowed");
}

// ---------- orders ----------
const newOrderId = () => "NN-" + randomToken(6).replace(/[-_]/g, "X").toUpperCase().slice(0, 8);

async function logEvent(env, orderId, status, note = "") {
  await env.DB.prepare("INSERT INTO order_events (order_id, status, note, created_at) VALUES (?,?,?,?)").bind(orderId, status, note.slice(0, 300), now()).run();
}

export async function createOrder(req, env, url, user) {
  assertSameOrigin(req, url);
  await rateLimit(env, req, "orders");
  const b = await readJson(req, 20_000);
  if (!Array.isArray(b.items) || b.items.length < 1 || b.items.length > 20) throw new HttpError(400, "invalid", "Your cart is empty.");
  const s = b.shipping || {};
  const shipping = {
    name: str(s.name, { max: 80, required: true, name: "Name" }),
    phone: str(s.phone, { max: 15, required: true, name: "Phone" }),
    line1: str(s.line1, { max: 160, required: true, name: "Address" }),
    line2: str(s.line2, { max: 160, name: "Address line 2" }),
    city: str(s.city, { max: 60, required: true, name: "City" }),
    state: str(s.state, { max: 60, required: true, name: "State" }),
    pincode: str(s.pincode, { max: 6, min: 6, required: true, name: "PIN code" }),
  };
  if (!/^[6-9]\d{9}$/.test(shipping.phone.replace(/^\+?91/, ""))) throw new HttpError(400, "invalid", "Enter a valid 10-digit Indian mobile number.");
  if (!/^[1-9]\d{5}$/.test(shipping.pincode)) throw new HttpError(400, "invalid", "Enter a valid 6-digit PIN code.");

  // Prices always come from the database, never from the browser.
  const ids = [...new Set(b.items.map((i) => int(i.product_id, { min: 1, name: "product" })))];
  const { results } = await env.DB.prepare(`SELECT * FROM products WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all();
  const byId = Object.fromEntries(results.map((p) => [p.id, p]));
  let amount = 0;
  const items = b.items.map((i) => {
    const p = byId[Number(i.product_id)];
    if (!p || p.status !== "active" || !p.price_paise) throw new HttpError(400, "unavailable", `${p ? p.name : "An item"} isn't available to buy yet.`);
    const qty = int(i.qty, { min: 1, max: 10, name: "Quantity" });
    const sizes = p.sizes ? p.sizes.split(",") : [];
    const size = sizes.length ? oneOf(String(i.size || ""), sizes, "Size") : "";
    amount += p.price_paise * qty;
    return { product_id: p.id, name: p.name, size, qty, price_paise: p.price_paise };
  });
  if (amount < 100 || amount > 50_000_00) throw new HttpError(400, "invalid", "Order total is out of range.");

  const id = newOrderId(), t = now();
  await env.DB.prepare("INSERT INTO orders (id,user_id,status,amount_paise,currency,items,shipping,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)")
    .bind(id, user.id, "pending_payment", amount, "INR", JSON.stringify(items), JSON.stringify(shipping), t, t).run();
  await logEvent(env, id, "pending_payment", "Order placed");

  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) return json({ order_id: id, amount_paise: amount, payments_enabled: false }, 201);
  const rz = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Basic " + btoa(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`) },
    body: JSON.stringify({ amount, currency: "INR", receipt: id, notes: { order_id: id } }),
  });
  if (!rz.ok) throw new HttpError(502, "payment_provider", "Payment provider is unavailable. Please try again.");
  const rzOrder = await rz.json();
  await env.DB.prepare("UPDATE orders SET razorpay_order_id = ? WHERE id = ?").bind(rzOrder.id, id).run();
  return json({
    order_id: id, amount_paise: amount, payments_enabled: true,
    razorpay: { key: env.RAZORPAY_KEY_ID, order_id: rzOrder.id, amount, currency: "INR", name: "Nocturnal Nomad", prefill: { name: shipping.name, email: user.email, contact: shipping.phone } },
  }, 201);
}

async function markPaid(env, orderId, paymentId, note) {
  const r = await env.DB.prepare("UPDATE orders SET status='paid', razorpay_payment_id=?, updated_at=? WHERE id=? AND status='pending_payment'").bind(paymentId, now(), orderId).run();
  if (r.meta.changes) await logEvent(env, orderId, "paid", note);
}

export async function verifyPayment(req, env, url, user, orderId) {
  assertSameOrigin(req, url);
  const b = await readJson(req, 5_000);
  const order = await env.DB.prepare("SELECT * FROM orders WHERE id = ? AND user_id = ?").bind(orderId, user.id).first();
  if (!order || !order.razorpay_order_id) throw new HttpError(404, "not_found");
  const payId = str(b.razorpay_payment_id, { max: 60, required: true, name: "payment" });
  const expected = await hmacHex(env.RAZORPAY_KEY_SECRET, `${order.razorpay_order_id}|${payId}`);
  if (!safeEqual(expected, String(b.razorpay_signature || ""))) throw new HttpError(400, "bad_signature", "Payment could not be verified.");
  await markPaid(env, order.id, payId, "Payment confirmed");
  return json({ ok: true, order_id: order.id });
}

export async function razorpayWebhook(req, env) {
  if (!env.RAZORPAY_WEBHOOK_SECRET) throw new HttpError(404, "not_found");
  const raw = await req.text();
  if (raw.length > 100_000) throw new HttpError(413, "too_large");
  const sig = req.headers.get("X-Razorpay-Signature") || "";
  if (!safeEqual(await hmacHex(env.RAZORPAY_WEBHOOK_SECRET, raw), sig)) throw new HttpError(400, "bad_signature");
  const evt = JSON.parse(raw);
  const pay = evt.payload?.payment?.entity;
  if ((evt.event === "payment.captured" || evt.event === "order.paid") && pay?.order_id) {
    const order = await env.DB.prepare("SELECT id, amount_paise FROM orders WHERE razorpay_order_id = ?").bind(pay.order_id).first();
    if (order && pay.amount === order.amount_paise) await markPaid(env, order.id, pay.id, "Payment captured (webhook)");
  }
  return json({ ok: true });
}

const orderOut = (o, events) => ({
  id: o.id, status: o.status, amount_paise: o.amount_paise, items: JSON.parse(o.items), shipping: JSON.parse(o.shipping),
  tracking: { carrier: o.tracking_carrier, number: o.tracking_number, url: o.tracking_url }, created_at: o.created_at, updated_at: o.updated_at,
  ...(events ? { events } : {}),
});

export async function myOrders(env, user, id) {
  if (id) {
    const o = await env.DB.prepare("SELECT * FROM orders WHERE id = ? AND user_id = ?").bind(id, user.id).first();
    if (!o) throw new HttpError(404, "not_found");
    const { results } = await env.DB.prepare("SELECT status, note, created_at FROM order_events WHERE order_id = ? ORDER BY created_at ASC").bind(id).all();
    return json({ order: orderOut(o, results) });
  }
  const { results } = await env.DB.prepare("SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 50").bind(user.id).all();
  return json({ orders: results.map((o) => orderOut(o)) });
}

export async function adminOrders(req, env, url, id) {
  if (req.method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT o.*, u.email FROM orders o JOIN users u ON u.id = o.user_id ORDER BY o.created_at DESC LIMIT 200"
    ).all();
    return json({ orders: results.map((o) => ({ ...orderOut(o), email: o.email })) });
  }
  if (req.method !== "PUT" || !id) throw new HttpError(405, "method_not_allowed");
  assertSameOrigin(req, url);
  const b = await readJson(req, 5_000);
  const status = oneOf(b.status, ORDER_STATUSES, "Status");
  const carrier = str(b.tracking_carrier, { max: 60, name: "Carrier" });
  const number = str(b.tracking_number, { max: 80, name: "Tracking number" });
  const turl = httpsUrl(b.tracking_url || "", "Tracking link");
  const note = str(b.note, { max: 300, name: "Note" });
  const prev = await env.DB.prepare("SELECT status FROM orders WHERE id = ?").bind(id).first();
  if (!prev) throw new HttpError(404, "not_found");
  await env.DB.prepare("UPDATE orders SET status=?, tracking_carrier=?, tracking_number=?, tracking_url=?, updated_at=? WHERE id=?")
    .bind(status, carrier, number, turl, now(), id).run();
  if (prev.status !== status || note) await logEvent(env, id, status, note);
  return json({ ok: true });
}

export async function adminStats(env) {
  const r = await env.DB.batch([
    env.DB.prepare("SELECT COUNT(*) n FROM posts WHERE status='published'"),
    env.DB.prepare("SELECT COUNT(*) n FROM orders WHERE status NOT IN ('pending_payment','cancelled')"),
    env.DB.prepare("SELECT COALESCE(SUM(amount_paise),0) n FROM orders WHERE status IN ('paid','processing','shipped','delivered')"),
    env.DB.prepare("SELECT COUNT(*) n FROM users"),
  ]);
  const [posts, orders, revenue, users] = r.map((x) => x.results[0].n);
  return json({ posts, orders, revenue_paise: revenue, users, payments_enabled: !!(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET) });
}
