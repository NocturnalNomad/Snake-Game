// Zero-dependency static build: src/pages/**/*.html + src/partials -> dist/
// Each page starts with a front-matter block (--- key: value ---) then its body HTML.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, cpSync, rmSync, existsSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(root, "src");
const OUT = join(root, "dist");
const SITE = "https://nocturnalnomad.me";

const partial = (name) => readFileSync(join(SRC, "partials", `${name}.html`), "utf8");
const layout = partial("layout");

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

function parse(file) {
  const raw = readFileSync(file, "utf8");
  const m = raw.match(/^---\n([\s\S]*?)\n---\n/);
  const meta = {};
  if (m) for (const line of m[1].split("\n")) {
    const i = line.indexOf(":");
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { meta, body: m ? raw.slice(m[0].length) : raw };
}

const esc = (s = "") => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
cpSync(join(SRC, "static"), OUT, { recursive: true });

const NAV = [
  ["/", "Home", "home"],
  ["/about", "About", "about"],
  ["/projects", "Projects", "projects"],
  ["/blog/", "Blog", "blog"],
  ["/merch", "Merch", "merch"],
  ["/arcade/", "Arcade", "arcade"],
  ["/contact", "Contact", "contact"],
];

const sitemap = [];
for (const file of walk(join(SRC, "pages"))) {
  if (!file.endsWith(".html")) continue;
  const rel = relative(join(SRC, "pages"), file);
  const { meta, body } = parse(file);
  const active = meta.nav || "";
  const nav = NAV.map(([href, label, key]) =>
    `<a href="${href}"${key === active ? ' aria-current="page"' : ""} data-scramble>${label}</a>`).join("");
  const path = "/" + rel.replace(/index\.html$/, "").replace(/\.html$/, "");
  const html = layout
    .replaceAll("{{header}}", meta.header === "none" ? "" : partial("header").replace("{{nav}}", nav))
    .replaceAll("{{footer}}", meta.footer === "none" ? "" : partial("footer"))
    .replaceAll("{{title}}", esc(meta.title ? `${meta.title} — Nocturnal Nomad` : "Nocturnal Nomad — Akhil Kumar"))
    .replaceAll("{{description}}", esc(meta.description || "Akhil Kumar — robotics, embedded systems, drones and motorsport. Engineer by day, nomad by night."))
    .replaceAll("{{bodyClass}}", esc(meta.bodyClass || ""))
    .replaceAll("{{canonical}}", SITE + path)
    .replaceAll("{{scripts}}", [
      ...(meta.vendor || "").split(",").filter(Boolean).map((s) => `<script defer src="/js/vendor/${s.trim()}.min.js"></script>`),
      ...(meta.scripts || "").split(",").filter(Boolean).map((s) => `<script type="module" src="/js/${s.trim()}.js"></script>`),
    ].join("\n"))
    .replace("{{content}}", () => body)
    .replaceAll("{{year}}", String(new Date().getFullYear()));
  const dest = join(OUT, rel);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, html);
  const PRIVATE = ["404", "_shell", "admin", "account", "checkout"];
  if (!PRIVATE.some((x) => rel.startsWith(x))) sitemap.push(SITE + path);
}

sitemap.push(SITE + "/blog/");
writeFileSync(join(OUT, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap.map((u) => `  <url><loc>${u}</loc></url>`).join("\n")}\n</urlset>\n`);
writeFileSync(join(OUT, "robots.txt"), `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /account\nDisallow: /checkout\nDisallow: /api/\nDisallow: /auth/\nSitemap: ${SITE}/sitemap.xml\n`);
if (!existsSync(join(OUT, "404.html"))) throw new Error("404.html missing");
console.log(`built ${sitemap.length + 1} pages -> dist/`);
