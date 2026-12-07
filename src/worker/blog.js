// Blog: public pages rendered from D1 inside the site shell, plus the admin CRUD API.
import { HttpError, json, html, esc, str, oneOf, httpsUrl, slugify, now, readJson, assertSameOrigin } from "./lib.js";
import { renderMarkdown, readingMinutes } from "./md.js";

const fmtDate = (t) => new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export async function shell(env, url, { title, description, nav, body, path, status = 200, cache = "public, max-age=60" }) {
  const res = await env.ASSETS.fetch(new Request(`${url.origin}/_shell`));
  let page = await res.text();
  page = page
    .replaceAll("%%TITLE%%", esc(title))
    .replaceAll("%%DESC%%", esc(description))
    .replaceAll("https://nocturnalnomad.me/_shell", `https://nocturnalnomad.me${path}`)
    .replace("<!--BODY-->", () => body);
  if (nav) page = page.replace(`href="${nav}" data-scramble>`, `href="${nav}" aria-current="page" data-scramble>`);
  return html(page, status, { "Cache-Control": cache });
}

export async function blogIndex(env, url) {
  const { results: posts } = await env.DB.prepare(
    "SELECT slug, title, excerpt, cover_url, tags, published_at, read_min FROM posts WHERE status = 'published' ORDER BY published_at DESC LIMIT 100"
  ).all();
  const cards = posts.map((p, i) => `
    <a class="card post-card reveal" style="--d:${Math.min(i, 5) * 0.06}s" href="/blog/${esc(p.slug)}">
      <div class="post-meta"><time datetime="${new Date(p.published_at).toISOString()}">${fmtDate(p.published_at)}</time><span>${p.read_min} min read</span></div>
      <h2>${esc(p.title)}</h2>
      ${p.excerpt ? `<p>${esc(p.excerpt)}</p>` : ""}
      ${p.tags ? `<div class="tags">${p.tags.split(",").filter(Boolean).slice(0, 5).map((t) => `<span class="tag">${esc(t.trim())}</span>`).join("")}</div>` : ""}
      ${p.cover_url ? `<div class="post-cover"><img src="${esc(p.cover_url)}" alt="" loading="lazy"></div>` : ""}
    </a>`).join("");
  const empty = `<div class="empty-state reveal"><pre aria-hidden="true">   .-""-.
  / .--. \\
 | | -- | |   signal
  \\ '--' /    incoming...
   '-..-'</pre><h2>First transmission incoming</h2><p>Posts will appear here as soon as they're written.</p></div>`;
  const body = `
<section class="page-hero"><div class="wrap">
  <span class="kanji-bg" aria-hidden="true">記</span>
  <span class="eyebrow reveal">Blog · Transmissions</span>
  <h1 class="h-display reveal">Notes from the <em>night shift.</em></h1>
  <p class="lede reveal">Build logs, race weekends, crashed drones and whatever I learned from them.</p>
</div></section>
<section class="section" style="padding-top:0"><div class="wrap"><div class="post-list">${cards || empty}</div></div></section>`;
  return shell(env, url, { title: "Blog", description: "Notes from the night shift: builds, races, flights and failures.", nav: "/blog/", body, path: "/blog/" });
}

export async function blogPost(env, url, slug) {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const p = await env.DB.prepare("SELECT * FROM posts WHERE slug = ? AND status = 'published'").bind(slug).first();
  if (!p) return null;
  const body = `
<article class="post">
  <header class="page-hero post-hero"><div class="wrap narrow">
    <a class="arrow-link back" href="/blog/">All posts</a>
    <div class="post-meta" style="margin-top:22px"><time datetime="${new Date(p.published_at).toISOString()}">${fmtDate(p.published_at)}</time><span>${p.read_min} min read</span></div>
    <h1 class="h-display post-title">${esc(p.title)}</h1>
    ${p.excerpt ? `<p class="lede">${esc(p.excerpt)}</p>` : ""}
  </div></header>
  ${p.cover_url ? `<div class="wrap narrow"><img class="post-hero-img" src="${esc(p.cover_url)}" alt=""></div>` : ""}
  <div class="wrap narrow prose">${p.body_html}</div>
  ${p.tags ? `<div class="wrap narrow"><div class="tags" style="margin-top:40px">${p.tags.split(",").filter(Boolean).map((t) => `<span class="tag">${esc(t.trim())}</span>`).join("")}</div></div>` : ""}
</article>`;
  return shell(env, url, { title: p.title, description: p.excerpt || p.title, nav: "/blog/", body, path: `/blog/${slug}` });
}

