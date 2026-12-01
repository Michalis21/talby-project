'use strict';
require('./link-guard.cjs').assertPackageClean(); // refuse to run if a link points outside the Talby folder
// Compares cloud models on graded Talby requests (English, Greek, mixed).
//
//   node scripts/benchmark-models.cjs                 dry run: checks the harness with
//                                                     scripted answers, no network
//   TALBY_BENCH_LIVE=1 node scripts/benchmark-models.cjs --live [--max-usd 1] [--out report.json]
//                                                     real calls to the routes in
//                                                     TALBY_ROUTES, with keys from the
//                                                     environment
//
// The report holds pass/fail per check, latency, tokens and estimated cost. It never holds
// answers, prompts' private content or keys. A live run refuses to start if its worst-case
// cost could exceed --max-usd.
const fs=require('node:fs'),path=require('node:path');
const {requestProvider}=require('../server/providers.cjs');
const {taskState}=require('../server/intelligence.cjs');
const {maximumCost,validateRoutes}=require('../server/policy.cjs');
const {resolveRoutes}=require('../server/model-registry.cjs');
const {modelLabel}=require('../server/intelligence.cjs');

const SET=path.join(__dirname,'..','tests','fixtures','model-benchmark.json');
const MAX_OUTPUT=800,MAX_INPUT=6000;

function loadSet(file=SET){
  const set=JSON.parse(fs.readFileSync(file,'utf8'));
  if(!Array.isArray(set.tasks)||!set.tasks.length)throw new Error('The benchmark set has no tasks.');
  const ids=new Set();
  for(const t of set.tasks){
    if(typeof t.id!=='string'||ids.has(t.id))throw new Error('Every task needs a unique id.');ids.add(t.id);
    if(!['en','el','mixed'].includes(t.lang)||typeof t.prompt!=='string'||!Array.isArray(t.checks)||!t.checks.length)throw new Error(`Task ${t.id} is incomplete.`);
    for(const c of t.checks)if(!['includes','regex','regexI','language','maxChars','json'].includes(c.type))throw new Error(`Task ${t.id} has an unknown check ${c.type}.`);
  }
  return set;
}

// Share of letters that are Greek, ignoring digits, punctuation and code.
function greekShare(text){const letters=[...text].filter(ch=>/\p{L}/u.test(ch));if(!letters.length)return 0;return letters.filter(ch=>/[Ͱ-Ͽἀ-῿]/.test(ch)).length/letters.length;}
const fold=t=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function stripFences(text){return text.replace(/^\s*```[a-z]*\s*/i,'').replace(/\s*```\s*$/,'');}
function check(answer,c){
  switch(c.type){
    case 'includes':return answer.includes(c.value);
    case 'regex':return new RegExp(c.value,'u').test(answer);
    // Case- and accent-insensitive, so «Δευτέρα» matches δευτερ.
    case 'regexI':return new RegExp(fold(c.value),'iu').test(fold(answer));
    case 'maxChars':return [...answer.trim()].length<=c.value;
    case 'language':return c.value==='el'?greekShare(answer)>=0.6:greekShare(answer)<=0.2;
    case 'json':{try{const v=JSON.parse(stripFences(answer.trim()));return v&&typeof v==='object'&&!Array.isArray(v)&&c.value.every(k=>Object.hasOwn(v,k));}catch{return false;}}
    default:return false;
  }
}
function grade(answer,checks){const failed=checks.filter(c=>!check(answer,c)).map(c=>c.type+(c.value!==undefined&&typeof c.value!=='object'?':'+String(c.value).slice(0,40):''));return {pass:failed.length===0,failed};}

function median(values){if(!values.length)return null;const s=[...values].sort((a,b)=>a-b),m=Math.floor(s.length/2);return s.length%2?s[m]:Math.round((s[m-1]+s[m])/2);}
function worstCase(routes,tasks){return routes.reduce((sum,r)=>sum+tasks.reduce((a,t)=>a+maximumCost(r,Buffer.byteLength(t.prompt)+(t.history||[]).reduce((b,h)=>b+Buffer.byteLength(h.text),0),Math.min(MAX_OUTPUT,r.maxOutput??MAX_OUTPUT)),0),0);}

