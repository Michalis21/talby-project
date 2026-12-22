# Talby website

The public website for Talby, the voice assistant for Windows. Static HTML and CSS with a Node build and local GSAP and Lenis assets, hosted on **Cloudflare Workers static assets** (Free plan).

Run commands in `website/` from a full checkout. The build reuses the repository’s italic font, motion loader and response module. The desktop install also generates its own local vendor script with `node scripts/motion.cjs` during npm postinstall.

## Commands

```bash
npm ci                 # Wrangler, GSAP and Lenis
npm run build          # -> dist/ (noindex preview by default)
npm test               # builds, then checks the download page in both release states
npm run dev            # local server at http://127.0.0.1:8788 with the real Cloudflare routing
npm run deploy         # build + deploy to Cloudflare (needs `npx wrangler login` once)
```

Production build for a custom domain, once it is approved:

```bash
SITE_URL=https://<domain> INDEXABLE=1 npm run deploy
```

## Automatic deploys

The `talby-site` Worker is connected to this repository with Cloudflare Workers Builds (Free plan, 3,000 build minutes a month). Every push to `main` that touches `website/` builds and deploys the site, so no PC is needed.

| Setting | Value |
| --- | --- |
| Root directory | `website` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |

The Worker name in Cloudflare must stay `talby-site`, matching `wrangler.jsonc`.

`SITE_URL` sets canonical URLs, Open Graph URLs, the sitemap and security.txt. Without `INDEXABLE=1` every page is `noindex` and robots.txt disallows crawling, so a preview never competes with the real site in search.

## How it is put together

| Path | What |
| --- | --- |
| `src/pages/*.html` | Page bodies. A JSON comment on line 1 holds path, title and description. |
| `src/assets/` | CSS, JS, images, font. Fingerprinted at build time and cached for a year. |
| `src/public/` | Stable-name files: favicons, `og.png`, web manifest. |
| `release/manifest.json` | **The only place the download state lives.** |
| `build.mjs` | Layout, release rendering, `_headers`, `_redirects`, sitemap, robots, `download/latest.json`, `security.txt`, and a link/alt/heading self-check that fails the build. |
| `wrangler.jsonc` | Assets-only Worker: no Worker script runs, so requests are free and unlimited. |

## Publishing a release

1. Build and test the installer on Windows (`npm run dist` in the app repo).
2. Get its size and checksum: `Get-FileHash .\Talby-Setup-<v>.exe -Algorithm SHA256` and `(Get-Item .\Talby-Setup-<v>.exe).Length`.
3. Upload it to a **versioned** path (R2 or GitHub Releases, see OWNER_GUIDE.md).
4. In `release/manifest.json` set `"status": "available"` and fill `release` (version, date, `signed: true|false`, artifacts with url, bytes, sha256). The build refuses placeholders, http links, unversioned URLs, a missing checksum or size, and an unstated signing state.
5. `npm test && npm run deploy`, then download from the live site and compare the checksum.

`/download/windows` is the one stable link: it redirects to the current versioned installer, or back to `/download/` while nothing is published.
