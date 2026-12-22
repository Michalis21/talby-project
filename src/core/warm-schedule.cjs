'use strict';
const {clockOf:readClock}=require('./clock.cjs');
// Warm before you ask (N2): Talby notices the half-hours when you usually ask the on-device AI
// something (weekdays and weekends apart) and starts the model a couple of minutes before, so the
// first answer skips the model load. Kept: only the times of recent questions (no text), on this
// PC, the last 21 days, at most 200. LocalAI.warm() still refuses when memory is tight.
const SLOT=30*60000,DAY=86400000,KEEP_DAYS=21,MAX=200,LEAD=3*60000,MIN_DAYS=3;
const slotOf=t=>{const d=new Date(t);return d.getHours()*2+(d.getMinutes()>=30?1:0);};
const weekend=t=>{const g=new Date(t).getDay();return g===0||g===6;};
const dayKey=t=>{const d=new Date(t);return d.getFullYear()*1000+Math.floor((d-new Date(d.getFullYear(),0,1))/DAY);};
function clean(times,now=Date.now()){
  return (Array.isArray(times)?times:[]).filter(t=>Number.isFinite(t)&&t<=now&&now-t<KEEP_DAYS*DAY).sort((a,b)=>a-b).slice(-MAX);
}
// Adds a question time; one per 10 minutes is enough to learn a habit.
function record(times,now=Date.now()){const list=clean(times,now);if(list.length&&now-list[list.length-1]<10*60000)return list;return clean([...list,now],now);}
// True when the next few minutes fall in a slot where you asked on at least 3 different days of the
// same kind (weekday or weekend) in the last 3 weeks.
function shouldWarm(times,now=Date.now()){
  const ahead=now+LEAD,slot=slotOf(ahead),kind=weekend(ahead);
  const days=new Set();
  for(const t of clean(times,now))if(slotOf(t)===slot&&weekend(t)===kind&&dayKey(t)!==dayKey(now))days.add(dayKey(t));
  return days.size>=MIN_DAYS;
}
// For "how I knew": the habit in words, or '' when there is none yet.
function describe(times,now=Date.now()){
  const counts=new Map();
  for(const t of clean(times,now)){const k=(weekend(t)?'w':'d')+slotOf(t);const s=counts.get(k)||new Set();s.add(dayKey(t));counts.set(k,s);}
  const best=[...counts.entries()].filter(([,s])=>s.size>=MIN_DAYS).sort((a,b)=>b[1].size-a[1].size)[0];
  if(!best)return '';
  const slot=Number(best[0].slice(1)),h=Math.floor(slot/2),m=slot%2?'30':'00';
  return `You often ask around ${readClock(String(h).padStart(2,'0')+':'+m)} on ${best[0][0]==='w'?'weekends':'weekdays'}, so the on-device AI starts a few minutes before.`;
}
module.exports={record,shouldWarm,describe,clean,SLOT,LEAD};
