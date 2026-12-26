// Talby website build. Node 20+.
//   node build.mjs                 -> dist/ (preview: noindex)
//   SITE_URL=https://talby.app INDEXABLE=1 node build.mjs   -> production
// Reads release/manifest.json, renders src/pages/*.html into a shared layout,
// fingerprints assets, writes sitemap.xml, robots.txt, _headers, _redirects and
// download/latest.json, then checks every internal link and asset reference.
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, statSync, copyFileSync, existsSync } from 'node:fs';
import { build, transformSync } from 'esbuild';
import { glassBundle } from './glass-build.mjs';
import { createHash } from 'node:crypto';
import { join, dirname, extname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const SRC = join(root, 'src');
const OUT = resolve(root, process.env.OUT_DIR || 'dist');
const SITE_URL = (process.env.SITE_URL || 'https://talby-site.alevizos-michael.workers.dev').replace(/\/$/, '');
const INDEXABLE = process.env.INDEXABLE === '1';
const MANIFEST_PATH = process.env.RELEASE_MANIFEST || join(root, 'release/manifest.json');
const EMAIL = 'librys2026@gmail.com';
const YEAR = 2026;

const fail = (msg) => { console.error('BUILD FAILED: ' + msg); process.exit(1); };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- Release manifest ----------
const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
function validateRelease(m) {
  if (!['pending', 'available'].includes(m.status)) fail('manifest.status must be pending or available');
  if (m.status === 'pending') { if (m.release) fail('pending manifest must have release: null'); return; }
  const r = m.release;
  if (!r) fail('available manifest needs a release object');
  for (const k of ['version', 'date']) if (!r[k]) fail('release.' + k + ' missing');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) fail('release.date must be YYYY-MM-DD');
  if (typeof r.signed !== 'boolean') fail('release.signed must be true or false (never guessed)');
  if (r.signed && !r.publisher) fail('a signed release must name the publisher shown by Windows');
  if (!Array.isArray(r.artifacts) || !r.artifacts.length) fail('release.artifacts is empty');
  for (const a of r.artifacts) {
    if (!/^https:\/\//.test(a.url || '')) fail('artifact url must be https: ' + a.url);
    if (/example|placeholder|todo|xxx/i.test(a.url)) fail('artifact url looks like a placeholder: ' + a.url);
    if (!a.url.includes(r.version)) fail('artifact url must be versioned (contain ' + r.version + '): ' + a.url);
    if (!/^[a-f0-9]{64}$/.test(a.sha256 || '')) fail('artifact sha256 must be 64 lowercase hex characters');
    if (!(Number.isInteger(a.bytes) && a.bytes > 1e6)) fail('artifact bytes must be the real byte count');
    if (!['installer', 'portable'].includes(a.kind)) fail('artifact kind must be installer or portable');
    if (a.arch !== 'x64') fail('only x64 builds exist; update the site before adding ' + a.arch);
  }
}
validateRelease(manifest);
const rel = manifest.release;
const fmtBytes = (b) => (b / 1048576).toFixed(b > 104857600 ? 0 : 1) + ' MB';
const fmtDate = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

// ---------- Assets with content hashes ----------
mkdirSync(OUT, { recursive: true });
// empty the folder instead of deleting it, so a running `wrangler dev` keeps watching it
for (const f of readdirSync(OUT)) rmSync(join(OUT, f), { recursive: true, force: true });
const assetMap = {};
// Share the desktop interaction engine without publishing Electron code or APIs.
import motion from '../scripts/motion.cjs';
mkdirSync(join(OUT,'assets/fonts'),{recursive:true});
copyFileSync(join(root,'../site/instrument-serif-latin-400-italic.woff2'),join(OUT,'assets/fonts/shore.woff2'));
const engine = motion(root) + '\n;' + glassBundle() + '\n;' + readFileSync(join(root,'../src/ui/response.js'),'utf8');
const motionUrl = '/assets/motion.' + createHash('sha256').update(engine).digest('hex').slice(0,10) + '.js';
writeFileSync(join(OUT,motionUrl),engine);
// "Try your own words": the app's real router, loaded only when a visitor uses the box. Node-only modules it
// never needs to route a sentence are replaced by empty stand-ins.
const nodeStubs = { name: 'node-stubs', setup(b) {
  b.onResolve({ filter: /^(node:.*|fs|path|os|crypto|child_process|util|events|http|https|url|stream|zlib|net|tls|electron|dns)$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ loader: 'js', contents: 'const j=(...a)=>a.join("/");const f=new Proxy(function(){return""},{get:(t,k)=>k==="join"||k==="resolve"?j:k==="__esModule"?false:k===Symbol.toPrimitive?()=>"":f,apply:()=>"",construct:()=>({})});module.exports=f;' }));
} };
const router = (await build({ stdin: { contents: "require('./router.cjs');require('../../../src/core/clock.cjs').follow(typeof navigator==='undefined'?'':navigator.language);window.talbyVerdict=require('../../../src/core/foresee.cjs').verdict;", resolveDir: join(SRC, 'try') }, bundle: true, minify: true, platform: 'browser', write: false, plugins: [nodeStubs], logLevel: 'error', format: 'iife', banner: { js: 'var process={env:{},platform:"win32",versions:{},cwd:()=>""};var Buffer={from:()=>({toString:()=>""}),alloc:()=>new Uint8Array(0),byteLength:(s)=>new TextEncoder().encode(String(s)).length,isBuffer:()=>false};' } })).outputFiles[0].text.replace(/^/, '(()=>{').replace(/$/, '})();');
const routerUrl = '/assets/router.' + createHash('sha256').update(router).digest('hex').slice(0,10) + '.js';
writeFileSync(join(OUT, routerUrl), router);
function walk(dir) { return readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; }); }
for (const file of walk(join(SRC, 'assets'))) {
  const rel = '/' + relative(SRC, file).split('\\').join('/');
  const buf = readFileSync(file);
  const hash = createHash('sha256').update(buf).digest('hex').slice(0, 10);
  const ext = extname(rel);
  // fonts keep stable names (preloaded and referenced from CSS); everything else is fingerprinted
  const out = rel.includes('/fonts/') ? rel : rel.slice(0, -ext.length) + '.' + hash + ext;
  assetMap[rel] = out;
}
const asset = (p) => assetMap[p] || fail('unknown asset ' + p);
for (const [from, to] of Object.entries(assetMap)) {
  const dest = join(OUT, to);
  mkdirSync(dirname(dest), { recursive: true });
  if (from.endsWith('.css')) {
    let css = readFileSync(join(SRC, from), 'utf8');
    css = css.replace(/url\("(\/assets\/[^"]+)"\)/g, (m, p) => `url("${asset(p)}")`);
    writeFileSync(dest, css);
  } else copyFileSync(join(SRC, from), dest);
}
// One cacheable stylesheet and one deferred script per page. Resolve fonts before hashing.
function bundle(type, names) {
  const sources = names.map(name => readFileSync(join(OUT, asset('/assets/' + name + '.' + type)), 'utf8'));
  const { code } = transformSync(sources.join(type === 'js' ? '\n;\n' : '\n'), {
    minify: true, loader: type, target: ['chrome105','safari16','firefox121'],
  });
  const url = '/assets/' + names[0] + '.' + createHash('sha256').update(code).digest('hex').slice(0,10) + '.' + type;
  writeFileSync(join(OUT, url), code);
  return url;
}
const homeAssets = ['site','landscape','signature'];
const homeStyle = bundle('css',homeAssets);
const homeScript = bundle('js',homeAssets);
// stable-name public files (favicons, og image, well-known)
for (const file of walk(join(SRC, 'public'))) {
  const dest = join(OUT, relative(join(SRC, 'public'), file));
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(file, dest);
}

