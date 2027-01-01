const test=require('node:test'),assert=require('node:assert/strict');
const ca=require('../src/core/cloud-actions.cjs'),receipt=require('../src/core/workflow-receipt.cjs');
const goal='In Calculator switch to Scientific, calculate 47 times 23, then open Paint.';
const calc={app:'CalculatorApp',title:'Calculator',handle:'A',pid:1};
const labels='Επιστημονική Λειτουργία αριθμομηχανής\nΗ οθόνη δείχνει 1.081e+3';
for(const pending of [false,true])test('Greek keypad verifies both windows, pending entry='+pending,async()=>{
  const names=['Απαλοιφή','Τέσσερα','Εφτά','Πολλαπλασιασμός επί','Δύο','Τρία','Ισούται με'];
  const items=names.map((name,i)=>({name,kind:'Button',ref:'r'+i}));
  const actions=[];let window=calc;
  const ce='Απαλοιφή καταχώρησης';
  const result=await ca.runCloudAction({goal,capable:true,settle:0,look:async()=>({window,items:pending&&!actions.length?[{...items[0],name:ce},...items.slice(1)]:items}),
    words:async()=>actions.at(-1)===names.at(-1)?labels:labels.replace('1.081e+3','0'),
    keys:async step=>actions.push(step.combo),click:async item=>actions.push(item.name),
    ask:async()=>assert.fail('should run locally'),
    open:async name=>{actions.push(name);window={app:'mspaint',handle:'B',pid:2};}});
  assert.equal(result.state,'done');
  assert.deepEqual(actions,[...(pending?[ce]:[]),...names,'Paint']);
  assert.equal(result.requests,0);
  assert.equal(receipt.keypad(receipt.parse(goal),{window:calc,items:[...items,items[1]]},labels),null);
  assert.equal(receipt.clearKey([{name:'Clear memory',kind:'Button',ref:'x'}],false),null);
});
test('only an unambiguous active display proves arithmetic',()=>{
  const plan=receipt.parse(goal);
  assert.equal(receipt.calculatorProof(plan,calc,labels),true);
  for(const s of ['1081',labels.replace('1.081','1.082'),labels+'\nDisplay is 1081',labels.split('\n')[1]])
    assert.equal(receipt.calculatorProof(plan,calc,s),false);
  assert.equal(receipt.parse(goal+' and save'),null);
});
for(const [name,app,correct] of [['success','mspaint.exe',true],['wrong app','notepad',true],['wrong result','mspaint',false],['delayed','mspaint',true],['transient','mspaint',true],['timeout','mspaint',true]]){
 test('cross-window proof '+name,async()=>{
  let w=calc,opened=0,reads=0;
  const active=()=>{
    if(!opened)return calc;
    reads++;
    if(name==='delayed'&&reads<=5)return reads%2?null:calc;
    if(name==='timeout')return calc;
    if(name==='transient'&&reads>1)return {...w,app:'notepad',pid:3};
    return w;
  };
  const r=await ca.runCloudAction({goal,capable:true,settle:0,look:async()=>({window:active(),items:['Menu','View','Help'].map((name,i)=>({name,kind:'Button',ref:String(i)}))}),
    words:async()=>correct?labels:labels.replace('1.081','1.082'),
    ask:async()=>JSON.stringify({steps:[{do:'open',name:'Paint'}],finished:true,expect:'Paint',say:''}),
    open:async()=>{opened++;w={app,title:'Paint',handle:'B',pid:2};return true;}});
  assert.equal(r.state,['success','delayed'].includes(name)?'done':'unproven');
  assert.equal(opened,correct?1:0);
  if(name==='success'){assert.ok(r.run.multipleWindows);assert.match(ca.report(r),/1081/);}
 });
}
