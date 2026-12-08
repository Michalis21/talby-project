'use strict';
// PRIV-003 and PRIV-010: the data map matches the code, and Talby has no analytics.
// Every web address in the app and gateway code must be listed in
// docs/release/PRIVACY_AND_DATA_MAP.md, so a new destination can't ship unnoticed.
const test=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
function walk(dir,ok){return fs.readdirSync(path.join(root,dir),{withFileTypes:true}).flatMap(e=>{const p=path.join(dir,e.name);if(e.isDirectory())return ['node_modules','admin','vendor','dev'].includes(e.name)?[]:walk(p,ok);return ok(e.name)?[p]:[];});}
const RESERVED=/(^|\.)example\.(com|org|net)$/;
function hosts(text){const out=new Set();for(const m of text.matchAll(/https:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi)){const h=m[1].toLowerCase();if(/\.[a-z]{2,}$/.test(h)&&!RESERVED.test(h))out.add(h);}return out;}
const map=read('docs/release/PRIVACY_AND_DATA_MAP.md');
const listed=new Set([...map.matchAll(/`([a-z0-9.-]+\.[a-z]{2,})`/g)].map(m=>m[1]));

test('every web address in app and gateway code is in the data map',()=>{
  const files=[...walk('src/core',n=>/\.cjs$/.test(n)),'src/main.cjs','src/preload.cjs',...walk('src',n=>/\.json$/.test(n)&&!n.includes('/')).filter(p=>path.dirname(p)==='src'),...walk('server',n=>/\.cjs$/.test(n))];
  const missing=[];
  for(const file of files)for(const h of hosts(read(file)))if(!listed.has(h))missing.push(`${h} (${file})`);
  assert.deepEqual(missing,[],'Add each new destination to PRIVACY_AND_DATA_MAP.md with what it receives');
});
test('the data map lists no destination the code no longer uses',()=>{
  const code=[...walk('src',n=>/\.(cjs|json)$/.test(n)),...walk('server',n=>/\.cjs$/.test(n)),'src/core/vendor/any-ascii/package.json'].map(read).join('\n');
  const stale=[...listed].filter(h=>!code.includes(h));
  assert.deepEqual(stale,[]);
});
const ANALYTICS=/sentry|mixpanel|posthog|segment|amplitude|google-analytics|googletagmanager|gtag|plausible|applicationinsights|datadog|logrocket|hotjar|@vercel\/analytics|firebase\/analytics/i;
test('no analytics or crash-reporting package is a dependency (PRIV-010)',()=>{
  for(const file of ['package.json','server/package.json','website/package.json']){
    if(!fs.existsSync(path.join(root,file)))continue;
    const pkg=JSON.parse(read(file));
    const names=Object.keys({...pkg.dependencies,...pkg.devDependencies,...pkg.optionalDependencies});
    assert.deepEqual(names.filter(n=>ANALYTICS.test(n)),[],file);
  }
});
test('no page loads an analytics script and the gateway sets no cookies',()=>{
  const pages=[...walk('src/ui',n=>/\.(html|js)$/.test(n)),...walk('site',n=>/\.(html|js)$/.test(n))];
  for(const file of pages)assert.doesNotMatch(read(file),/googletagmanager|google-analytics|gtag\(|plausible\.io|posthog|mixpanel|sentry/i,file);
  for(const file of walk('server',n=>/\.cjs$/.test(n)))assert.doesNotMatch(read(file),/set-cookie/i,file);
});
test('app windows cannot call third-party servers themselves',()=>{
  for(const file of ['src/ui/index.html','src/ui/pill.html']){
    const csp=read(file).match(/Content-Security-Policy" content="([^"]+)"/)[1];
    assert.match(csp,/connect-src '(self|none)';/,file);assert.match(csp,/default-src 'self'/,file);
  }
});