// ---------- Partials ----------
const NAV = [
  ['/#features', 'Features', 'features'],
  ['/#how', 'How it works', 'how'],
  ['/#privacy', 'Privacy', 'privacy'],
  ['/#faq', 'FAQ', 'faq'],
  ['/support/', 'Support', 'support']
];
const turtle = (w = 28, h = 21, alt = '') => `<img src="${asset('/assets/img/turtle.svg')}" width="${w}" height="${h}" alt="${alt}">`;
const dlLabel = manifest.status === 'available' ? 'Download' : 'Get Talby';

function header(current) {
  const links = NAV.map(([href, label, key]) => `<a href="${href}"${key === current ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  return `<a class="skip" href="#main">Skip to content</a>
<header class="header">
  <div class="wrap bar">
    <a class="brand" href="/" aria-label="Talby home"><span class="brand-mark">${turtle()}</span>Talby</a>
    <nav class="nav" aria-label="Main">${links}</nav>
    <a class="preview-link btn btn-sm" href="/app/">App preview <span aria-hidden="true">↗</span></a>
    <div class="menu">
      <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="menu-panel" aria-label="Open menu">
        <svg class="open" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
        <svg class="close" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
      <nav class="menu-panel" id="menu-panel" aria-label="Mobile" hidden>${links}<a class="btn" href="/download/">${dlLabel} for Windows</a></nav>
    </div>
  </div>
</header>`;
}
const footer = `<footer class="footer">
  <div class="wrap">
    <div class="footer-grid">
      <div class="footer-brand">
        <a class="brand" href="/" aria-label="Talby home"><span class="brand-mark">${turtle()}</span>Talby</a>
        <p>A voice-first assistant for Windows that works on your PC first.</p>
      </div>
      <div><h2>Product</h2><ul><li><a href="/#features">Features</a></li><li><a href="/#how">How it works</a></li><li><a href="/#intelligence">AI and models</a></li><li><a href="/#why-talby">Compare Talby</a></li><li><a href="/download/">Download</a></li><li><a href="/download/#notes">Release notes</a></li></ul></div>
      <div><h2>Help</h2><ul><li><a href="/support/">Support</a></li><li><a href="/#faq">FAQ</a></li><li><a href="/download/#install">Install guide</a></li><li><a href="mailto:${EMAIL}">${EMAIL}</a></li></ul></div>
      <div><h2>Trust</h2><ul><li><a href="/privacy/">Privacy</a></li><li><a href="/terms/">Terms</a></li><li><a href="/download/#verify">Verify a download</a></li><li><a href="/support/#security">Report a security issue</a></li></ul></div>
    </div>
    <div class="footer-base" data-origin="talby-original-kestrel-7f3a"><span>© ${YEAR} Talby. Windows is a trademark of Microsoft. Talby is independent and not affiliated with Microsoft, Spotify, YouTube or OpenRouter.</span><span>No cookies. No tracking.</span></div>
  </div>
</footer>`;

function layout(meta, body) {
  const canonical = SITE_URL + meta.path;
  const title = meta.title;
  const ld = meta.ld ? `<script type="application/ld+json">${JSON.stringify(meta.ld)}</script>` : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(meta.description)}">
<link rel="canonical" href="${canonical}">
${meta.noindex || !INDEXABLE ? '<meta name="robots" content="noindex, follow">' : ''}
<meta name="theme-color" content="#f5f2ec">
<meta name="color-scheme" content="light">
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Talby">
<meta property="og:title" content="${esc(meta.ogTitle || title)}">
<meta property="og:description" content="${esc(meta.description)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${SITE_URL}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Talby's dark voice pill over a warm sand background, with the words: Just say the word.">
<meta property="og:locale" content="en_GB">
<meta name="twitter:card" content="summary_large_image">
<link rel="preload" href="/assets/fonts/inter-tight-latin.woff2" as="font" type="font/woff2" crossorigin>
${meta.path === '/' ? `<link rel="preload" href="/assets/fonts/shore.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${homeStyle}">
<script defer src="${homeScript}" data-motion-src="${motionUrl}" data-router-src="${routerUrl}"></script>` : `<link rel="stylesheet" href="${asset('/assets/site.css')}">
<script defer src="${asset('/assets/site.js')}"></script>`}
${ld}
</head>
<body>
${header(meta.current)}
<main id="main" tabindex="-1">
${body}
</main>
${footer}
</body>
</html>
`;
}

// ---------- Release-driven fragments ----------
const winIcon = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 3.5l6.5-.9v6.6H2zM9.5 2.5L18 1.3v7.9H9.5zM2 10.4h6.5V17L2 16.1zM9.5 10.4H18v7.9l-8.5-1.2z"/></svg>';
function releaseCard() {
  const p = manifest.pending;
  if (manifest.status === 'pending') {
    return `<div class="dl-card" aria-labelledby="dl-state-h">
  <div class="platform">${winIcon} Talby for Windows</div>
  <p class="dl-state"><i aria-hidden="true"></i> Not available to download yet</p>
  <h2 id="dl-state-h">${esc(p.headline)}</h2>
  <p class="muted gap-top-sm">${esc(p.message)}</p>
  <dl class="specs">
    <dt>What you'll get</dt><dd>One setup file for Windows 11 (x64), straight from this page</dd>
    <dt>Next version</dt><dd>${esc(p.nextVersion)} (${esc(manifest.channel)})</dd>
    <dt>Latest build</dt><dd>${esc(p.lastBuild)}, ${fmtDate(p.lastBuildDate)}</dd>
    <dt>Code signing</dt><dd>Not signed yet. Windows SmartScreen will show a warning until it is.</dd>
  </dl>
  <a class="btn" href="mailto:${EMAIL}?subject=${encodeURIComponent('Tell me when Talby is ready')}&amp;body=${encodeURIComponent('Hi! Please email me when the Talby preview download is ready.')}">Email me when it's ready</a>
  <p class="after">Opens your email app with a short message to ${EMAIL}. No sign-up form, no newsletter.</p>
</div>`;
  }
  const inst = rel.artifacts.find((a) => a.kind === 'installer') || rel.artifacts[0];
  const others = rel.artifacts.filter((a) => a !== inst);
  const sig = rel.signed ? `Signed by ${esc(rel.publisher)}` : 'Not code-signed. Windows SmartScreen will warn on first run; check the SHA-256 above first.';
  const art = (a, id) => `<dt>SHA-256</dt><dd class="hash"><code id="${id}">${a.sha256}</code><button class="copy-btn" type="button" data-copy="${id}" aria-label="Copy the SHA-256 checksum">Copy</button></dd>`;
  const file = esc(inst.file || inst.url.split('/').pop());
  return `<div class="dl-card" aria-labelledby="dl-state-h">
  <div class="platform">${winIcon} Talby for Windows</div>
  <p class="dl-state ok"><i aria-hidden="true"></i> ${esc(manifest.channel)} · released ${fmtDate(rel.date)}</p>
  <h2 id="dl-state-h">Talby ${esc(rel.version)}</h2>
  <a class="btn btn-lg" href="/download/windows" id="get-talby" download>${winIcon} Download for Windows</a>
  <p class="after">One file, ${fmtBytes(inst.bytes)}. Windows 11 (x64). Free, no account.</p>
  <div class="dl-next" id="dl-next" role="status" hidden><p><strong>Your download is starting.</strong> Open <span class="dl-file">${file}</span> from your browser's downloads${inst.kind === 'installer' ? ', press Install, and Talby opens by itself' : ' and Talby opens'}.</p><p>Then say: “Set a timer for ten minutes.” <a href="/download/windows" download>Didn't start? Try again</a></p></div>
  <details class="dl-facts"><summary>File details and checksum</summary><dl class="specs">
    <dt>File</dt><dd>${file}</dd>
    <dt>Format</dt><dd>${inst.kind === 'installer' ? 'Setup file (.exe), just for you, no administrator password' : 'Portable app (.exe)'}</dd>
    <dt>File size</dt><dd>${fmtBytes(inst.bytes)} (${inst.bytes.toLocaleString('en-GB')} bytes)</dd>
    ${art(inst, 'sha-main')}
    <dt>Code signing</dt><dd>${sig}</dd>
  </dl></details>
  ${others.map((a) => `<p class="after"><a href="${esc(a.url)}">${a.kind === 'portable' ? 'Portable version' : 'Other build'} (${fmtBytes(a.bytes)})</a> · SHA-256 <code>${a.sha256.slice(0, 12)}…</code></p>`).join('')}
</div>`;
}
function notesBlock() {
  const n = manifest.notes;
  return `<p class="muted">${esc(n.label)} · ${esc(n.version)} · ${fmtDate(n.date)}</p>
<ul class="notes-list">${n.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
}
function requirementsBlock() {
  return `<dl class="specs">${manifest.requirements.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
}
const heroCta = manifest.status === 'available'
  ? `<a class="btn btn-lg" href="/download/">${winIcon} Download for Windows</a>`
  : `<a class="btn btn-lg" href="/download/">${winIcon} Get Talby for Windows</a>`;
const heroNote = manifest.status === 'available'
  ? `Free. Version ${esc(rel.version)} for Windows 11 (x64). No account needed.`
  : 'Free. Windows 11 (x64). The public preview download is coming soon.';

// ---------- Pages ----------
const pages = readdirSync(join(SRC, 'pages')).filter((f) => f.endsWith('.html'));
const sitemap = [];
for (const f of pages) {
  const raw = readFileSync(join(SRC, 'pages', f), 'utf8');
  const m = raw.match(/^<!--\s*(\{[\s\S]*?\})\s*-->\n?/);
  if (!m) fail(f + ' has no meta header');
  const meta = JSON.parse(m[1]);
  let body = raw.slice(m[0].length)
    .replace(/\{\{asset:([^}]+)\}\}/g, (_, p) => asset(p))
    .replace(/\{\{turtle\}\}/g, turtle(36, 27))
    .replace(/\{\{email\}\}/g, EMAIL)
    .replace(/\{\{release-card\}\}/g, releaseCard)
    .replace(/\{\{release-notes\}\}/g, notesBlock)
    .replace(/\{\{requirements\}\}/g, requirementsBlock)
    .replace(/\{\{hero-cta\}\}/g, heroCta)
    .replace(/\{\{hero-note\}\}/g, heroNote)
    .replace(/\{\{win-icon\}\}/g, winIcon);
  if (meta.ld === 'app') meta.ld = {
    '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'Talby',
    operatingSystem: 'Windows 11', applicationCategory: 'UtilitiesApplication',
    description: meta.description, url: SITE_URL + '/',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
    ...(rel ? { softwareVersion: rel.version, downloadUrl: SITE_URL + '/download/' } : {})
  };
  if (/\{\{[^}]+\}\}/.test(body)) fail(f + ' has an unreplaced token: ' + body.match(/\{\{[^}]+\}\}/)[0]);
  const outFile = meta.path === '/404' ? join(OUT, '404.html') : join(OUT, meta.path, 'index.html');
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, layout(meta, body));
  if (!meta.noindex) sitemap.push(meta.path);
}

