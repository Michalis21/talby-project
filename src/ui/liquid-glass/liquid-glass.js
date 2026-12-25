/* Talby Liquid Glass: vanilla, zero-dependency refraction for Chromium (Electron).
 * Technique: SVG feDisplacementMap used as backdrop-filter, driven by a squircle
 * bezel displacement map (after kube.io "Liquid Glass in the Browser", MIT-style
 * idea; this code is original). Falls back to frosted blur whenever refraction is
 * unavailable, unnecessary or unwanted (see shouldRefract). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TalbyLens = root.TalbyGlass = factory(); // TalbyLens stays when the motion bundle reuses the name
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const mapCache = new Map();
  let host = null, seq = 0;

  /* Squircle bezel profile: 0 at the rim, 1 at the flat interior. */
  const profile = (t) => Math.pow(1 - Math.pow(1 - t, 4), 0.25);

  /* Signed distance from inside a rounded rect to its edge (>=0 inside). */
  function edgeDistance(x, y, w, h, r) {
    const cx = Math.min(Math.max(x, r), w - r), cy = Math.min(Math.max(y, r), h - r);
    const dx = x - cx, dy = y - cy;
    if (dx === 0 && dy === 0) return Math.min(x, y, w - x, h - y);
    return r - Math.hypot(dx, dy);
  }

  /* Pure function: RGBA bytes of the displacement map. Neutral = 128,128. */
  function displacementData(w, h, radius, bezel) {
    const r = Math.min(radius, w / 2, h / 2), b = Math.max(1, Math.min(bezel, Math.min(w, h) / 2));
    const out = new Uint8ClampedArray(w * h * 4);
    const eps = 0.01;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const px = x + 0.5, py = y + 0.5;
      const d = edgeDistance(px, py, w, h, r);
      let ox = 0, oy = 0;
      if (d >= 0 && d < b) {
        const t = d / b;
        const slope = (profile(Math.min(1, t + eps)) - profile(Math.max(0, t - eps))) / (2 * eps);
        const mag = Math.min(1, slope / 2) * Math.pow(1 - t, 0.7); // strongest at the rim, fades to the flat interior
        // inward normal of the distance field
        const gx = edgeDistance(px + 0.5, py, w, h, r) - edgeDistance(px - 0.5, py, w, h, r);
        const gy = edgeDistance(px, py + 0.5, w, h, r) - edgeDistance(px, py - 0.5, w, h, r);
        const n = Math.hypot(gx, gy) || 1;
        ox = (gx / n) * mag; oy = (gy / n) * mag;
      }
      out[i] = Math.round(128 + ox * 127); out[i + 1] = Math.round(128 + oy * 127);
      out[i + 2] = 128; out[i + 3] = 255;
    }
    return out;
  }

  function mapUrl(w, h, radius, bezel) {
    const key = [w, h, radius, bezel].join('|');
    if (mapCache.has(key)) return mapCache.get(key);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.putImageData(new ImageData(displacementData(w, h, radius, bezel), w, h), 0, 0);
    const url = c.toDataURL('image/png');
    if (mapCache.size > 48) mapCache.delete(mapCache.keys().next().value);
    mapCache.set(key, url);
    return url;
  }

  /* Refract only when it is both possible and welcome. */
  function shouldRefract(env) {
    env = env || {};
    const doc = env.document || (typeof document !== 'undefined' ? document : null);
    if (!doc) return false;
    const win = env.window || (typeof window !== 'undefined' ? window : null);
    const mq = (q) => !!(win && win.matchMedia && win.matchMedia(q).matches);
    if (mq('(prefers-reduced-transparency: reduce)')) return false;
    if (mq('(prefers-contrast: more)') || mq('(forced-colors: active)')) return false;
    if (doc.documentElement.dataset.surfaces === 'opaque') return false;
    if (doc.documentElement.dataset.glass === 'frosted') return false;
    return !!(win && win.CSS && win.CSS.supports && win.CSS.supports('backdrop-filter', 'url(#a)') &&
      /Chrome\/|Electron\//.test(win.navigator.userAgent));
  }

  function ensureHost() {
    if (host && host.isConnected) return host;
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', '0'); svg.setAttribute('height', '0');
    svg.setAttribute('aria-hidden', 'true'); svg.style.cssText = 'position:absolute;pointer-events:none';
    svg.appendChild(document.createElementNS(SVG_NS, 'defs'));
    document.body.appendChild(svg);
    return (host = svg);
  }

  function apply(el, opts) {
    const o = Object.assign({ radius: 22, bezel: 20, refraction: 22, blur: 1.5, saturate: 1.5 }, opts || {});
    el.classList.add('lg-glass');
    if (!shouldRefract()) { el.classList.add('lg-frosted'); return { destroy() {} }; }
    const id = 'lg-f' + (++seq);
    const defs = ensureHost().firstChild;
    const f = document.createElementNS(SVG_NS, 'filter');
    f.setAttribute('id', id); f.setAttribute('color-interpolation-filters', 'sRGB');
    f.setAttribute('x', '0'); f.setAttribute('y', '0'); f.setAttribute('width', '100%'); f.setAttribute('height', '100%');
    const img = document.createElementNS(SVG_NS, 'feImage'); img.setAttribute('result', 'map');
    img.setAttribute('preserveAspectRatio', 'none');
    const disp = document.createElementNS(SVG_NS, 'feDisplacementMap');
    disp.setAttribute('in', 'SourceGraphic'); disp.setAttribute('in2', 'map');
    disp.setAttribute('xChannelSelector', 'R'); disp.setAttribute('yChannelSelector', 'G');
    disp.setAttribute('scale', String(o.refraction * 2));
    f.append(img, disp); defs.appendChild(f);
    const draw = () => {
      const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
      if (w < 8 || h < 8) return;
      img.setAttribute('href', mapUrl(w, h, o.radius, o.bezel));
      img.setAttribute('width', String(w)); img.setAttribute('height', String(h));
      el.style.backdropFilter = el.style.webkitBackdropFilter =
        'blur(' + o.blur + 'px) url(#' + id + ') saturate(' + o.saturate + ')';
    };
    draw();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(draw) : null;
    if (ro) ro.observe(el);
    el.classList.add('lg-refract');
    return { destroy() { if (ro) ro.disconnect(); f.remove(); el.classList.remove('lg-refract'); el.style.backdropFilter = ''; } };
  }

  return { apply, shouldRefract, displacementData, profile, edgeDistance };
});
