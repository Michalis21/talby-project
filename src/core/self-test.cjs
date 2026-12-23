'use strict';
// “Test yourself”: Talby asks itself a fixed set of things, runs them for real on this PC and says what worked.
// Only requests that look and never change anything are here, and `only` checks that each one is still read that way
// before it runs. The report names the abilities, never what they found, so it is safe to copy to anyone.
const is=(type,key,value)=>i=>i?.type===type&&(!key||i[key]===value);
const answer=pattern=>i=>i?.type==='calculation'&&pattern.test(String(i.result));
const CASES=[
  {name:'Arithmetic',say:'What’s 18 percent of 240?',expect:answer(/\b43\.2\b/)},
  {name:'Numbers said as words',say:'Split ninety euros four ways',expect:answer(/\b22\.50\b/)},
  {name:'Unit conversion',say:'Convert five miles to kilometers',expect:answer(/\b8\.0467\b/)},
  {name:'Dates',say:'How many days until March third?',expect:answer(/\bdays? until\b/)},
  {name:'Battery',say:'How much battery do I have?',only:is('system','control','battery')},
  {name:'Disk space',say:'How much disk space do I have?',only:is('system','control','disk')},
  {name:'Finding installed apps',say:'Is Notepad installed?',only:is('app-search')},
  {name:'Timers',say:'Show my timers',only:is('timer-list')},
  {name:'Task list',say:'How many tasks do I have?',only:is('task','op','list')},
  {name:'Stopwatch',say:'What does the stopwatch say?',only:is('stopwatch','op','status')},
  {name:'Seeing what’s playing',say:'What’s playing right now?',only:is('now-playing')},
  {name:'Connected folders',say:'Show connected folders',only:is('folder-connections')},
];
const LIMIT=8000;
async function run({interpret,execute,now=()=>Date.now(),limit=LIMIT}){
  const rows=[];
  for(const c of CASES){
    const from=now();let ok=false,why='';
    try{
      const intent=interpret(c.say);
      if(c.expect){ok=c.expect(intent);if(!ok)why='wrong answer';}
      else if(!c.only(intent))why='not understood';
      else{let timer;try{await Promise.race([execute(intent),new Promise((_,no)=>{timer=setTimeout(()=>no(new Error('no answer in time')),limit);})]);ok=true;}finally{clearTimeout(timer);}}
    }catch(error){why=String(error?.message||'failed').split('\n')[0].slice(0,120);}
    rows.push({name:c.name,ok,ms:Math.max(0,Math.round(now()-from)),why});
  }
  return rows;
}
function report(rows){
  const bad=rows.filter(r=>!r.ok),slowest=rows.filter(r=>r.ok).sort((a,b)=>b.ms-a.ms)[0];
  const head=bad.length?`${rows.length-bad.length} of ${rows.length} checks worked on this PC.`:`All ${rows.length} checks worked on this PC.`;
  return [head,...bad.map(r=>`✕ ${r.name}: ${r.why}`),...rows.filter(r=>r.ok).map(r=>`✓ ${r.name}`),slowest?`Slowest: ${slowest.name}, ${slowest.ms} ms. Nothing was changed, and no AI was used.`:'Nothing was changed, and no AI was used.'].join('\n');
}
function parseSelfTest(text){
  const t=String(text||'').toLowerCase().replace(/[.?!]+$/,'').replace(/\s+/g,' ').trim();
  return /^(?:test yourself|test (?:all )?(?:your|talby(?:'|’)?s?) actions|check (?:all )?your actions|run (?:a )?(?:self[- ]?test|action test)|try (?:all )?your actions)$/.test(t)?{type:'help',topic:'self-test'}:null;
}
module.exports={CASES,run,report,parseSelfTest};