// ---------- SEO + hosting files ----------
writeFileSync(join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemap.sort().map((p) => `  <url><loc>${SITE_URL}${p}</loc></url>`).join('\n')}
</urlset>
`);
// Copying tools that announce themselves are asked to stay out; search engines are not affected.
const COPIERS = ['FirecrawlAgent', 'CCBot', 'Bytespider', 'Diffbot', 'img2dataset', 'HTTrack', 'WebCopier'];
writeFileSync(join(OUT, 'robots.txt'), INDEXABLE
  ? `${COPIERS.map((bot) => `User-agent: ${bot}\nDisallow: /\n`).join('\n')}\nUser-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`
  : `# Preview deployment: not for search engines yet.\nUser-agent: *\nDisallow: /\n`);

const csp = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; upgrade-insecure-requests";
writeFileSync(join(OUT, '_headers'), `/*
  Content-Security-Policy: ${csp}
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()
  Cross-Origin-Opener-Policy: same-origin
${INDEXABLE ? '' : '  X-Robots-Tag: noindex\n'}
/assets/*
  Cache-Control: public, max-age=31536000, immutable

/download/latest.json
  Access-Control-Allow-Origin: *
  Cache-Control: public, max-age=300
  Content-Type: application/json; charset=utf-8
`);

// /download/windows is the one stable link: it points at the current versioned installer,
// or back to the download page while nothing is published, so it is never a dead link.
const inst = rel && (rel.artifacts.find((a) => a.kind === 'installer') || rel.artifacts[0]);
writeFileSync(join(OUT, '_redirects'), [
  inst ? `/download/windows ${inst.url} 302` : '/download/windows /download/ 302',
  '/download.html /download/ 301',
  '/privacy-policy /privacy/ 301',
  '/terms-of-use /terms/ 301',
  '/contact /support/ 301',
  ''
].join('\n'));

