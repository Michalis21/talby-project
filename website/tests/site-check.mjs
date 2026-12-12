// Talby website: end-to-end check in a real browser against the real Cloudflare asset router.
//
//   node build.mjs && node tests/site-check.mjs
//
// Starts `wrangler dev` on dist/ (the same routing, headers and redirects as production),
// then checks every page at phone and desktop sizes: status codes, accessibility (axe-core,
// WCAG 2.2 AA), headings, alt text, overflow, console errors, third-party requests, page weight,
// the mobile menu by keyboard, the site without JavaScript, reduced motion, security headers,
// redirects, robots, sitemap, security.txt and the download manifest.
//
// Needs the extra dev tools that CI installs (they are not in package.json so the Cloudflare
// deploy stays small):  npm install --no-save axe-core@4.14.1 playwright-core@1.64.1
// Chrome: TALBY_CHROME=<path>, otherwise the installed Google Chrome.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

const PORT = Number(process.env.SITE_PORT || 8799);
const BASE = `http://127.0.0.1:${PORT}`;
const EMAIL = 'librys2026@gmail.com';
const PAGES = ['/', '/download/', '/support/', '/privacy/', '/terms/'];
const VIEWPORTS = [{ name: 'phone', width: 390, height: 844 }, { name: 'tablet', width: 820, height: 1180 }, { name: 'desktop', width: 1440, height: 900 }];
// Budget per page after scrolling to the end: every byte the browser loads, uncompressed.
const PAGE_BUDGET = { '/': 250_000, default: 160_000 };

const failures = [];
const passes = [];
const check = (ok, label, detail = '') => { (ok ? passes : failures).push(label + (ok || !detail ? '' : ' — ' + detail)); };

