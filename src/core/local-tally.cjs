'use strict';
// How much Talby did without any AI (CAT-A432): counts only, per day, kept for a year of months on this PC.
// No words, names or files are stored. "Without AI" means the request was answered by Talby's own code, so no
// tokens were used; answers written by the AI on this PC or by cloud AI are counted apart and never added to it.
const KEEP_DAYS=62;
const day=now=>{const d=new Date(now),two=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${two(d.getMonth()+1)}-${two(d.getDate())}`;};
const count=value=>Number.isSafeInteger(value)&&value>0?value:0;
const KINDS={pc:'own',web:'own',local:'ai',cloud:'ai'};
function add(tally,route,now=Date.now()){
  const kind=KINDS[route];if(!kind)return tally||null;
  const today=day(now),oldest=day(now-KEEP_DAYS*86400000);
  const days=Object.fromEntries(Object.entries(tally?.days||{}).filter(([key])=>/^\d{4}-\d\d-\d\d$/.test(key)&&key>=oldest&&key<=today));
  const row={own:count(days[today]?.own),ai:count(days[today]?.ai)};row[kind]++;days[today]=row;
  return {days,since:/^\d{4}-\d\d-\d\d$/.test(tally?.since||'')?tally.since:today};
}
// What was saved earlier, made safe to keep counting on.
function clean(tally,now=Date.now()){
  if(!tally?.days||typeof tally.days!=='object')return null;
  const today=day(now),oldest=day(now-KEEP_DAYS*86400000),days={};
  for(const [key,row] of Object.entries(tally.days))if(/^\d{4}-\d\d-\d\d$/.test(key)&&key>=oldest&&key<=today)days[key]={own:count(row?.own),ai:count(row?.ai)};
  return Object.keys(days).length?{days,since:/^\d{4}-\d\d-\d\d$/.test(tally.since||'')?tally.since:Object.keys(days).sort()[0]}:null;
}
// This calendar month and today. Returns null until something has been counted.
function summary(tally,now=Date.now()){
  if(!tally?.days)return null;
  const today=day(now),month=today.slice(0,7),out={today:{own:0,ai:0},month:{own:0,ai:0}};
  for(const [key,row] of Object.entries(tally.days))for(const kind of ['own','ai']){
    if(key.startsWith(month))out.month[kind]+=count(row?.[kind]);
    if(key===today)out.today[kind]+=count(row?.[kind]);
  }
  return out.month.own||out.month.ai?out:null;
}
module.exports={add,clean,summary,KEEP_DAYS};