// Public release manifest for the app, the site and anyone verifying a download
mkdirSync(join(OUT, 'download'), { recursive: true });
writeFileSync(join(OUT, 'download/latest.json'), JSON.stringify({
  product: 'Talby', status: manifest.status, channel: manifest.channel,
  ...(rel ? { version: rel.version, date: rel.date, signed: rel.signed, publisher: rel.publisher || null,
    artifacts: rel.artifacts.map(({ kind, arch, url, bytes, sha256, file }) => ({ kind, os: 'windows', arch, file: file || url.split('/').pop(), url, bytes, sha256 })) }
    : { nextVersion: manifest.pending.nextVersion }),
  releaseNotes: SITE_URL + '/download/#notes'
}, null, 2) + '\n');

// security.txt (RFC 9116), expiring within a year of the build
const expires = new Date(Date.now() + 330 * 864e5).toISOString().replace(/\.\d+Z$/, 'Z');
mkdirSync(join(OUT, '.well-known'), { recursive: true });
writeFileSync(join(OUT, '.well-known/security.txt'), `Contact: mailto:${EMAIL}\nExpires: ${expires}\nPreferred-Languages: en\nCanonical: ${SITE_URL}/.well-known/security.txt\nPolicy: ${SITE_URL}/support/#security\n`);

