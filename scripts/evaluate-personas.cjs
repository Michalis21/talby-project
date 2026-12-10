'use strict';
// Simulated 100-profile programme (PART 11). Every profile is a synthetic persona: a speaking style and a
// working context, each saying five everyday requests the way that person would. Nothing here is real
// user feedback. A request passes when Talby's routing entry (the one the desktop executor uses) picks the
// same action and target as for the plain wording; string fields are compared without case, because
// speech recognition decides capitals. Usage: node scripts/evaluate-personas.cjs [--json]
const {previewRoute}=require('../src/core/request-routing.cjs');
const TASKS=['Open Discord','Close Notepad','Turn up the volume','Find files about taxes','Play some jazz on Spotify','Maximize Chrome','Show my notes','Open Spotify','Set a timer for 10 minutes','Remind me in 20 minutes to call Anna','Turn the volume down','Set the volume to 40','Take a screenshot','What is the weather in London tomorrow','Pause the music','Next song','Lock my computer','Create a folder called Invoices','Show my timers','What does ephemeral mean','Open github.com','Minimize Chrome','Add buy milk to my tasks','Read that aloud','Search the web for cheap flights to Rome','Mute','Open Downloads','Show me the desktop','Morning briefing','Open Calculator','Set a timer for 25 minutes','Open Notepad'];
const lc=s=>s[0].toLowerCase()+s.slice(1);
// How people actually phrase a request out loud, from terse to chatty.
const STYLES=[
  ['terse',t=>t],['polite',t=>`Could you please ${lc(t)}?`],['filler',t=>`Um, ${lc(t)}.`],['wake word',t=>`Hey Talby, ${lc(t)}.`],
  ['courteous tail',t=>`${t} please.`],['indirect',t=>`I'd like you to ${lc(t)}.`],['asking',t=>`Can you ${lc(t)} for me?`],
  ['name first',t=>`Talby, ${lc(t)}.`],['speech-to-text, no punctuation',t=>t.toLowerCase().replace(/[?!,]|\.(?=\s|$)/g,'')],['needs and thanks',t=>`I need you to ${lc(t)}, thanks.`],
  // Held-out styles, written after the first ten passed, to check the fixes generalise.
  ['greeting first',t=>`Hey, could you ${lc(t)} for me?`],['casual wake',t=>`Yo Talby ${lc(t)}`],['please just',t=>`Can you please just ${lc(t)}?`],
  ['ok-check',t=>`I want you to ${lc(t)}, ok?`],['rambling',t=>`So um ${lc(t)} please`],['tentative',t=>`Talby could you ${lc(t)} if possible`],
  ['thankful',t=>`Alright, ${lc(t)}. Thanks!`],['would-you',t=>`Would you ${lc(t)}?`],['no rush',t=>`${t} when you get a chance.`],['go ahead',t=>`Go ahead and ${lc(t)}.`]
];
const CONTEXTS=['student, laptop','retired, first PC','software developer, two monitors','nurse on night shifts','small-business owner','screen-reader user','non-native English speaker','parent working from home','teacher preparing lessons','gamer with a headset'];
// Phrasings no person says ("Can you what does X mean") are left out instead of counted as failures.
const unnatural=(style,task)=>/^(?:What|Next|Morning|Mute$)/.test(task)&&!['terse','filler','wake word','courteous tail','name first','speech-to-text, no punctuation','no rush'].includes(style);
const norm=r=>JSON.stringify(r,(k,v)=>['question','reason'].includes(k)?undefined:typeof v==='string'?v.toLowerCase():v);
function run(){
  const personas=[];let n=0;
  for(let c=0;c<CONTEXTS.length;c++)for(let s=0;s<10;s++){
    const [style,say]=STYLES[(c*10+s)%STYLES.length];const tasks=[];
    for(let k=0;tasks.length<5&&k<TASKS.length;k++){const task=TASKS[(n*5+k*7)%TASKS.length];if(!unnatural(style,task)&&!tasks.some(t=>t.task===task))tasks.push({task});}
    for(const t of tasks){t.said=say(t.task);const expect=norm(previewRoute(t.task,{messages:[],now:200000}));let got;try{got=norm(previewRoute(t.said,{messages:[],now:200000}));}catch(e){got='threw '+e.message;}t.pass=got===expect;if(!t.pass){t.expected=expect;t.got=got;}}
    personas.push({id:`P${String(++n).padStart(3,'0')}`,context:CONTEXTS[c],style,tasks});
  }
  const all=personas.flatMap(p=>p.tasks),passed=all.filter(t=>t.pass).length;
  return {kind:'simulated',personas:personas.length,requests:all.length,passed,rate:+(passed/all.length*100).toFixed(1),
    personasAllPassed:personas.filter(p=>p.tasks.every(t=>t.pass)).length,failures:all.filter(t=>!t.pass).map(({said,expected,got})=>({said,expected,got})),personaList:personas};
}
if(require.main===module){const r=run();if(process.argv.includes('--json'))console.log(JSON.stringify(r,null,2));else{console.log(`Simulated personas: ${r.personas}, requests: ${r.requests}, routed like the plain wording: ${r.passed} (${r.rate}%), personas with every request right: ${r.personasAllPassed}`);for(const f of r.failures)console.log('  ✗',f.said,'→',f.got.slice(0,120));}process.exitCode=r.failures.length?1:0;}
module.exports={run};