// ---------- serve dist/ with the real router ----------
const wrangler = spawn(process.execPath, [join(root, 'node_modules/wrangler/bin/wrangler.js'), 'dev', '--port', String(PORT), '--ip', '127.0.0.1', '--log-level', 'warn'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
let wranglerLog = '';
wrangler.stdout.on('data', (d) => { wranglerLog += d; });
wrangler.stderr.on('data', (d) => { wranglerLog += d; });
const stop = () => { try { wrangler.kill('SIGTERM'); } catch {} };
process.on('exit', stop);

async function waitForServer() {
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch(BASE + '/'); if (r.status === 200) return; } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('wrangler dev did not start:\n' + wranglerLog);
}

const get = (path, opts = {}) => fetch(BASE + path, { redirect: 'manual', ...opts });

async function httpChecks() {
  for (const p of PAGES) {
    const r = await get(p);
    check(r.status === 200, `${p} answers 200`, String(r.status));
    const h = r.headers;
    check(/default-src 'self'/.test(h.get('content-security-policy') || ''), `${p} has a self-only Content-Security-Policy`);
    check(/max-age=\d{7,}/.test(h.get('strict-transport-security') || ''), `${p} sends HSTS`);
    check(h.get('x-content-type-options') === 'nosniff', `${p} sends nosniff`);
    check(!!h.get('referrer-policy'), `${p} sends a Referrer-Policy`);
    check(!!h.get('permissions-policy') && /microphone=\(\)/.test(h.get('permissions-policy')), `${p} blocks microphone use in Permissions-Policy`);
    check(!h.get('set-cookie'), `${p} sets no cookie`);
  }
  const nf = await get('/this-page-does-not-exist');
  check(nf.status === 404, 'unknown paths answer a real 404', String(nf.status));
  check(/Talby/.test(await nf.text()), 'the 404 page is the Talby 404 page');

  for (const p of ['/download', '/support', '/privacy', '/terms']) {
    const r = await get(p);
    check([301, 307, 308].includes(r.status) && r.headers.get('location')?.endsWith(p + '/'), `${p} redirects to ${p}/`, `${r.status} ${r.headers.get('location')}`);
  }

  const manifest = JSON.parse(readFileSync(join(root, 'release/manifest.json'), 'utf8'));
  const win = await get('/download/windows');
  if (manifest.status === 'available') {
    const url = manifest.release.artifacts.find((a) => a.kind === 'installer')?.url;
    check(win.status === 302 && win.headers.get('location') === url, '/download/windows redirects to the current installer', `${win.status} ${win.headers.get('location')}`);
  } else {
    check(win.status === 302 && /\/download\/$/.test(win.headers.get('location') || ''), '/download/windows goes back to /download/ while nothing is published', `${win.status} ${win.headers.get('location')}`);
  }
  const latest = await get('/download/latest.json');
  const lj = await latest.json().catch(() => null);
  check(latest.status === 200 && lj && lj.status === manifest.status, '/download/latest.json mirrors the release manifest');

  const assetsCss = (await (await get('/')).text()).match(/\/assets\/site\.[a-f0-9]{10}\.css/)?.[0];
  check(!!assetsCss, 'the stylesheet is fingerprinted');
  if (assetsCss) {
    const cc = (await get(assetsCss)).headers.get('cache-control') || '';
    check(/max-age=31536000/.test(cc) && /immutable/.test(cc), 'fingerprinted assets are cached for a year', cc);
  }
  const htmlCache = (await get('/')).headers.get('cache-control') || '';
  check(!/immutable/.test(htmlCache), 'HTML is never cached as immutable', htmlCache);

  const robots = await (await get('/robots.txt')).text();
  const indexable = process.env.INDEXABLE === '1';
  check(indexable ? /Allow: \/|Disallow:\s*$/m.test(robots) && /Sitemap: https:\/\//.test(robots) : /Disallow: \//.test(robots), `robots.txt matches ${indexable ? 'production' : 'preview'} mode`);
  const home = await get('/');
  const xrt = home.headers.get('x-robots-tag') || '';
  check(indexable ? !/noindex/.test(xrt) : /noindex/.test(xrt), `X-Robots-Tag matches ${indexable ? 'production' : 'preview'} mode`, xrt);
  const sitemap = await (await get('/sitemap.xml')).text();
  for (const p of PAGES) check(sitemap.includes(p === '/' ? '/</loc>' : p + '</loc>'), `sitemap lists ${p}`);
  check(!/404/.test(sitemap), 'sitemap leaves out the 404 page');

  const sec = await get('/.well-known/security.txt');
  const st = await sec.text();
  const expires = st.match(/^Expires:\s*(.+)$/m)?.[1];
  check(sec.status === 200 && st.includes('mailto:' + EMAIL), 'security.txt names the Talby contact');
  check(!!expires && new Date(expires) > new Date(Date.now() + 30 * 864e5), 'security.txt has not expired and will not for 30 days', expires);

  const wm = await get('/site.webmanifest');
  check(wm.status === 200 && !!(await wm.json().catch(() => null))?.icons?.length, 'web manifest loads with icons');
  for (const p of ['/favicon.ico', '/favicon.svg', '/apple-touch-icon.png', '/og.png']) check((await get(p)).status === 200, `${p} loads`);
}

async function browserChecks(browser) {
  const report = [];
  for (const vp of VIEWPORTS) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    for (const p of [...PAGES, '/missing-page/']) {
      const page = await context.newPage();
      const consoleErrors = [];
      const external = [];
      const failed = [];
      let bytes = 0;
      page.on('console', (m) => { if (m.type() === 'error' && !(p === '/missing-page/' && m.location().url === BASE + p)) consoleErrors.push(m.text()); });
      page.on('pageerror', (e) => consoleErrors.push(String(e)));
      page.on('request', (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith('data:')) external.push(r.url()); });
      page.on('requestfailed', (r) => failed.push(r.url()));
      const res = await page.goto(BASE + p, { waitUntil: 'load' });
      await page.evaluate(async () => { // scroll through so lazy images and reveals load
        for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); }
        window.scrollTo(0, 0);
      });
      await page.waitForLoadState('networkidle');
      bytes = await page.evaluate(() => performance.getEntries().filter((e) => 'decodedBodySize' in e).reduce((n, e) => n + e.decodedBodySize, 0));
      const tag = `${p} @${vp.name}`;
      check(res.status() === (p === '/missing-page/' ? 404 : 200), `${tag} status`, String(res.status()));
      check(!consoleErrors.length, `${tag} has no console errors`, consoleErrors.join(' | '));
      check(!external.length, `${tag} makes no third-party requests`, external.join(' '));
      check(!failed.length, `${tag} has no failed requests`, failed.join(' '));

      const dom = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        h1: document.querySelectorAll('h1').length,
        title: document.title,
        desc: document.querySelector('meta[name=description]')?.content || '',
        canonical: document.querySelector('link[rel=canonical]')?.href || '',
        lang: document.documentElement.lang,
        imgsNoAlt: [...document.images].filter((i) => !i.hasAttribute('alt')).map((i) => i.src),
        brokenImgs: [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && !i.src.startsWith('data:')).map((i) => i.src),
        mailtos: [...document.querySelectorAll('a[href^="mailto:"]')].map((a) => a.getAttribute('href').replace(/^mailto:/, '').split('?')[0]),
        externalLinks: [...document.querySelectorAll('a[href^="http"]')].filter((a) => new URL(a.href).origin !== location.origin).map((a) => ({ href: a.href, rel: a.rel })),
        internal: [...new Set([...document.querySelectorAll('a[href^="/"]')].map((a) => a.getAttribute('href')))],
        smallTargets: [...document.querySelectorAll('a.btn, button, summary, .nav-toggle')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.height < 24 || r.width < 24); }).map((el) => el.textContent.trim().slice(0, 30)),
        headingSkips: (() => { let last = 0; const bad = []; for (const h of document.querySelectorAll('h1,h2,h3,h4,h5,h6')) { const n = +h.tagName[1]; if (last && n > last + 1) bad.push(h.textContent.trim().slice(0, 40)); last = n; } return bad; })(),
      }));
      check(dom.overflow <= 0, `${tag} has no horizontal scroll`, `${dom.overflow}px`);
      check(dom.h1 === 1, `${tag} has exactly one h1`, String(dom.h1));
      check(!dom.headingSkips.length, `${tag} never skips a heading level`, dom.headingSkips.join(', '));
      check(dom.lang === 'en', `${tag} declares English`);
      check(dom.title.length >= 10 && dom.title.length <= 65, `${tag} title is 10–65 characters`, dom.title);
      check(dom.desc.length >= 50 && dom.desc.length <= 170, `${tag} meta description is 50–170 characters`, String(dom.desc.length));
      if (p !== '/missing-page/') check(/^https:\/\//.test(dom.canonical), `${tag} has an absolute canonical URL`, dom.canonical);
      check(!dom.imgsNoAlt.length, `${tag} every image has alt text`, dom.imgsNoAlt.join(' '));
      check(!dom.brokenImgs.length, `${tag} every image loads`, dom.brokenImgs.join(' '));
      check(dom.mailtos.every((m) => m === EMAIL), `${tag} every email link goes to ${EMAIL}`, dom.mailtos.join(' '));
      check(dom.externalLinks.every((l) => /noopener/.test(l.rel) && /noreferrer/.test(l.rel)), `${tag} external links use noopener noreferrer`, JSON.stringify(dom.externalLinks));
      check(!dom.smallTargets.length, `${tag} buttons are at least 24×24 px (WCAG 2.5.8)`, dom.smallTargets.join(', '));
      for (const href of dom.internal) {
        const path = href.split('#')[0] || p;
        const r = await get(path);
        check(r.status < 400, `${tag} link ${href} resolves`, String(r.status));
        const hash = href.split('#')[1];
        if (hash) {
          const html = await (await fetch(BASE + path)).text();
          check(html.includes(`id="${hash}"`), `${tag} link ${href} lands on its section`);
        }
      }

      await page.evaluate(axeSource);
      const axe = await page.evaluate(async () => {
        const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } });
        return r.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`);
      });
      check(!axe.length, `${tag} has no axe-core WCAG 2.2 AA violations`, axe.join(' | '));

      if (vp.name === 'phone' && p !== '/missing-page/') {
        const budget = PAGE_BUDGET[p] || PAGE_BUDGET.default;
        check(bytes <= budget, `${tag} downloads ${Math.round(bytes / 1024)} KB (budget ${Math.round(budget / 1024)} KB)`, `${bytes} bytes`);
        report.push([p, bytes]);
      }
      await page.close();
    }
    await context.close();
  }
  return report;
}

async function behaviourChecks(browser) {
  // The standalone workspace is a website simulation, never a native integration.
  {
    const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(BASE + '/');
    const slider = page.locator('.slider input');
    await slider.focus();
    await page.keyboard.press('End');
    check(await slider.inputValue() === '100', 'comparison responds to keyboard');
    await page.keyboard.press('Home');
    check(await slider.evaluate(el => el.parentNode.style.getPropertyValue('--pct') === '0%'), 'divider follows range');
    check(await page.locator('.field').evaluate(el => !el.getAnimations({subtree:true}).some(a => a.playState === 'running')), 'landscape honours reduced motion');
    await page.locator('.preview-link').click();
    await page.waitForURL(BASE + '/app/');
    check(await page.locator('meta[name=robots]').getAttribute('content') === 'noindex', 'sample workspace is noindex');
    const policy = await page.evaluate(() => document.featurePolicy?.allowsFeature('microphone'));
    check(policy === false, 'workspace cannot access the microphone');
    await page.locator('#theme').click();
    check(await page.locator('html.dark').count() === 1, 'preview toggles the theme');
    await page.locator('#mic').click();
    await page.waitForSelector('.counting', { timeout: 8000 });
    check(await page.locator('.counting').isVisible(), 'sample voice request creates an in-page timer');
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'workspace fits a phone');
    await page.locator('.topbar a').click();
    await page.waitForURL(BASE + '/');
    check(!errors.length, 'workspace round trip has no errors', errors.join(' | '));
    await ctx.close();
  }
  // Mobile menu: keyboard operable, Escape closes it and returns focus.
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await page.goto(BASE + '/');
    const toggle = page.locator('button[aria-controls][aria-expanded]').first();
    check(await toggle.isVisible(), 'phone: the menu button is visible');
    await toggle.focus();
    await page.keyboard.press('Enter');
    check((await toggle.getAttribute('aria-expanded')) === 'true', 'phone: Enter opens the menu');
    const menuId = await toggle.getAttribute('aria-controls');
    check(await page.locator('#' + menuId).isVisible(), 'phone: the opened menu is visible');
    await page.keyboard.press('Escape');
    check((await toggle.getAttribute('aria-expanded')) === 'false', 'phone: Escape closes the menu');
    check(await toggle.evaluate((el) => el === document.activeElement), 'phone: focus returns to the menu button');
    await ctx.close();
  }
  // Skip link is the first tab stop and moves focus to main content.
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(BASE + '/');
    await page.keyboard.press('Tab');
    const first = await page.evaluate(() => ({ text: document.activeElement.textContent.trim(), href: document.activeElement.getAttribute('href') }));
    check(/skip/i.test(first.text) && first.href?.startsWith('#'), 'the first Tab reaches the skip link', JSON.stringify(first));
    // Focus is always visible.
    const outline = await page.evaluate(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2; });
    check(outline, 'focused links show a visible outline of at least 2 px');
    // FAQ opens by keyboard.
    const summary = page.locator('#faq summary').first();
    await summary.focus();
    await page.keyboard.press('Enter');
    check(await summary.evaluate((el) => el.parentElement.open), 'FAQ answers open from the keyboard');
    await ctx.close();
  }
  // Without JavaScript every page still shows its content and the download state.
  {
    const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    for (const p of PAGES) {
      await page.goto(BASE + p);
      const visible = await page.evaluate(() => { const h = document.querySelector('h1'); const r = h.getBoundingClientRect(); return r.height > 0 && getComputedStyle(h).visibility !== 'hidden' && getComputedStyle(h).opacity !== '0'; });
      check(visible, `no JavaScript: ${p} shows its heading`);
      const hidden = await page.evaluate(() => [...document.querySelectorAll('[data-reveal]')].filter((el) => getComputedStyle(el).opacity === '0').length);
      check(hidden === 0, `no JavaScript: ${p} hides no content behind reveal animations`, String(hidden));
    }
    await ctx.close();
  }
  // Reduced motion: nothing auto-animates.
  {
    const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(BASE + '/');
    await page.waitForTimeout(300);
    const running = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && (a.effect?.getComputedTiming().iterations === Infinity || (a.effect?.getComputedTiming().duration || 0) > 600)).length);
    check(running === 0, 'reduced motion: no long or looping animations run', String(running));
    const html = await page.content();
    check(!/autoplay/i.test(html), 'no media autoplays');
    await ctx.close();
  }
}

// Lighthouse on the throttled mobile profile, with the same scores asked of every release.
async function lighthouseChecks() {
  const { default: lighthouse } = await import('lighthouse');
  const chromeLauncher = await import('chrome-launcher');
  const chrome = await chromeLauncher.launch({ chromePath: process.env.TALBY_CHROME || undefined, chromeFlags: ['--headless=new', '--no-sandbox'] });
  const min = { performance: 0.9, accessibility: 1, 'best-practices': 0.95, seo: process.env.INDEXABLE === '1' ? 1 : 0.6 };
  const scores = {};
  try {
    for (const p of ['/', '/download/', '/privacy/']) {
      // A headless run now and then returns no paint metrics (NO_FCP); measure such a page once more
      // before judging it, and report a missing metric as a failed check instead of crashing.
      const measured = (run) => Number.isFinite(run?.lhr?.audits?.['largest-contentful-paint']?.numericValue) && Number.isFinite(run?.lhr?.audits?.['cumulative-layout-shift']?.numericValue);
      let r = await lighthouse(BASE + p, { port: chrome.port, output: 'json', logLevel: 'error', onlyCategories: Object.keys(min) });
      if (!measured(r)) r = await lighthouse(BASE + p, { port: chrome.port, output: 'json', logLevel: 'error', onlyCategories: Object.keys(min) });
      if (!measured(r)) { check(false, `Lighthouse ${p} measured the page`, r?.lhr?.runtimeError?.message || ['largest-contentful-paint', 'cumulative-layout-shift'].map((id) => `${id}: ${r?.lhr?.audits?.[id]?.errorMessage || r?.lhr?.audits?.[id]?.scoreDisplayMode || 'missing'}`).join(', ')); continue; }
      const c = r.lhr.categories;
      scores[p] = Object.fromEntries(Object.keys(min).map((k) => [k, Math.round(c[k].score * 100)]));
      scores[p].lcp = Math.round(r.lhr.audits['largest-contentful-paint'].numericValue);
      scores[p].cls = +r.lhr.audits['cumulative-layout-shift'].numericValue.toFixed(3);
      for (const [k, v] of Object.entries(min)) check(c[k].score >= v, `Lighthouse ${p} ${k} ${Math.round(c[k].score * 100)} (needs ${v * 100})`, JSON.stringify(scores[p]));
      check(scores[p].lcp <= 2500 && scores[p].cls <= 0.1, `Lighthouse ${p} Core Web Vitals: LCP ${scores[p].lcp} ms, CLS ${scores[p].cls}`);
    }
  } finally { await chrome.kill(); }
  return scores;
}

let exitCode = 0;
let lighthouseScores = null;
try {
  await waitForServer();
  await httpChecks();
  const browser = await chromium.launch(process.env.TALBY_CHROME ? { executablePath: process.env.TALBY_CHROME } : { channel: 'chrome' });
  try {
    const weights = await browserChecks(browser);
    await behaviourChecks(browser);
    if (process.env.LIGHTHOUSE === '1') lighthouseScores = await lighthouseChecks();
    if (process.env.SITE_REPORT) {
      mkdirSync(dirname(process.env.SITE_REPORT), { recursive: true });
      writeFileSync(process.env.SITE_REPORT, JSON.stringify({ when: new Date().toISOString(), passes: passes.length, failures, weights: Object.fromEntries(weights), lighthouse: lighthouseScores }, null, 2));
    }
  } finally { await browser.close(); }
} catch (e) {
  failures.push('check crashed: ' + (e.stack || e));
} finally { stop(); }

console.log(`Website check: ${passes.length} passed, ${failures.length} failed.`);
for (const f of failures) console.log('  FAIL ' + f);
if (failures.length) exitCode = 1;
process.exit(exitCode);
