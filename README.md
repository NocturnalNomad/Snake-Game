# nocturnalnomad.me

Personal site of Akhil Kumar (Nocturnal Nomad): an ASCII samurai you can play, a logo reveal, resume, projects, blog, merch and the original arcade.

Runs on **Cloudflare Workers**. It serves static assets today; Workers + D1 + R2 will add login, the blog editor and the shop next.

## Structure
```
src/pages/         page bodies with a small front-matter block (title, nav, scripts…)
src/partials/      layout, header, footer
src/static/        css, js, images, arcade games, _headers (security headers)
scripts/build.mjs  zero-dependency build → dist/
wrangler.jsonc     Cloudflare Worker config
```

## Key scripts
- `js/intro.js`: logo reveal (glyph storm → ASCII → glitch → title). Replay it with `/?intro`.
- `js/samurai.js`: the interactive ASCII street on the home page.
- `js/death.js`: the 404 page.

## Develop
```
npm install
npm run dev      # build + wrangler dev
npm run deploy   # build + deploy to Cloudflare
```
