import { execFileSync } from 'node:child_process'
import { cpSync, readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { build } from 'vite'

// Write only to this preview's dist. Do not edit the Cloudflare deployment.
const out = resolve('dist')
execFileSync(process.execPath, ['../build.mjs'], {
  cwd: process.cwd(), env: { ...process.env, OUT_DIR: out, INDEXABLE: '0' }, stdio: 'inherit',
})
await build({ build: { outDir: '.bundle', manifest: true, assetsDir: 'motion-assets' } })
const entry = JSON.parse(readFileSync('.bundle/.vite/manifest.json', 'utf8'))['index.html']
cpSync('.bundle/motion-assets', join(out, 'motion-assets'), { recursive: true })
const styles = (entry.css || []).map(file => '<link rel="stylesheet" href="/' + file + '">').join('\n')
const script = '<div id="motion-root" hidden></div><script type="module" src="/' + entry.file + '"></script>'
for (const name of readdirSync(out, { recursive: true })) {
  if (!name.endsWith('.html')) continue
  const path = join(out, name)
  const html = readFileSync(path, 'utf8')
  writeFileSync(path, html.replace('<h1 id="hero-h"', '<h1 data-motion-start id="hero-h"')
    .replace('</head>', styles + '\n</head>').replace('</body>', script + '\n</body>'))
}
