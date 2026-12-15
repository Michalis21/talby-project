'use strict';
// Tolby price watches: "Watch https://… and tell me when the price drops below 80".
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../src/core/scheduled.cjs');const {parseIntent}=require('../src/core/intent.cjs');

test('price conditions parse into a validated watch, plain watches are unchanged',()=>{
  assert.deepEqual(parseIntent('Watch https://shop.example/x and tell me when the price drops below 80'),{type:'schedule',op:'watch',url:'https://shop.example/x',interval:'daily',when:{op:'below',value:80}});
  assert.deepEqual(parseIntent('Keep an eye on https://a.example/p and tell me when the price goes above 1,200 hourly'),{type:'schedule',op:'watch',url:'https://a.example/p',interval:'hourly',when:{op:'above',value:1200}});
  assert.deepEqual(parseIntent('Watch https://shop.example/x, tell me if the price is under €79.99').when,{op:'below',value:79.99});
  assert.deepEqual(parseIntent('Watch https://shop.example/x and tell me when it changes'),{type:'schedule',op:'watch',url:'https://shop.example/x',interval:'daily'});
  assert.throws(()=>S.validateScheduleStep({type:'schedule',op:'watch',url:'https://a.example',interval:'daily',when:{op:'below',value:-1}}));
  assert.throws(()=>S.validateScheduleStep({type:'schedule',op:'watch',url:'https://a.example',interval:'daily',when:{op:'near',value:5}}));
});

test('first price on the page, in common European and US formats',()=>{
  assert.deepEqual(S.firstPrice('Now only €89.99, was €120'),{amount:89.99,currency:'€',label:'€89.99'});
  assert.equal(S.firstPrice('Price: 1.299,00 € incl. VAT').amount,1299);
  assert.equal(S.firstPrice('$1,299.00 USD').label,'$1,299');
  assert.equal(S.firstPrice('From 49,90 € / month').amount,49.9);
  assert.equal(S.firstPrice('GBP 12.50').currency,'£');
  assert.equal(S.firstPrice('Version 2.1 released on 12.03'),null);
});

test('a price watch tells once when the price crosses, not on every check',()=>{
  const when={op:'below',value:80};
  const first=S.checkPrice(when,'Now €89.99',null);assert.equal(first.first,true);assert.equal(first.notify,false);
  const dropped=S.checkPrice(when,'Now €74.99',{price:first.price});assert.equal(dropped.notify,true);assert.equal(dropped.price.label,'€74.99');
  const still=S.checkPrice(when,'Now €72.00',{price:dropped.price});assert.equal(still.met,true);assert.equal(still.notify,false);
  const up=S.checkPrice(when,'Now €85',{price:still.price});assert.equal(up.notify,false);
  assert.equal(S.checkPrice(when,'Now €79',{price:up.price}).notify,true,'a second drop tells again');
  assert.equal(S.checkPrice(when,'Sold out',{price:up.price}).notify,false);
});

test('a new condition on the same page replaces the old watch; the list names the condition',()=>{
  const now=new Date(2027,0,5,10);
  let r=S.runSchedule({type:'schedule',op:'watch',url:'https://shop.example/x',interval:'daily',when:{op:'below',value:80}},{schedules:[],now});
  assert.match(r.message,/tell you when it is below 80\. It reads the first price on the page/);
  r=S.runSchedule({type:'schedule',op:'watch',url:'https://shop.example/x',interval:'daily',when:{op:'below',value:70}},{schedules:r.schedules,now});
  assert.equal(r.schedules.length,1);assert.equal(r.schedules[0].when.value,70);
  const list=S.runSchedule({type:'schedule',op:'list'},{schedules:r.schedules,now});
  assert.match(list.message,/watching https:\/\/shop\.example\/x for a price below 70 \(once a day\)/);
  assert.equal(S.cleanSchedules(r.schedules).length,1,'a stored price watch survives a restart');
});

test('a price watch and a Tolby routine pass the action contract the real app checks',()=>{
  const {validateAction}=require('../src/core/action-registry.cjs');
  for(const say of ['Watch https://shop.example/x and tell me when the price drops below 80','Tolby, brief me every morning at 7:30','Stop my morning brief','Tolby routines'])
    assert.doesNotThrow(()=>validateAction(parseIntent(say)),say);
  assert.throws(()=>validateAction({type:'schedule',op:'watch',url:'https://a.example/',interval:'daily',when:{op:'below',value:80,extra:1}}));
});

test('folder watch: known folders only, names only, partial downloads ignored, reported once',()=>{
  const {validateAction}=require('../src/core/action-registry.cjs');
  const step=parseIntent('Tell me when a new file appears in Downloads');
  assert.deepEqual(step,{type:'schedule',op:'watch-folder',folder:'downloads'});assert.doesNotThrow(()=>validateAction(step));
  assert.throws(()=>S.validateScheduleStep({type:'schedule',op:'watch-folder',folder:'C:\\\\Windows'}));
  const now=new Date(2027,0,5,10);
  let r=S.runSchedule(step,{schedules:[],now});assert.match(r.message,/new file appears in your Downloads folder.*Only file names are read/);
  assert.equal(S.runSchedule(step,{schedules:r.schedules,now}).unchanged,true);
  assert.match(S.runSchedule({type:'schedule',op:'list'},{schedules:r.schedules,now}).message,/watching your Downloads folder for new files/);
  assert.equal(S.cleanSchedules(r.schedules).length,1);
  const due=S.dueSchedules(r.schedules,new Date(now.getTime()+10000));assert.equal(due.due.length,1);assert.equal(due.schedules[0].next,now.getTime()+70000);
  const first=S.newFiles(undefined,['a.pdf','b.exe']);assert.equal(first.first,true);
  const next=S.newFiles(first.names,['a.pdf','b.exe','c.zip','d.zip.crdownload','~$draft.docx','desktop.ini']);assert.deepEqual(next.added,['c.zip']);
  assert.equal(S.runSchedule(parseIntent('Stop watching Downloads'),{schedules:r.schedules,now}).schedules.length,0);
});
