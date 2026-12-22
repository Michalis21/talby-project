'use strict';
const {rx}=require('./rx.cjs');
// Client side of "Tolby while my PC is off" (Premium, opt-in). Talby sends only the page and price watches you already
// set (their address, your price rule, how often) to Talby's cloud runner, and brings back what it found. Nothing else
// leaves the PC: no files, screen words, clipboard, calendar or conversations. Turning it off asks the cloud to erase the jobs and inbox.
const HOUR=3600000;
// A scheduled question the cloud may answer while the PC is off: only public-knowledge topics, nothing personal.
const PUBLIC_Q=/\b(?:weather|forecast|news|headlines|exchange rate|stock price|score)\b/i,PERSONAL=/\b(?:my|mine|our|tolby|talby|brief|miss|tasks?|reminders?|calendar|files?|clipboard|screen|email|mail)\b/i;
const cloudQuestion=x=>x&&x.kind==='request'&&typeof x.text==='string'&&x.text.length>=5&&x.text.length<=200&&PUBLIC_Q.test(x.text)&&!PERSONAL.test(x.text);
function buildJobs(schedules){
  const jobs=[];
  for(const x of Array.isArray(schedules)?schedules:[]){
    if(cloudQuestion(x)&&jobs.length<8){jobs.push({id:String(x.id).replace(/[^\w-]/g,'').slice(0,40),kind:'brief',text:x.text.slice(0,200),label:x.text.slice(0,60),everyMs:(x.rule?.freq==='weekly'?7:1)*24*HOUR});continue;}
    if(!x||x.kind!=='watch'||typeof x.url!=='string'||!/^https:\/\//i.test(x.url))continue;
    let host='';try{host=new URL(x.url).hostname;}catch{continue;}
    jobs.push({id:String(x.id).replace(/[^\w-]/g,'').slice(0,40),kind:'watch',url:x.url.slice(0,600),label:host.slice(0,80),...(x.when?{when:x.when.op==='mentions'?{op:'mentions',text:String(x.when.text).slice(0,60)}:{op:x.when.op,value:x.when.value}}:{}),everyMs:x.interval==='daily'?24*HOUR:HOUR});
    if(jobs.length>=8)break;
  }
  return jobs;
}
const fingerprint=jobs=>JSON.stringify(jobs);
function parseCloudToggle(text){
  const s=String(text||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z ]+/g,' ').replace(/\s+/g,' ').trim().replace(/^(?:hey )?(?:talby|tolby) /,'');
  const away='(?:while (?:my |the )?(?:pc|computer|laptop) is (?:off|asleep|shut down)|when (?:my |the )?(?:pc|computer|laptop) is (?:off|asleep|shut down)|in the cloud|when im away|while im away)';
  if(rx(`^(?:let |have |make )?(?:tolby )?(?:keep )?(?:work(?:ing)?|watch(?:ing)?|check(?:ing)?|run(?:ning)?) ${away}$|^(?:turn on|enable|start) (?:cloud tolby|tolby ${away})$`).test(s))return {type:'help',topic:'tolby-cloud',on:true};
  if(rx(`^(?:stop|dont|do not) (?:let )?(?:tolby )?(?:work(?:ing)?|watch(?:ing)?|check(?:ing)?|run(?:ning)?) ${away}$|^(?:turn off|disable|stop) (?:cloud tolby|tolby ${away})$`).test(s))return {type:'help',topic:'tolby-cloud',on:false};
  if(/^(?:is )?cloud tolby (?:on|working|running)$|^what (?:is|does) tolby (?:doing|do) (?:while|when) (?:my )?(?:pc|computer) is off$/.test(s))return {type:'help',topic:'tolby-cloud-status'};
  return null;
}
// What came back from the cloud becomes shore-log lines; returns the lines to log and the ids to acknowledge.
function intake(items){
  const list=Array.isArray(items)?items.filter(i=>i&&typeof i.id==='string'&&typeof i.title==='string').slice(0,50):[];
  return {lines:list.map(i=>({text:`${i.title}: ${String(i.text||'').slice(0,100)} (found while your PC was off)`,why:String(i.why||'').slice(0,160)})),ids:list.map(i=>i.id)};
}
module.exports={cloudQuestion,buildJobs,fingerprint,parseCloudToggle,intake};