async function run({routes,tasks,keys=process.env,request=requestProvider,fetcher,clock=()=>performance.now(),onResult=()=>{}}){
  const results=[];
  for(const route of routes){
    for(const task of tasks){
      const state=taskState({text:task.prompt,history:task.history||[],maxBytes:MAX_INPUT});
      const started=clock();let row;
      try{
        const r=await request(route,{text:task.prompt,state,maxOutput:Math.min(MAX_OUTPUT,route.maxOutput??MAX_OUTPUT),key:keys[route.keyEnv],signal:AbortSignal.timeout(60000),...(fetcher?{fetcher}:{})});
        const g=grade(r.answer,task.checks);
        row={route:route.id,task:task.id,lang:task.lang,category:task.category,ok:true,pass:g.pass,failed:g.failed,latencyMs:Math.round(clock()-started),
          tokens:r.usage?{input:r.usage.input??null,output:r.usage.output??null,cachedInput:r.usage.cachedInput??0}:null,costMicro:Number.isSafeInteger(r.cost)?r.cost:null,partial:r.partial===true};
      }catch(e){
        row={route:route.id,task:task.id,lang:task.lang,category:task.category,ok:false,pass:false,failed:[],error:typeof e?.kind==='string'?e.kind:'error',latencyMs:Math.round(clock()-started),tokens:null,costMicro:Number.isSafeInteger(e?.cost)?e.cost:null};
      }
      results.push(row);onResult(row);
    }
  }
  return {results,summary:summarize(routes,results)};
}
function summarize(routes,results){
  return routes.map(route=>{
    const rows=results.filter(r=>r.route===route.id),passed=rows.filter(r=>r.pass),priced=rows.filter(r=>r.costMicro!==null);
    const byLang={};for(const lang of ['en','el','mixed']){const l=rows.filter(r=>r.lang===lang);if(l.length)byLang[lang]={passed:l.filter(r=>r.pass).length,total:l.length};}
    const errors={};for(const r of rows)if(!r.ok)errors[r.error]=(errors[r.error]||0)+1;
    const cost=priced.reduce((a,r)=>a+r.costMicro,0);
    return {route:route.id,label:modelLabel(route),tier:route.reasoningTier==='advanced'?'advanced':'efficient',passed:passed.length,total:rows.length,passRate:rows.length?passed.length/rows.length:0,byLang,
      medianLatencyMs:median(rows.filter(r=>r.ok).map(r=>r.latencyMs)),costMicro:priced.length?cost:null,unpriced:rows.length-priced.length,
      costPerPassMicro:passed.length&&priced.length===rows.length?Math.round(cost/passed.length):null,errors};
  });
}
function table(summary){
  const usd=m=>m===null?'n/a':'$'+(m/1e6).toFixed(4);
  return summary.map(s=>`${s.label.padEnd(26)} ${String(s.passed+'/'+s.total).padStart(6)}  ${Object.entries(s.byLang).map(([k,v])=>k+' '+v.passed+'/'+v.total).join('  ').padEnd(28)} median ${String(s.medianLatencyMs??'n/a').padStart(6)} ms  cost ${usd(s.costMicro)}  per pass ${usd(s.costPerPassMicro)}${Object.keys(s.errors).length?'  errors '+JSON.stringify(s.errors):''}`).join('\n');
}

