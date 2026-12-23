// Checks the release-driven download page in both states, and that bad manifests are refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// The same checks must pass before and after release day, so the pending base never depends on what is live today.
const current = JSON.parse(readFileSync('release/manifest.json', 'utf8'));
const base = { ...current, status: 'pending', release: null,
  pending: current.pending || { headline: 'Being tested', message: 'Nothing to download yet.', nextVersion: '1.0.0', lastBuild: '1.0.0', lastBuildDate: '2026-12-01' } };
const good = {
  ...base, status: 'available',
  release: { version: '1.0.0-rc.47', date: '2026-12-01', signed: false, artifacts: [
    { kind: 'installer', arch: 'x64', file: 'Talby-Setup-1.0.0-rc.47.exe', url: 'https://downloads.talby.test/windows/1.0.0-rc.47/Talby-Setup-1.0.0-rc.47.exe', bytes: 187654321, sha256: 'a'.repeat(64) }
  ] }
};
function build(manifest) {
  const dir = mkdtempSync(join(tmpdir(), 'talby-'));
  const m = join(dir, 'm.json'); writeFileSync(m, JSON.stringify(manifest));
  const out = join(dir, 'dist');
  const r = spawnSync(process.execPath, ['build.mjs'], { env: { ...process.env, RELEASE_MANIFEST: m, OUT_DIR: out }, encoding: 'utf8' });
  return { ...r, out };
}

test('pending manifest: no download button, stable link falls back to the page', () => {
  const r = build(base); assert.equal(r.status, 0, r.stderr);
  const html = readFileSync(join(r.out, 'download/index.html'), 'utf8');
  assert.match(html, /Not available to download yet/);
  assert.doesNotMatch(html, /href="\/download\/windows"/);
  assert.match(readFileSync(join(r.out, '_redirects'), 'utf8'), /^\/download\/windows \/download\/ 302$/m);
});

test('available manifest: version, size, checksum, signing state and redirect', () => {
  const r = build(good); assert.equal(r.status, 0, r.stderr);
  const html = readFileSync(join(r.out, 'download/index.html'), 'utf8');
  assert.match(html, /Talby 1\.0\.0-rc\.47/);
  assert.match(html, /179 MB/);
  assert.match(html, new RegExp('a'.repeat(64)));
  assert.match(html, /Not code-signed/);
  assert.match(readFileSync(join(r.out, '_redirects'), 'utf8'), /^\/download\/windows https:\/\/downloads\.talby\.test\/windows\/1\.0\.0-rc\.47\/Talby-Setup-1\.0\.0-rc\.47\.exe 302$/m);
  const latest = JSON.parse(readFileSync(join(r.out, 'download/latest.json'), 'utf8'));
  assert.equal(latest.artifacts[0].sha256, 'a'.repeat(64));
});

const bad = {
  'placeholder url': (m) => { m.release.artifacts[0].url = 'https://example.com/Talby-1.0.0-rc.47.exe'; },
  'http url': (m) => { m.release.artifacts[0].url = m.release.artifacts[0].url.replace('https', 'http'); },
  'unversioned url': (m) => { m.release.artifacts[0].url = 'https://downloads.talby.test/latest.exe'; },
  'short checksum': (m) => { m.release.artifacts[0].sha256 = 'abc'; },
  'missing size': (m) => { delete m.release.artifacts[0].bytes; },
  'signing state guessed': (m) => { delete m.release.signed; },
  'signed without publisher': (m) => { m.release.signed = true; },
  'arm64 without site support': (m) => { m.release.artifacts[0].arch = 'arm64'; }
};
for (const [name, mutate] of Object.entries(bad)) {
  test('refuses ' + name, () => {
    const m = structuredClone(good); mutate(m);
    const r = build(m);
    assert.notEqual(r.status, 0, 'build should fail');
    assert.match(r.stderr, /BUILD FAILED/);
  });
}

test('available manifest: one button, what to do next, and the facts folded', () => {
  const r = build(good); assert.equal(r.status, 0, r.stderr);
  const html = readFileSync(join(r.out, 'download/index.html'), 'utf8');
  assert.equal((html.match(/id="get-talby"/g) || []).length, 1);
  assert.match(html, /id="dl-next" role="status" hidden/);
  assert.match(html, /press Install, and Talby opens by itself/);
  assert.ok(html.indexOf('<details class="dl-facts">') < html.indexOf('id="sha-main"'));
});
