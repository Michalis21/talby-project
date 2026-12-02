'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {createClipboard}=require('../src/core/clipboard-io.cjs');
const {runClipboardAction}=require('../src/core/clipboard-tools.cjs');

// A stand-in for Electron 44+: promise-based, W3C ClipboardItem shaped, no readHTML.
class Item{constructor(map){this.map=map;this.types=Object.keys(map);}async getType(t){return this.map[t];}}
function modern(){
  let items=[];const later=v=>new Promise(r=>setTimeout(()=>r(v),1));
  return {native:{
    readText:()=>later(items.find(i=>i.types.includes('text/plain'))?.map['text/plain']??''),
    writeText:async t=>{await later();items=[new Item({'text/plain':t})];},
    read:()=>later(items),write:async list=>{await later();items=list;},clear:async()=>{items=[];},has:async t=>items.some(i=>i.types.includes(t))
  },set:list=>{items=list;}};
}

test('the promise-based clipboard is read as text, never as a pending promise',async()=>{
  const m=modern(),clip=createClipboard(m.native,{ClipboardItem:Item});
  assert.equal(clip.modern,true);
  assert.equal(await clip.readText(),'');
  await clip.writeText('Hi, thanks for reaching out.');assert.equal(await clip.readText(),'Hi, thanks for reaching out.');
  m.set([new Item({'text/plain':'x','electron application/osclipboard;format="ExcludeClipboardContentFromMonitorProcessing"':'1'})]);
  assert.ok((await clip.formats()).some(f=>f.includes('ExcludeClipboardContentFromMonitorProcessing')));
  await assert.rejects(clip.writeText(42),/Only text/);
});

test('borrowing the clipboard puts back every format exactly',async()=>{
  const m=modern(),clip=createClipboard(m.native,{ClipboardItem:Item});
  m.set([new Item({'text/plain':'kept','text/html':'<b>kept</b>'})]);
  const saved=await clip.save();await clip.writeText('the selection');
  await clip.restore(saved);
  const [item]=await m.native.read();assert.deepEqual(item.types,['text/plain','text/html']);assert.equal(await item.getType('text/html'),'<b>kept</b>');
  m.set([]);assert.equal(await clip.save(),null);await clip.writeText('temp');await clip.restore(null);assert.equal(await clip.readText(),'');
});

test('the classic synchronous clipboard still works',async()=>{
  let text='old',data=null;
  const image={isEmpty:()=>true};
  const native={readText:()=>text,writeText:t=>{text=t;},readHTML:()=>'',readRTF:()=>'',readImage:()=>image,availableFormats:()=>text?['text/plain']:[],write:d=>{data=d;text=d.text||'';},clear:()=>{text='';}};
  const clip=createClipboard(native);
  assert.equal(clip.modern,false);assert.deepEqual(await clip.formats(),['text/plain']);assert.equal(await clip.readImage(),null);
  const saved=await clip.save();await clip.writeText('borrowed');await clip.restore(saved);assert.equal(text,'old');assert.deepEqual(data,{text:'old'});
});

test('clipboard commands work end to end on the promise-based clipboard',async()=>{
  const m=modern(),clip=createClipboard(m.native,{ClipboardItem:Item});const state={};
  await clip.writeText('hello world');
  const r=await runClipboardAction({type:'clipboard',op:'transform',transform:'upper'},{clipboard:clip,state});
  assert.equal(await clip.readText(),'HELLO WORLD');assert.equal(r.evidence.method,'clipboard-read-back');
  await runClipboardAction({type:'clipboard',op:'undo'},{clipboard:clip,state});assert.equal(await clip.readText(),'hello world');
  const cleared=await runClipboardAction({type:'clipboard',op:'clear'},{clipboard:clip,state});assert.match(cleared.message,/Cleared the clipboard/);assert.equal(await clip.readText(),'');
});
