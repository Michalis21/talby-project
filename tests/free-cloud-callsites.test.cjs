// Egress guard (CAT-A339): every place main.cjs sends a prompt to the free cloud must be behind Local-only mode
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
test('cloud actions: three call sites, the step, the plan made in a pause and the picture, each behind consent, private mode, Local only and the personal-details check (CAT-A501)',()=>{
  const text=src.join('\n');assert.equal((text.match(/freeCloud\.act\(/g)||[]).length,3);
  // The picture is taken only from cloudAction, after its gates and its own yes, and never of a refused window.
  const look=text.slice(text.indexOf('async function pointByPicture('),text.indexOf('async function captureWindowFile('));
  for(const gate of [/refusal\(window\)/,/foregroundWindow/,/picture\.mask\(/,/freeCloud\.act\(/])assert.match(look,gate);
  assert.equal((text.match(/return pointByPicture\(/g)||[]).length,2);
  assert.match(text,/result\.run\.sight&&[^\n]*\{\s*if\(db\.settings\.cloudPictures===true\)return pointByPicture\(/);
  const early=text.slice(text.indexOf('async function planInPause('),text.lastIndexOf('freeCloud.act('));
  for(const gate of [/privateActive\(\)/,/'local','manual'/,/cloudActions!==true/,/personalReason\(goal\)/,/refusal\(window\)/])assert.match(early,gate);
  const body=text.slice(text.indexOf('async function cloudAction('),text.indexOf('freeCloud.act('));
  for(const gate of [/privateActive\(\)/,/'local','manual'/,/cloudActions===false/,/cloudActions!==true/,/personalReason\(goal\)/])assert.match(body,gate);
  // Judging a wording of a taught task (CAT-A564) goes online only with cloud actions agreed to and not turned off.
  assert.match(body,/const online=db\.settings\.cloudActions===true&&!cloudOff;/);
  assert.match(text,/cloudSources\(online&&freeCloud\?\.usable\(\)===true,online&&ownUp\(\)\)/);
  assert.match(text,/selectedFile&&!require\('\.\/core\/free-eligibility\.cjs'\)\.originsOf\(intent\)\.length\)\{/);
});
