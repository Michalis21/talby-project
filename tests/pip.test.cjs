const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {parseIntent}=require('../src/core/intent.cjs');const tolby=require('../src/core/tolby.cjs');
const load=()=>{const ctx={window:{}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/ui/pip.js'),'utf8'),ctx);return ctx.window.TalbyPip;};
test('Pip draws every state in every tone with no inline style or script',()=>{
  const pip=load();
  for(const state of ['idle','scan','found','sleep'])for(const tone of pip.TONES){const svg=pip.svg(state,tone);assert.match(svg,/^<svg class="pip"/);assert.ok(!/style=|<script|\son\w+=/i.test(svg));assert.ok(svg.includes(`data-state="${state}"`)&&svg.includes(`data-tone="${tone}"`));}
  assert.match(pip.svg('nope','nope'),/data-state="idle" data-tone="sand"/);
  assert.ok(pip.GRID.every(r=>r.length===18),'every row of the sprite is 18 pixels wide');
});
test('Pip respects reduced motion and the notice policy in its stylesheet',()=>{
  const css=fs.readFileSync(path.join(__dirname,'../src/ui/pip.css'),'utf8');
  assert.match(css,/prefers-reduced-motion: reduce[^}]*animation: none/);
  assert.ok(!/font-size/.test(css));
});
test('naming and colouring Tolby',()=>{
  assert.deepEqual(parseIntent('Call Tolby Iggy'),{type:'help',topic:'tolby-name',name:'Iggy'});
  assert.equal(parseIntent('Make Tolby green').tone,'moss');
  assert.equal(parseIntent('Call Tolby something').type,'ai');
  assert.equal(tolby.toneFor('Iggy'),tolby.toneFor('Iggy'));assert.ok(tolby.TONES.includes(tolby.toneFor('Felipe')));
});
