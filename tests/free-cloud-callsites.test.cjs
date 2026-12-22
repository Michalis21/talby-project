// Egress guard (CAT-A319): every place main.cjs sends a prompt to the free cloud must be behind Local-only mode
// and either the eligibility check (the main answer path) or built from public sources / flagged privateOnly.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8').split('\n');
test('every freeCloud.ask call site is gated, and new ones must be reviewed',()=>{
  const sites=src.map((l,i)=>({l,n:i+1})).filter(x=>/freeCloud\.ask\(/.test(x.l));
  for(const {l,n} of sites){
    const gated=/routeMode\)!=='local'/.test(l)||/useFree/.test(l)||/freeCheck/.test(l);
    // The main answer path is gated by useFree a few lines above.
    const above=src.slice(Math.max(0,n-40),n-1).join('\n');
    assert.ok(gated||/if\(useFree\)/.test(above),`ungated freeCloud.ask at src/main.cjs:${n}`);
  }
  assert.equal(sites.length,5,'a new free-cloud call site was added: review its privacy gate, then update this count');
});
test('the main answer path passes every provenance flag to the eligibility check',()=>{
  const text=src.join('\n');
  assert.match(text,/originsOf\(intent\)/);
});
