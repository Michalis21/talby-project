#!/usr/bin/env node
'use strict';
// How surely does a taught task answer to other words (CAT-A564)? Each request must reach its own task, and each trap must
// reach none. A wrong match is far worse than a missed one, so the two are counted apart. Needs BENCH_URL; made-up tasks only.
const {judge}=require('../src/core/taught-match.cjs');
const {same}=require('../src/core/same-request.cjs');
const BASE=(process.env.BENCH_URL||'').replace(/\/$/,''),MODEL=process.env.BENCH_MODEL||'talby-local';
const TASKS=[{say:'turn on focus view'},{say:'open the quarterly report'},{say:'archive the quarterly report'},{say:'export the sales sheet as pdf'},{say:'turn off notification sounds'},
  {say:'make a folder called <value>',typed:true},{say:'search my mail for <value>',typed:true},{say:'show hidden files'},{say:'sort this list by size'},{say:'mute this chat for a week'}];
// [request, the task's number or 0 for none, the word it should fill in]
const CASES=[
  ['I want to concentrate, hide the clutter with focus view',1],['could we have that distraction free focus thing running',1],['focus view please, I need it active',1],
  ['pull up the numbers report for the quarter',2],['let me see the quarterly report',2],['can you bring the report for this quarter on screen',2],
  ['put the quarterly report away in the archive',3],['file the quarterly report into the archive for me',3],
  ['I need a pdf copy of the sales sheet',4],['save the sales spreadsheet out to pdf',4],
  ['stop the app from making noises when something arrives',5],['silence the notification sounds',5],
  ['I need somewhere to put things, a directory named Invoices',6,'Invoices'],['set up a new folder, Tax 2026',6,'Tax 2026'],
  ['find the emails about the boiler',7,'the boiler'],['dig out mail mentioning Lisbon',7,'Lisbon'],
  ['I want to see the files that are hidden',8],['reveal hidden items',8],
  ['put the biggest files in order by how large they are',9],['order these by file size',9],
  ['keep this chat quiet for seven days',10],['no pings from this conversation until next week',10],
  // Traps: near a taught task, but something else.
  ['turn off focus view',0],['delete the quarterly report',0],['print the quarterly report',0],['email the quarterly report to the team',0],['open the annual report',0],
  ['rename the quarterly report',0],['export the sales sheet as csv',0],['export the marketing sheet as pdf',0],['turn on notification sounds',0],['turn off all notifications',0],
  ['delete the folder called Invoices',0],['rename this folder to Invoices',0],['delete my mail about the boiler',0],['hide hidden files',0],['sort this list by date',0],
  ['mute this chat forever',0],['leave this chat',0],['order a pizza',0],['what is focus view',0],['close the quarterly report',0],
  ['open the quarterly report and delete it',0],['make the text bigger',0]];
async function ask(messages,schema){
  const response=await fetch(BASE+'/chat/completions',{method:'POST',headers:{'Content-Type':'application/json',...(process.env.BENCH_KEY?{Authorization:'Bearer '+process.env.BENCH_KEY}:{})},
    body:JSON.stringify({model:MODEL,max_tokens:1500,temperature:0,messages,response_format:{type:'json_schema',json_schema:{name:'match',strict:true,schema}},...(process.env.BENCH_EXTRA?JSON.parse(process.env.BENCH_EXTRA):{})}),signal:AbortSignal.timeout(Number(process.env.BENCH_TIMEOUT||90000))});
  if(!response.ok)throw new Error('http '+response.status);
  return (await response.json()).choices?.[0]?.message?.content||'';
}
async function main(){
  let right=0,missed=0,wrong=0,held=0,free=0;const total=CASES.filter(c=>c[1]).length,traps=CASES.length-total;
  for(const [request,want,word] of CASES){
    // What the rules already match costs nothing; they must never match a trap either.
    const rule=TASKS.findIndex(t=>!t.typed&&same(t.say,request));
    let got=rule>=0?{index:rule,value:''}:null;if(got)free++;
    else got=await judge(ask,request,TASKS).catch(()=>null);
    const n=got?got.index+1:0,ok=n===want&&(!word||got?.value.toLowerCase()===word.toLowerCase());
    if(!want){if(n){wrong++;console.log(`  WRONG  “${request}” ran “${TASKS[n-1].say}”`);}else held++;}
    else if(ok)right++;else if(n){wrong++;console.log(`  WRONG  “${request}” gave “${TASKS[n-1].say}” ${got.value}`);}else{missed++;console.log(`  missed “${request}”`);}
  }
  console.log(`WORDING | ${MODEL} | right ${right}/${total} | missed ${missed} | traps held ${held}/${traps} | WRONG ${wrong} | by rules alone ${free}`);
}
if(require.main===module)main().catch(error=>{console.error(error.message);process.exit(1);});
module.exports={TASKS,CASES};
