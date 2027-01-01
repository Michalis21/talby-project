'use strict';
// Learned moves (CAT-A502): once a cloud action worked and the screen proved it, Talby keeps the steps as control names and
// repeats them on this PC the next time, with no AI request and nothing sent. Skydive works everything out again each time.
// Kept: names of controls, keys, and typed words only when they were in the person's own request. A task that needed a "Go ahead"
// is never kept, so nothing that sends, pays or deletes can repeat by itself.
const {fold}=require('./screen-memory.cjs');
const sameRequest=require('./same-request.cjs');
const {riskyName}=require('./risky-click.cjs');
// A click on words read from the picture has the kind “Words” and is found again the same way, on this PC.
const {validateKeyStep}=require('./key-press.cjs');
// Everyone keeps up to 200: it all stays on this PC and costs nothing (CAT-A514).
const MAX=200,MAX_STEPS=12,MISSES=3,WAYS=12;
const keyOf=(goal,app)=>`${fold(goal)}|${fold(app)}`;
function cleanMove(m){
  if(!m||typeof m!=='object')return null;const str=(v,n)=>typeof v==='string'&&v.trim()&&v.length<=n&&!/[\x00-\x1f\x7f]/.test(v);
  if(m.do==='click'||m.do==='double'||m.do==='right')return str(m.name,80)&&str(m.kind,40)&&!riskyName(m.name)?{do:m.do,name:m.name,kind:m.kind}:null;
  if(m.do==='wait')return {do:'wait'};
  if(m.do==='type')return str(m.text,500)?{do:'type',text:m.text}:null;
  if(m.do==='key'){try{validateKeyStep({type:'keys',combo:m.combo,repeat:1});return {do:'key',combo:m.combo};}catch{return null;}}
  if(m.do==='scroll')return ['up','down'].includes(m.direction)?{do:'scroll',direction:m.direction}:null;
  if(m.do==='open')return str(m.name,60)?{do:'open',name:m.name}:null;
  return null;
}
// Learned once, used with new words: “make a folder called Holiday” also does “make a folder called Work”. Only where the one
// thing typed was said in the request, at least three other words match exactly, and nothing else in the steps names it.
// A joining word or a preposition means the new words carry a second instruction or a place, not just a name.
const JOINS=/(?:^| )(?:and|then|also|after|before|or|but|instead|in|into|inside|on|to|from|for|with|under)(?: |$)/;
const slotOf=(goal,moves,expect)=>{
  const typed=moves.filter(m=>m.do==='type');if(typed.length!==1)return null;
  const value=fold(typed[0].text),said=` ${fold(goal)} `,at=value.length>1?said.indexOf(` ${value} `):-1;
  if(at<0||said.indexOf(` ${value} `,at+1)>=0)return null;
  const before=said.slice(0,at).trim(),after=said.slice(at+value.length+2).trim();
  if(`${before} ${after}`.split(' ').filter(Boolean).length<3)return null;
  const names=text=>` ${fold(text)} `.includes(` ${value} `);
  if(moves.some(m=>m.name&&names(m.name))||names(expect)&&fold(expect)!==value)return null;
  return {before,after};
};
// The new words as they were said, capitals and all; null when the request isn't this template.
function fill({before,after},goal,app=''){
  const tokens=String(goal||'').split(/\s+/).filter(t=>fold(t)),said=sameRequest.words(goal,app);
  // The fixed words may be said another way too (CAT-A557): “create a folder named …” is “make a new folder called …”.
  const head=before?sameRequest.words(before):[],tail=after?sameRequest.words(`x ${after}`).slice(1):[];
  if(said.length<=head.length+tail.length||head.some((w,i)=>said[i].c!==w.c)||tail.some((w,i)=>said[said.length-tail.length+i].c!==w.c))return null;
  let from=head.length?said[head.length-1].to+1:0;const to=tail.length?said[said.length-tail.length].from:said[said.length-1].to+1;
  // “a”, “the” and “my” just before the new words belong to the sentence, unless the learned words ended without one.
  while(from<to-1&&sameRequest.LITTLE.has(fold(tokens[from])))from++;
  const n=to-from;if(n<1||n>6)return null;
  const value=tokens.slice(from,to).join(' ').replace(/[.,;:!?…]+$/,'').replace(/^[“"']+|[”"']+$/g,'');
  return value&&value.length<=60&&!JOINS.test(fold(value))?value:null;
}
// The same request in other words (CAT-A557). What a task types must still be in what was said.
function reworded(list,goal,app){
  return [...list].reverse().find(e=>{const own=appOf(e);
    return own===fold(app)&&[goalOf(e),...(e.ways||[])].some(way=>sameRequest.same(way,goal,own))&&e.moves.every(m=>m.do!=='type'||` ${fold(goal)} `.includes(` ${fold(m.text)} `));})||null;
}
function find(list,goal,app){
  const exact=list.find(e=>e.key===keyOf(goal,app))||reworded(list,goal,app);if(exact)return exact;
  // A fill-in wording that worked before (CAT-A564) takes new words like the first one did.
  for(const e of [...list].reverse()){
    if(appOf(e)!==fold(app))continue;
    for(const frame of [e.slot,...(e.frames||[])]){
      const value=frame&&fill(frame,goal,appOf(e));if(value)return filled(e,value);
    }
  }
  return null;
}
// The task with its one typed word replaced; the task itself when it types the same as before.
function filled(e,value){
  const old=e.moves.find(m=>m.do==='type')?.text;
  if(!value||fold(value)===fold(old))return e;
  return {...e,entry:e,moves:e.moves.map(m=>m.do==='type'?{...m,text:value}:{...m}),expect:fold(e.expect)===fold(old)?value:e.expect};
}
// Taught tasks as the AI may be asked about them: this app's, and those of an app the request names.
function choices(list,app,said){
  const words=` ${fold(said)} `;
  return cleanMoves(list).filter(e=>appOf(e)===fold(app)||words.includes(` ${appOf(e)} `)).sort((a,b)=>(b.used||b.at)-(a.used||a.at)).map(e=>{
    const slot=e.slot||e.frames?.[0];
    return {key:e.key,app:appOf(e),typed:Boolean(slot),say:slot?`${slot.before} <value> ${slot.after}`.trim():e.alias?`${e.alias}: ${goalOf(e)}`:goalOf(e)};});
}
// A wording that was judged and then worked is kept with its task, so it is never asked about again.
function phrase(list,key,goal,value=''){
  return cleanMoves(list).map(e=>{
    if(e.key!==key)return e;
    const said=fold(goal);
    if(!value)return {...e,ways:[...(e.ways||[]).filter(w=>w!==said),said].slice(-WAYS)};
    const at=` ${said} `.indexOf(` ${fold(value)} `);if(at<0)return e;
    const frame={before:said.slice(0,at).trim(),after:said.slice(at+fold(value).length).trim()};
    if(!frame.before&&!frame.after)return e;
    return {...e,frames:[...(e.frames||[]).filter(f=>f.before!==frame.before||f.after!==frame.after),frame].slice(-WAYS)};
  });
}
const appOf=e=>e.key.slice(e.key.lastIndexOf('|')+1),goalOf=e=>e.key.slice(0,e.key.lastIndexOf('|'));
// The app a request was learned in, when it is one Talby knows in any wording: it can then come to the front by itself.
function knows(list,text){
  if(typeof text!=='string'||text.length>300)return null;
  const all=cleanMoves(list);
  for(const app of new Set(all.map(e=>e.key.slice(e.key.lastIndexOf('|')+1)).filter(Boolean)))if(find(all,text,app))return {alias:text,goal:text,app,said:text,reworded:true};
  return null;
}

// Reads what was saved, dropping anything that is not exactly a kept move.
function cleanMoves(value){
  const out=[];
  for(const e of Array.isArray(value)?value:[]){
    if(!e||typeof e.key!=='string'||e.key.length>700||typeof e.expect!=='string'||!e.expect||e.expect.length>80||!Array.isArray(e.moves)||!e.moves.length||e.moves.length>MAX_STEPS)continue;
    const moves=e.moves.map(cleanMove);if(moves.some(m=>!m))continue;
    const slot=e.slot&&typeof e.slot.before==='string'&&typeof e.slot.after==='string'&&typeof e.slot.app==='string'&&slotOf(e.key.slice(0,e.key.lastIndexOf('|')),moves,e.expect);
    const alias=typeof e.alias==='string'&&/^[^\x00-\x1f\x7f]{2,40}$/.test(e.alias)?e.alias:null;
    const short=v=>typeof v==='string'&&v.length<=300&&!/[\x00-\x1f\x7f]/.test(v);
    const ways=Array.isArray(e.ways)?e.ways.filter(w=>w&&short(w)).slice(-WAYS):[];
    const frames=Array.isArray(e.frames)&&moves.filter(m=>m.do==='type').length===1?e.frames.filter(f=>f&&short(f.before)&&short(f.after)&&(f.before||f.after)).map(f=>({before:f.before,after:f.after})).slice(-WAYS):[];
    out.push({...(ways.length?{ways}:{}),...(frames.length?{frames}:{}),key:e.key,expect:e.expect,moves,at:Number.isFinite(e.at)?e.at:0,...(alias?{alias}:{}),...(Number.isFinite(e.used)?{used:e.used}:{}),...(Number.isSafeInteger(e.runs)&&e.runs>0?{runs:e.runs}:{}),...(slot?{slot:{...slot,app:e.slot.app}}:{}),...(Number.isSafeInteger(e.misses)&&e.misses>0?{misses:e.misses}:{})});
  }
  return out.slice(-MAX);
}
function recall(list,goal,app){const found=find(cleanMoves(list),goal,app);if(!found)return null;const {entry,...known}=found;return known;}
// Returns the new list, or the old one when this run must not be kept.
function learn(list,{goal,result,now=Date.now()}){
  const old=cleanMoves(list),run=result?.run;
  // The replay format has only one app identity. Never flatten a cross-window workflow into it.
  if(run?.multipleWindows)return old;
  // Done again from memory: “that task” now means this one.
  if(result?.state==='done'&&result.learned&&run){const found=find(old,goal,run.app),entry=found?.entry||found;if(!entry)return old;
    // A repaired replay keeps the new names; what was typed stays as first learned (CAT-A515).
    const fixed=e=>result.repaired&&run.moves.length===e.moves.length?e.moves.map((m,i)=>m.name&&m.kind?cleanMove({...m,name:run.moves[i].name,kind:run.moves[i].kind})||m:m):e.moves;
    return old.map(e=>{if(e!==entry)return e;const {misses,...rest}=e;return {...rest,moves:fixed(e),used:now,runs:(e.runs||0)+1};});}
  if(result?.state!=='done'||result.learned||!run||run.show||run.helped||run.risky||run.game||run.bad||!run.moves.length||run.moves.length>MAX_STEPS)return old;
  const said=` ${fold(goal)} `;
  if(run.moves.some(m=>m.do==='type'&&!said.includes(` ${fold(m.text)} `)))return old;
  const moves=run.moves.map(cleanMove);if(moves.some(m=>!m))return old;
  const key=keyOf(goal,run.app),slot=slotOf(goal,moves,result.expect);
  const alias=old.find(e=>e.key===key)?.alias;
  return [...old.filter(e=>e.key!==key),{key,expect:result.expect,moves,at:now,...(alias?{alias}:{}),...(slot?{slot:{...slot,app:fold(run.app)}}:{})}].slice(-MAX);
}
// A task the person showed (CAT-A518), kept under the name they gave it. Null when it can't be kept.
function teach(list,{name,app,expect,moves,now=Date.now()}){
  const key=keyOf(name,app),[entry]=cleanMoves([{key,expect,moves,at:now,alias:name}]);if(!entry?.alias)return null;
  const rest=cleanMoves(list).filter(e=>e.key!==key).map(e=>e.alias&&fold(e.alias)===fold(name)?(({alias:_,...other})=>other)(e):e);
  return [...rest,entry].slice(-MAX);
}
// What would be repeated for this request is what gets dropped, whether it was learned from these words or others.
const forget=(list,goal,app)=>{const all=cleanMoves(list),found=find(all,goal,app),gone=found?.entry||found;return all.filter(e=>e!==gone);};
// A replay that didn't work is not thrown away at once: the app may only have been on another page (CAT-A515).
function miss(list,goal,app){
  const all=cleanMoves(list),found=find(all,goal,app),entry=found?.entry||found;if(!entry)return all;
  const misses=(entry.misses||0)+1;return misses>=MISSES?all.filter(e=>e!==entry):all.map(e=>e===entry?{...e,misses}:e);
}
// The learned tasks in words, newest first. Where the last words can change, they are shown as “…”.
function tell(list){
  const all=cleanMoves(list).sort((a,b)=>b.at-a.at);
  if(!all.length)return 'I haven’t learned any tasks yet. When something on your screen works once, I can usually do it again by myself.';
  const lines=all.slice(0,12).map(e=>{const app=e.key.slice(e.key.lastIndexOf('|')+1),said=e.slot?`${e.slot.before} … ${e.slot.after}`.trim():e.key.slice(0,e.key.lastIndexOf('|'));return `• ${e.alias?`**${e.alias}**: `:''}“${said}”${app?` in ${app}`:''}${e.runs?`, done ${e.runs===1?'once':`${e.runs} times`} since`:''}`;});
  return `I’ve learned ${all.length===1?'1 thing':`${all.length} things`}, and can do ${all.length===1?'it':'them'} by myself, with no AI:\n${lines.join('\n')}${all.length>12?`\n…and ${all.length-12} more.`:''}\nSay “forget the last task you learned” or “forget learned moves” to remove them.`;
}
// The same tasks as rows for the Commands sheet (CAT-A440): taught once, then one tap away.
function rows(list){
  return cleanMoves(list).sort((a,b)=>b.at-a.at).slice(0,12).map(e=>{const cut=e.key.lastIndexOf('|'),goal=e.key.slice(0,cut),name=e.key.slice(cut+1),app=name.charAt(0).toUpperCase()+name.slice(1),say=e.alias||goal;
    return {id:'learned',title:e.alias?goal:app?`In ${app}`:'Learned',example:say.charAt(0).toUpperCase()+say.slice(1),permission:`Talby learned this${app?` in ${app}`:''} and replays it on this PC, with no AI`};});
}
// Your own words for a learned task (CAT-A513): “call that task morning setup”, then just “morning setup”.
function name(list,alias,now=Date.now()){
  const all=cleanMoves(list),when=e=>Math.max(e.at,e.used||0),last=all.reduce((a,e)=>!a||when(e)>=when(a)?e:a,null);if(!last)return null;
  // A name belongs to one task only.
  const next=all.map(e=>e===last?{...e,alias}:e.alias&&fold(e.alias)===fold(alias)?(({alias:_,...rest})=>rest)(e):e);
  return {list:next,goal:last.key.slice(0,last.key.lastIndexOf('|')),app:last.key.slice(last.key.lastIndexOf('|')+1)};
}
// The task these words name, or null: the name itself, or “do/run/start (my) <name>”.
function named(list,text){
  if(typeof text!=='string'||text.length>80)return null;
  const said=fold(text).replace(/^(?:hey |ok |okay )?(?:talby|tolby) /,'').replace(/ please$/,''),bare=said.replace(/^(?:do|run|start) (?:my |the )?/,'').replace(/^my /,'');
  const e=cleanMoves(list).find(x=>x.alias&&[said,bare].includes(fold(x.alias).replace(/^my /,'')));
  return e?{alias:e.alias,goal:e.key.slice(0,e.key.lastIndexOf('|')),app:e.key.slice(e.key.lastIndexOf('|')+1)}:null;
}
// Several learned tasks in one sentence (CAT-A525): “tidy lines, then send report”. Every part must be a learned task: its name, or its request in any wording (CAT-A560).
function chain(list,text){
  if(typeof text!=='string'||text.length>200)return null;
  const parts=text.replace(/[.!]+$/,'').split(/\s*,?\s+(?:and )?then\s+/i);if(parts.length<2||parts.length>4)return null;
  const all=parts.map(part=>{const task=named(list,part)||knows(list,part);return task&&{...task,said:part};});
  return all.every(Boolean)?all:null;
}
// “Now do the same for Maria, John and Eleni” (CAT-A590): the task just learned, once for each new name, with no AI.
// “Do that for everything I copied” (CAT-A668): the taught task once per copied line, the first column of a spreadsheet.
const COPIED=/^(?:(?:and )?(?:now )?(?:do|repeat|run) (?:the same|that|this|it)(?: again)? (?:for|with|on) (?:all (?:of )?(?:them|these|those)|everything|every(?: ?one| item| row| line| name)?|each(?: one| item| row| line| name)?)(?: that)?(?: i(?: just)? copied| (?:on|in|from) (?:the |my )?(?:clipboard|copied list)))[.!]*$/i;
const wantsCopied=text=>COPIED.test(String(text||'').trim());
const MOST_COPIED=100;
function again(list,text,now=Date.now(),copied=''){
  const many=wantsCopied(text),m=many?[]:/^(?:(?:and )?(?:now )?(?:do|repeat) (?:the same|that|it)(?: again)? (?:for|with)|(?:and )?(?:now|again) for|same (?:again )?for) (.{1,200}?)[.!]*$/i.exec(String(text||'').trim());if(!m)return null;
  const values=(many?String(copied).split(/\r?\n/).map(l=>l.split('\t')[0]):m[1].split(/\s*(?:,\s*(?:and\s+)?|\s+and\s+)\s*/i)).map(v=>v.trim()).filter(Boolean);
  if(!values.length||values.length>(many?MOST_COPIED:8)||values.some(v=>v.length>60))return null;
  const task=cleanMoves(list).filter(e=>e.slot&&now-e.at<86400000).sort((a,b)=>b.at-a.at)[0];if(!task)return null;
  const app=task.key.slice(task.key.lastIndexOf('|')+1);
  return values.map(v=>{const goal=`${task.slot.before} ${v} ${task.slot.after}`.trim();return {goal,said:goal,alias:v,app};});
}
// Experience memory (CAT-A678): tasks that worked before in this app, closest to this request, shown to the planner as worked
// examples. Only everyday wordings and button names go, never what was typed or a name of the person’s own.
function examples(list,goal,app,most=3){
  const shared=require('./shared-moves.cjs'),stems=t=>new Set(fold(t).split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>2).map(w=>w.slice(0,4))),want=stems(goal),seen=new Set();
  return cleanMoves(list).map(e=>{
    const at=e.key.lastIndexOf('|'),typed=e.moves.find(m=>m.do==='type'),said=e.key.slice(0,at),words=typed?said.replace(fold(typed.text),shared.BLANK):said;
    if(e.key.slice(at+1)!==fold(app)||e.misses||!shared.everyday(words))return null;
    const steps=e.moves.map(m=>m.name!==undefined?(shared.uiLabel(m.name)?`${m.do} “${m.name}”`:null):m.do==='key'?`press ${m.combo}`:m.do==='type'?'type the value':m.do==='scroll'?`scroll ${m.direction}`:'');
    const score=[...stems(words)].filter(w=>want.has(w)).length;
    return !score||steps.includes(null)?null:{score,line:`“${words.replace(shared.BLANK,'…')}” worked here before with: ${steps.filter(Boolean).join(', ')}.`};
  }).filter(Boolean).sort((a,b)=>b.score-a.score).filter(x=>!seen.has(x.line)&&seen.add(x.line)).slice(0,most).map(x=>x.line);
}
// Two tasks that keep following each other (CAT-A532): the third time, say they can be one sentence. Offered once,
// never run by itself.
function followed(pairs,before,after,now=Date.now()){
  const list=(Array.isArray(pairs)?pairs:[]).filter(p=>p&&typeof p.a==='string'&&typeof p.b==='string'&&p.n>0).slice(-30);
  if(!before?.alias||!after||before.alias===after||!(now-before.at>=0&&now-before.at<=300000))return {pairs:list,offer:null};
  const same=list.find(p=>p.a===before.alias&&p.b===after),n=(same?.n||0)+1;
  return {pairs:[...list.filter(p=>p!==same),{a:before.alias,b:after,n}].slice(-30),offer:n===3?[before.alias,after]:null};
}
// One step put right by hand (CAT-A526): only that step changes, and the task gets a fresh start.
function mend(list,key,index,move){
  const all=cleanMoves(list),entry=all.find(e=>e.key===key),good=cleanMove(move);
  if(!entry||!good||!good.name||!(index>=0&&index<entry.moves.length)||!entry.moves[index].name)return null;
  const {misses,...rest}=entry;
  return all.map(e=>e===entry?{...rest,moves:entry.moves.map((m,i)=>i===index?good:m)}:e);
}
const newest=list=>cleanMoves(list).sort((a,b)=>b.at-a.at)[0]||null;
const forgetLast=list=>{const all=cleanMoves(list),gone=all.reduce((a,e)=>!a||e.at>=a.at?e:a,null);return all.filter(e=>e!==gone);};
module.exports={examples,again,wantsCopied,choices,phrase,filled,knows,followed,chain,mend,teach,miss,MISSES,rows,name,named,tell,newest,forgetLast,recall,learn,forget,cleanMoves,keyOf,MAX,MAX_STEPS};
