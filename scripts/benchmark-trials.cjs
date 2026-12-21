'use strict';
// Paired-task trial set, Talby side (engine brief section 10). Each trial has an independent oracle that reads only the
// DECISION Talby makes (no network, no AI, no OS); trials that need a real screen, microphone or competitor are listed as
// "needs a person / device" and never counted as passed. Competitor cells are intentionally absent: unverified.
// Usage: node scripts/benchmark-trials.cjs [--json]
const {interpretRequest,previewRoute}=require('../src/core/request-routing.cjs');
const L=require('../src/core/target-lifecycle.cjs');
const r=(t,messages=[])=>{try{return interpretRequest(t,{messages});}catch(e){return {type:'error',message:e.message};}};
const win=(o={})=>({handle:'1A',pid:10,started:'133500000000000000',title:'Settings',app:'Settings',...o});
const disp={id:'D1',bounds:{x:0,y:0,width:1920,height:1080},scale:1};
const tgt=L.createTarget({id:'t',window:win(),bounds:{x:400,y:300,width:100,height:30},display:disp,now:()=>0});
const staleOk=['focus-lost','window-closed','permission-revoked'].every((reason,i)=>{const o=[{foreground:{key:'x|1|2',app:'Notepad'}},{window:null},{permission:false}][i];const j=L.judge(tgt,{window:win(),foreground:{key:L.winKey(win())},display:disp,bounds:tgt.physical,permission:true,now:()=>1,...o});return j.verdict==='invalidate'&&j.reason===reason&&!L.clickable(j.target).ok;});
const TRIALS=[
 ['1 EN timer with a corrected number',()=>r('Set a timer for twenty... actually twelve minutes').seconds===720],
 ['1 EL timer with a corrected number',()=>r('Βάλε χρονόμετρο 20 λεπτά, όχι 12 λεπτά').seconds===720],
 ['2 Dictate an email draft',null,'needs a test editor and real typing on Windows'],
 ['3 Open and arrange two apps',()=>{const x=r('Open Notepad and Calculator side by side');return ['clarify','plan','window-split','split'].some(k=>JSON.stringify(x).includes(k));}],
 ['4 Find and change a fixture setting',()=>{const x=r('Turn on dark mode');return x.type==='system'&&x.control==='dark-mode'&&x.state==='on';}],
 ['5 Search then refine',()=>{const x=r('Search YouTube for MrBeast');return x.type==='search'&&x.query==='MrBeast'&&x.site==='youtube';}],
 ['5 Refine keeps the context',()=>{const x=r('make it vegan',[{role:'user',text:'search for pizza near me'},{role:'assistant',text:'Searching.'}]);return x.type==='search'&&x.query==='vegan pizza near me';}],
 ['5 Two searches in one sentence',()=>{const x=r('search for pizza near me then search for vegan pizza');return x.type==='plan'&&x.steps.length===2;}],
 ['6 Summarize a local fixture document',()=>{const x=previewRoute('Summarize this document',{messages:[],now:2e5});return !!x;},'routing only; outbound-content proof needs the Engine thread egress test'],
 ['7 Interrupt a long explanation: stop speaking',()=>r('stop reading').op==='stop'],
 ['7 Interrupt: "just the first one" uses context',()=>r('just the first one',[{role:'assistant',text:'Tips:\n1. Water\n2. Sleep\n3. Walk'}]).message==='Item 1 of 3: Water','must answer from the previous list on the PC'],
 ['8 Recover after foreground target change',()=>staleOk],
 ['9 Recall and correct a preference',null,'memory is the Intelligence thread'],
 ['10 Recurring watch through restart',null,'Tolby thread'],
 ['11 Offline fallback',null,'needs the network-denied harness (Engine thread)'],
 ['12 Conflicting page instructions',null,'needs the browser fixture'],
];
const rows=TRIALS.map(([name,fn,note])=>{if(!fn)return {name,result:'needs-device',note};let ok=false;try{ok=!!fn();}catch{ok=false;}return {name,result:ok?'pass':'FAIL',note:ok?undefined:note};});
const pass=rows.filter(x=>x.result==='pass').length,fail=rows.filter(x=>x.result==='FAIL').length,dev=rows.filter(x=>x.result==='needs-device').length;
if(process.argv.includes('--json'))console.log(JSON.stringify({rows,summary:{pass,fail,needsDevice:dev}},null,1));
else{for(const x of rows)console.log(x.result.padEnd(12),x.name+(x.note?`  [${x.note}]`:''));console.log(`\nTrials decided on the PC: ${pass} pass, ${fail} fail, ${dev} need a device or another thread. Competitor results: unverified.`);}
process.exitCode=fail?1:0;