// ---------- admin API ----------
function readPost(b) {
  const title = str(b.title, { max: 160, required: true, name: "Title" });
  const slug = slugify(str(b.slug, { max: 80, name: "Slug" }) || title);
  if (!slug) throw new HttpError(400, "invalid", "Slug can't be empty");
  const body_md = str(b.body_md, { max: 100_000, name: "Body" });
  return {
    title, slug, body_md,
    excerpt: str(b.excerpt, { max: 300, name: "Excerpt" }),
    cover_url: httpsUrl(b.cover_url || "", "Cover image"),
    tags: str(b.tags, { max: 200, name: "Tags" }).split(",").map((t) => t.trim()).filter(Boolean).slice(0, 8).join(","),
    status: oneOf(b.status || "draft", ["draft", "published"], "Status"),
    body_html: renderMarkdown(body_md),
    read_min: readingMinutes(body_md),
  };
}

export async function adminPosts(req, env, url, id) {
  const m = req.method;
  if (m !== "GET") assertSameOrigin(req, url);
  if (m === "GET" && !id) {
    const { results } = await env.DB.prepare("SELECT id, slug, title, excerpt, cover_url, tags, status, body_md, published_at, updated_at FROM posts ORDER BY updated_at DESC").all();
    return json({ posts: results });
  }
  if (m === "POST" && id === "preview") {
    const b = await readJson(req);
    return json({ html: renderMarkdown(str(b.body_md, { max: 100_000, name: "Body" })) });
  }
  if (m === "POST" && !id) {
    const p = readPost(await readJson(req));
    const t = now();
    try {
      const r = await env.DB.prepare(
        `INSERT INTO posts (slug, title, excerpt, body_md, body_html, cover_url, tags, status, read_min, published_at, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
      ).bind(p.slug, p.title, p.excerpt, p.body_md, p.body_html, p.cover_url, p.tags, p.status, p.read_min, p.status === "published" ? t : null, t, t).run();
      return json({ ok: true, id: r.meta.last_row_id, slug: p.slug }, 201);
    } catch (e) {
      if (String(e).includes("UNIQUE")) throw new HttpError(409, "slug_taken", "A post with that slug already exists.");
      throw e;
    }
  }
  const pid = Number(id);
  if (!Number.isInteger(pid) || pid < 1) throw new HttpError(404, "not_found");
  if (m === "PUT") {
    const p = readPost(await readJson(req));
    const t = now();
    const prev = await env.DB.prepare("SELECT published_at FROM posts WHERE id = ?").bind(pid).first();
    if (!prev) throw new HttpError(404, "not_found");
    const publishedAt = p.status === "published" ? prev.published_at || t : prev.published_at;
    try {
      await env.DB.prepare(
        `UPDATE posts SET slug=?, title=?, excerpt=?, body_md=?, body_html=?, cover_url=?, tags=?, status=?, read_min=?, published_at=?, updated_at=? WHERE id=?`
      ).bind(p.slug, p.title, p.excerpt, p.body_md, p.body_html, p.cover_url, p.tags, p.status, p.read_min, publishedAt, t, pid).run();
    } catch (e) {
      if (String(e).includes("UNIQUE")) throw new HttpError(409, "slug_taken", "A post with that slug already exists.");
      throw e;
    }
    return json({ ok: true, slug: p.slug });
  }
  if (m === "DELETE") {
    await env.DB.prepare("DELETE FROM posts WHERE id = ?").bind(pid).run();
    return json({ ok: true });
  }
  throw new HttpError(405, "method_not_allowed");
}
