'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Rescue,alternatives}=require('../src/core/rescue.cjs');const {interpretRequest}=require('../src/core/request-routing.cjs');
test('the first failure stays quiet; the second offers another way; success forgets',()=>{
  let t=0;const r=new Rescue({now:()=>t});const intent={type:'app',target:'photoshop'};
  assert.equal(r.fail('Open Photoshop',intent),null);t+=60000;
  assert.match(r.fail('open photoshop!',intent),/^That didn’t work twice, so let’s try another way: say “Find Photoshop on this PC” or “Search the web for Photoshop download”\. If Talby itself seems stuck, say “Is Talby OK\?”\.$/);
  r.succeed('Open Photoshop');assert.equal(r.fail('Open Photoshop',intent),null);
});
test('failures more than 10 minutes apart do not add up',()=>{let t=0;const r=new Rescue({now:()=>t});r.fail('mute',{type:'system',control:'mute'});t+=11*60000;assert.equal(r.fail('mute',{type:'system',control:'mute'}),null);});
test('every suggested phrase is one Talby runs locally',()=>{
  const cases=[[{type:'app',target:'photoshop'},'open photoshop'],[{type:'start-app',name:'figma'},'start figma'],[{type:'website',url:'https://example.com/x'},'open example.com'],
    [{type:'system',control:'volume-up'},'turn the volume up'],[{type:'system',control:'bluetooth-on'},'turn on bluetooth'],[{type:'system',control:'wifi-off'},'turn off wifi'],[{type:'system',control:'brightness-up'},'brighter'],[{type:'system',control:'eject'},'eject usb'],
    [{type:'media',query:'jazz'},'play jazz'],[{type:'files',op:'open'},'open the last file'],[{type:'ai'},'turn on hdr']];
  for(const [intent,text] of cases){const options=alternatives(intent,text);assert.ok(options.length,text);for(const o of options){const routed=interpretRequest(o);assert.ok(!['ai','clarify','blocked'].includes(routed.type),`${o} → ${routed.type}`);}}
});
test('memory is bounded',()=>{const r=new Rescue();for(let i=0;i<50;i++)r.fail('open app '+i,{type:'app',target:'x'});assert.ok(r.recent.size<=20);});