// ---------- Self-check: every internal link and asset must resolve ----------
// Standalone, simulated workspace. It uses no Electron APIs or real user data.
const workspace = readFileSync(join(SRC, 'workspace.html'), 'utf8')
  .replace(/\{\{asset:([^}]+)\}\}/g, (_, file) => asset(file));
mkdirSync(join(OUT, 'app'), { recursive: true });
writeFileSync(join(OUT, 'app/index.html'), workspace.replace('</head>', '<script defer src="' + motionUrl + '"></script></head>'));

const htmlFiles = walk(OUT).filter((f) => f.endsWith('.html'));
const exists = (p) => {
  const clean = decodeURIComponent(p.split('#')[0].split('?')[0]);
  if (clean === '/download/windows') return true; // _redirects
  if (['/download.html', '/privacy-policy', '/terms-of-use', '/contact'].includes(clean)) return true;
  const f = join(OUT, clean);
  return existsSync(f) && statSync(f).isFile() || existsSync(join(f, 'index.html'));
};
let problems = [];
for (const f of htmlFiles) {
  const html = readFileSync(f, 'utf8');
  for (const [, url] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (/^(https?:|mailto:|#)/.test(url)) continue;
    if (!url.startsWith('/')) { problems.push(`${relative(OUT, f)}: relative url ${url}`); continue; }
    if (!exists(url)) problems.push(`${relative(OUT, f)}: missing ${url}`);
  }
  for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) if (!html.includes(`id="${id}"`)) problems.push(`${relative(OUT, f)}: missing anchor #${id}`);
  for (const [, path, id] of html.matchAll(/href="(\/[^"#]*)#([^"]+)"/g)) {
    const target = path.endsWith('/') ? join(OUT, path, 'index.html') : join(OUT, path);
    if (existsSync(target) && !readFileSync(target, 'utf8').includes(`id="${id}"`)) problems.push(`${relative(OUT, f)}: ${path} has no #${id}`);
  }
  if ((html.match(/<h1[\s>]/g) || []).length !== 1) problems.push(`${relative(OUT, f)}: needs exactly one h1`);
  for (const [img] of html.matchAll(/<img\b[^>]*>/g)) if (!/\salt="/.test(img)) problems.push(`${relative(OUT, f)}: img without alt`);
  if (/lorem|TODO|\[\[|placeholder/i.test(html.replace(/placeholder-?[a-z]*=/g, ''))) problems.push(`${relative(OUT, f)}: placeholder text`);
}
if (problems.length) fail('\n  ' + problems.join('\n  '));

const files = walk(OUT);
const big = files.filter((f) => statSync(f).size > 25 * 1048576);
if (big.length) fail('asset over the 25 MiB Workers/Pages limit: ' + big.join(', '));
if (files.length > 20000) fail('more than 20,000 files');
const total = files.reduce((s, f) => s + statSync(f).size, 0);
console.log(`Built ${htmlFiles.length} pages, ${files.length} files, ${(total / 1024).toFixed(0)} KB -> ${relative(root, OUT)}/  (site ${SITE_URL}, ${INDEXABLE ? 'indexable' : 'noindex preview'}, release ${manifest.status})`);
