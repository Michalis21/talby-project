'use strict';
// "How was my week?": a private recap built only from what Talby already keeps on this PC: tasks you ticked off,
// Tolby's log (what it noticed, what you ran by name), and how Tolby's nudges landed. Nothing is sent anywhere.
const DAY=86400000;
const plural=(n,w)=>n+' '+w+(n===1?'':'s');
function parseWeek(text){
  const s=String(text||'').normalize('NFKC').toLowerCase().replace(/[’']/g,'').replace(/[^a-z ]+/g,' ').replace(/\s+/g,' ').trim().replace(/^(?:hey )?(?:talby|tolby) /,'');
  if(/^(?:how was|how did) (?:my|the) (?:last )?(?:week|seven days)(?: go)?$|^(?:recap|sum up|summari[sz]e) my week$|^my week(?: in review)?$|^what did i (?:get done|do|finish) (?:this|last) week$|^week(?:ly)? recap$/.test(s))return {type:'help',topic:'tolby-week'};
  return null;
}
function weekRecap({tasks=[],shoreLog=[],stats=null,now=Date.now(),name='Tolby'}={}){
  const from=now-7*DAY,inWeek=t=>Number.isFinite(t)&&t>=from&&t<=now;
  const done=tasks.filter(x=>x?.done&&inWeek(x.completedAt)),log=shoreLog.filter(e=>inWeek(e.at));
  const ran=log.filter(e=>e.kind==='ran'),noticed=log.filter(e=>e.kind==='noticed');
  const byDay=new Map();for(const x of done){const d=new Date(x.completedAt).toLocaleDateString('en-GB',{weekday:'long'});byDay.set(d,(byDay.get(d)||0)+1);}
  const best=[...byDay.entries()].sort((a,b)=>b[1]-a[1])[0];
  const named=new Map();for(const e of ran){const m=/“([^”]{1,40})”/.exec(e.text);if(m)named.set(m[1],(named.get(m[1])||0)+1);}
  const top=[...named.entries()].sort((a,b)=>b[1]-a[1])[0];
  const useful=Object.values(stats?.useful||{}).reduce((a,b)=>a+b,0),notUseful=Object.values(stats?.dismissed||{}).reduce((a,b)=>a+b,0);
  const lines=['Your week, from what Talby keeps on this PC:'];
  lines.push('• Finished: '+(done.length?plural(done.length,'task')+(done.slice(0,3).length?' (“'+done.slice(0,3).map(x=>String(x.title).slice(0,30)).join('”, “')+'”'+(done.length>3?' and more':'')+')':'')+(best&&done.length>2?'. Most on '+best[0]+' ('+best[1]+')':'')+'.':'nothing ticked off, and that’s fine.'));
  if(top)lines.push('• You most often started “'+top[0]+'” ('+plural(top[1],'time')+').');
  if(noticed.length)lines.push('• '+name+' spoke up '+plural(noticed.length,'time')+(useful+notUseful?'; you marked '+useful+' useful and '+notUseful+' not useful, and it adjusts to that':'')+'.');
  if(lines.length===2&&!done.length&&!noticed.length&&!top)return 'There isn’t enough from this week yet to say anything useful. Talby only counts what you did with it, and nothing was sent anywhere.';
  lines.push('Counted only on this PC. Nothing was sent anywhere.');
  return lines.join('\n');
}
module.exports={parseWeek,weekRecap};