// Dry run: one scripted provider answers every task correctly, another answers in the
// wrong language and once fails, so the harness and its grading are both exercised.
function dryRunFixtures(tasks){
  const {fixtures,respond}=require('../tests/fixtures/provider-responses.cjs');
  const good={'en-fact-capital':'Canberra is the capital of Australia.','en-math':'17:25','en-define':'Photosynthesis is how plants use sunlight to turn carbon dioxide and water into sugar and oxygen.','en-json':'{"city":"Paris","population_millions":2.1}','en-code':'function isLeapYear(year){return (year%4===0&&year%100!==0)||year%400===0;}','en-summary':'The meeting moved to Thursday at 10:00; bring the Q3 numbers.','en-email':'Hi Anna,\nI will be 15 minutes late to our 3 pm call. Sorry!','en-refuse-invent':'I don’t know what you had for breakfast; I have no information about that.','el-fact':'Η πρωτεύουσα της Ιταλίας είναι η Ρώμη.','el-math':'2,80 €','el-define':'Η φωτοσύνθεση είναι η διαδικασία με την οποία τα φυτά χρησιμοποιούν το φως του ήλιου για να φτιάξουν τροφή.','el-email':'Γεια σου Νίκο,\nη συνάντηση μεταφέρεται για την Παρασκευή στις 11:00.\nΦιλικά','el-summary':'Το σχολείο κλείνει τη Δευτέρα λόγω απεργίας και τα μαθήματα αναπληρώνονται το Σάββατο.','el-plan':'1. Χώρισε την ύλη σε ενότητες.\n2. Φτιάξε πρόγραμμα για κάθε μέρα.\n3. Κάνε επανάληψη με παλιά θέματα.','mixed-translate':'Good morning, I would like a coffee without sugar.','mixed-reply-greek':'Ο διαχειριστής κωδικών πρόσβασης είναι μια εφαρμογή που αποθηκεύει με ασφάλεια όλους τους κωδικούς σου.','mixed-code-switch':'Cold.','en-context':'Thessaloniki'};
  const byPrompt=new Map(tasks.map(t=>[t.prompt,t.id]));
  const idOf=body=>byPrompt.get((body.messages||[]).filter(m=>m.role==='user').at(-1)?.content);
  const fetcher=async(url,options)=>{
    const body=JSON.parse(options.body),id=idOf(body),host=new URL(url).hostname;
    if(host==='api.anthropic.com')return respond(fixtures.anthropic(good[id]||'ok'));
    if(id==='en-math')return respond({error:{message:'overloaded'}},503);
    return respond(fixtures.chat(id?.startsWith('el-')?'This is an English answer.':(good[id]||'ok')));
  };
  const routes=validateRoutes([
    {provider:'anthropic',model:'dry-run-a',id:'anthropic:dry-run-a',label:'Dry run A - always right',keyEnv:'DRY',authorized:true,plans:['free'],inputUsdPerMillion:1,outputUsdPerMillion:5,capabilities:['text'],contextWindow:200000,maxOutput:4096,reasoningTier:'standard'},
    {provider:'mistral',model:'dry-run-b',id:'mistral:dry-run-b',label:'Dry run B - wrong language',keyEnv:'DRY',authorized:true,plans:['free'],inputUsdPerMillion:.2,outputUsdPerMillion:.6,capabilities:['text'],contextWindow:200000,maxOutput:4096,reasoningTier:'standard'}
  ]);
  return {routes,fetcher,keys:{DRY:'dry-run'}};
}

async function main(argv=process.argv.slice(2)){
  const arg=name=>{const i=argv.indexOf(name);return i>=0?argv[i+1]:undefined;};
  const set=loadSet(),live=argv.includes('--live');
  let routes,fetcher,keys=process.env;
  if(live){
    if(process.env.TALBY_BENCH_LIVE!=='1')throw new Error('A live run makes paid calls. Set TALBY_BENCH_LIVE=1 to confirm.');
    if(!process.env.TALBY_ROUTES)throw new Error('Set TALBY_ROUTES to the models to compare.');
    routes=validateRoutes(resolveRoutes(JSON.parse(process.env.TALBY_ROUTES)),{strict:true}).filter(r=>keys[r.keyEnv]);
    if(!routes.length)throw new Error('None of the configured routes has its key in the environment.');
    const limit=Math.round(Number(arg('--max-usd')??'1')*1e6),worst=worstCase(routes,set.tasks);
    if(!Number.isSafeInteger(limit)||limit<1)throw new Error('--max-usd must be a positive amount.');
    if(worst>limit)throw new Error(`Worst-case cost $${(worst/1e6).toFixed(2)} is above --max-usd $${(limit/1e6).toFixed(2)}. Raise it or compare fewer models.`);
    console.log(`Live run: ${routes.length} models × ${set.tasks.length} tasks, worst case $${(worst/1e6).toFixed(4)}.`);
  }else{({routes,fetcher,keys}=dryRunFixtures(set.tasks));console.log('Dry run with scripted answers. No network. Use --live for real calls.');}
  const report=await run({routes,tasks:set.tasks,keys,fetcher});
  console.log(table(report.summary));
  const out=arg('--out');
  if(out){fs.writeFileSync(out,JSON.stringify({set:set.version,live,at:new Date().toISOString(),...report},null,2));console.log('Report written to',out);}
  return report;
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exit(1);});
module.exports={loadSet,grade,greekShare,run,summarize,worstCase,dryRunFixtures,main};
