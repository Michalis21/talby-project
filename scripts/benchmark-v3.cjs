'use strict';
// Talby V3 vs Skydive task set: 36 requests in the 12 categories of the V3 brief.
// Measures only Talby's side, on this machine: how each request is routed (done on the PC
// with no AI call, sent to AI by design, asks one question, or not available) and the median
// decision time. Skydive was not available to test (macOS + ChatGPT Pro only), so its column
// in docs/v3/BENCHMARK_FRAMEWORK.md stays "unverified". End-to-end success on real Windows is
// proven separately by the Windows smoke workflows.
// Usage: node scripts/benchmark-v3.cjs [--json]
const {previewRoute}=require('../src/core/request-routing.cjs');
const TASKS=[
  ['1 Simple desktop','Open Notepad'],['1 Simple desktop','Turn on dark mode'],['1 Simple desktop','Set the volume to 30'],
  ['2 Multi-step','Open Spotify and set a timer for 25 minutes'],['2 Multi-step','Open Word and Excel side by side'],['2 Multi-step','Mute and minimize all windows'],
  ['3 Across apps','Switch to Chrome'],['3 Across apps','Put Word on the left and Chrome on the right'],['3 Across apps','What was I working on?'],
  ['4 Documents','Find my resume'],['4 Documents','Summarize the PDF I opened last'],['4 Documents','Create a note called groceries'],
  ['5 Web research','Research the best laptops for students'],['5 Web research','Search YouTube for lofi music'],['5 Web research','What is the exchange rate of euro to dollar'],
  ['6 Screen understanding','What’s this?'],['6 Screen understanding','Read the text on my screen'],['6 Screen understanding','Show numbers'],
  ['7 Changing interfaces','Click Save'],['7 Changing interfaces','Click 7'],['7 Changing interfaces','Press Enter'],
  ['8 Voice-driven','Remind me at 5 pm to call mum'],['8 Voice-driven','Set a timer for 10, no, 15 minutes'],['8 Voice-driven','What did you hear?'],
  ['9 Error recovery','Undo that'],['9 Error recovery','No, I meant Discord',[{role:'user',text:'Open Spotify'}]],['9 Error recovery','Why did you mishear me?'],
  ['10 Intervention','Stop'],['10 Intervention','Cancel all reminders'],['10 Intervention','Do that again'],
  ['11 Verification','Is Talby OK?'],['11 Verification','What did I miss?'],['11 Verification','Why is my PC slow?'],
  ['12 Speed','What time is it?'],['12 Speed','What is 15 percent of 240'],['12 Speed','Pause the music'],
];
function classify(r){
  if(!r||r.err)return 'error';
  // local, control and workflow are all decided and run on the PC with no AI call.
  if(['local','deterministic','control','workflow'].includes(r.route))return 'on-pc';
  if(r.route==='clarification')return 'asks';
  if(r.route==='answer')return 'ai';
  return String(r.route||'other');
}
const rows=TASKS.map(([category,text,messages=[]])=>{
  let r;try{r=previewRoute(text,{messages,now:200000});}catch(e){r={err:e.message};}
  const times=[];for(let i=0;i<200;i++){const s=process.hrtime.bigint();try{previewRoute(text,{messages,now:200000});}catch{}times.push(Number(process.hrtime.bigint()-s)/1e6);}
  times.sort((a,b)=>a-b);
  return {category,text,route:classify(r),type:r?.type||r?.kind||null,ms:+times[100].toFixed(3)};
});
const count=k=>rows.filter(r=>r.route===k).length;
if(process.argv.includes('--json'))console.log(JSON.stringify({rows,summary:{total:rows.length,onPc:count('on-pc'),ai:count('ai'),asks:count('asks'),error:count('error')}},null,1));
else{
  for(const r of rows)console.log(r.category.padEnd(24),r.text.padEnd(46),r.route.padEnd(6),String(r.type||'').padEnd(14),r.ms+' ms');
  const med=[...rows].map(r=>r.ms).sort((a,b)=>a-b)[Math.floor(rows.length/2)];
  console.log(`\nDone on the PC with no AI call: ${count('on-pc')}/${rows.length} · sent to AI by design: ${count('ai')} · asks one question: ${count('asks')} · errors: ${count('error')} · median decision ${med} ms`);
}
