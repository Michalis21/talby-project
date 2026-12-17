'use strict';
// Tolby learns small daily habits from what you do, never from what is inside anything: only which of your own apps you opened and at what hour.
// Stored as counts (app key -> day -> hour), kept 21 days. When a habit has held on 4 of the last 14 days of the same kind (weekday or weekend),
// Tolby offers the open at that hour, once a day, if you have not already opened the app today. One tap opens it; “Not useful” still teaches Tolby.
const KEEP_DAYS=21,NEED_DAYS=4,LOOK_DAYS=14,MAX_APPS=40;
const dayKey=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const isWeekend=d=>d.getDay()===0||d.getDay()===6;
const clean=(habits,now)=>{
  const out={},cut=dayKey(new Date(now-KEEP_DAYS*86400000));
  for(const [app,days] of Object.entries(habits&&typeof habits==='object'?habits:{}).slice(0,MAX_APPS)){
    if(!/^[a-z0-9-]{1,40}$/.test(app)||!days||typeof days!=='object')continue;
    const keep={};for(const [d,h] of Object.entries(days))if(/^\d{4}-\d\d-\d\d$/.test(d)&&d>=cut&&Number.isInteger(h)&&h>=0&&h<24)keep[d]=h;
    if(Object.keys(keep).length)out[app]=keep;
  }
  return out;
};
// Records the first open of each app per day (the hour you first reach for it).
function record(habits,app,now=Date.now()){
  const d=new Date(now),out=clean(habits,now);
  if(!/^[a-z0-9-]{1,40}$/.test(app||''))return out;
  const days=out[app]||(out[app]={}),k=dayKey(d);
  if(!(k in days))days[k]=d.getHours();
  return out;
}
// Returns [{app,hour}] for habits due now. told: Set of "app:day" already offered.
function due(habits,now=Date.now(),told=new Set()){
  const d=new Date(now),today=dayKey(d),hour=d.getHours(),found=[];
  for(const [app,days] of Object.entries(clean(habits,now))){
    if(today in days||told.has(app+':'+today))continue;
    const hours=[];
    for(let i=1;i<=LOOK_DAYS;i++){const p=new Date(now-i*86400000);const h=days[dayKey(p)];if(h!==undefined&&isWeekend(p)===isWeekend(d))hours.push(h);}
    if(hours.length<NEED_DAYS)continue;
    const typical=[...hours].sort((a,b)=>a-b)[Math.floor(hours.length/2)];
    if(Math.abs(typical-hour)<=0&&hours.filter(h=>Math.abs(h-typical)<=1).length>=NEED_DAYS)found.push({app,hour:typical,days:hours.length});
  }
  return found;
}
// “Tolby, forget my habits” wipes the counts; “stop suggesting apps” / “suggest apps again” switches the offers off and on.
function parseHabits(text){
  const s=String(text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z ]+/g,' ').replace(/\s+/g,' ').trim();
  if(!/^(?:hey )?tolby /.test(s))return null;const t=s.replace(/^(?:hey )?tolby /,'');
  if(/^(?:forget|clear|delete|reset|wipe) (?:all )?(?:my )?(?:habits|routines learned|app habits)$/.test(t))return {type:'help',topic:'tolby-habits',op:'forget'};
  if(/^(?:stop|dont) (?:suggesting|offering) (?:me )?(?:apps|habits)$|^(?:turn|switch) (?:off )?(?:habits|app suggestions)(?: off)?$/.test(t))return {type:'help',topic:'tolby-habits',op:'off'};
  if(/^(?:suggest|offer) (?:me )?(?:apps|habits) again$|^(?:turn|switch) (?:on )?(?:habits|app suggestions)(?: on)?$/.test(t))return {type:'help',topic:'tolby-habits',op:'on'};
  return null;
}
module.exports={record,due,clean,dayKey,parseHabits};
