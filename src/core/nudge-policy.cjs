'use strict';
// When should Tolby speak up? OpenAI says its dots are "better at knowing when to check in", which is the hard part of a
// proactive assistant. Tolby's answer is a policy that runs on this PC and can be explained in one sentence:
//   - a daily budget of nudges, smaller when you keep dismissing them and never above 5;
//   - silence while you are in a full-screen app, sharing your screen or in a meeting;
//   - a kind of nudge you have marked "not useful" 3 times and found useful less than a quarter of the time stops speaking up
//     on its own (it is still there when you ask "What did I miss?");
//   - one nudge at a time, never the same one twice in a day.
// Only counts are kept (per kind of nudge), never what the nudge said or what you were doing.
const MAX_PER_DAY=5,MIN_PER_DAY=1,MUTE_AFTER=3,MUTE_BELOW=0.25;
const kindOf=id=>String(id||'').split(':')[0].slice(0,24)||'other';
const dayKey=(now)=>{const d=new Date(now);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
function cleanStats(value){
  const out={useful:{},dismissed:{}};if(!value||typeof value!=='object')return out;
  for(const key of ['useful','dismissed']){const src=value[key];if(!src||typeof src!=='object')continue;for(const [k,n] of Object.entries(src).slice(0,40)){if(/^[a-z-]{1,24}$/.test(k)&&Number.isFinite(n)&&n>=0)out[key][k]=Math.min(1000,Math.floor(n));}}
  return out;
}
function score(stats,kind){const u=stats.useful[kind]||0,d=stats.dismissed[kind]||0;return (u+1)/(u+d+2);}
function muted(stats,kind){const d=stats.dismissed[kind]||0;return d>=MUTE_AFTER&&score(stats,kind)<MUTE_BELOW;}
function budget(stats){const d=Object.values(stats.dismissed).reduce((a,b)=>a+b,0),u=Object.values(stats.useful).reduce((a,b)=>a+b,0);
  return Math.max(MIN_PER_DAY,Math.min(MAX_PER_DAY,MAX_PER_DAY-Math.floor(Math.max(0,d-u)/2)));}
// context: {fullscreen, screenShare, inMeeting}; shown: {day, ids:[...]} what has already been shown today.
function allow({id,now=Date.now(),stats,shown,context={}}){
  const s=cleanStats(stats),kind=kindOf(id),today=dayKey(now),seen=shown?.day===today?shown.ids||[]:[];
  if(context.fullscreen)return {ok:false,reason:'You are in a full-screen app, so Tolby waits.'};
  if(context.screenShare)return {ok:false,reason:'You are sharing your screen, so Tolby waits.'};
  if(context.inMeeting)return {ok:false,reason:'You are in a meeting, so Tolby waits.'};
  if(seen.includes(id))return {ok:true,reason:'Already shown today.'};
  if(muted(s,kind))return {ok:false,reason:'You marked this kind of nudge not useful, so Tolby only mentions it when you ask.'};
  if(seen.length>=budget(s))return {ok:false,reason:'Tolby has used today’s '+budget(s)+' nudge'+(budget(s)===1?'':'es')+'.'};
  return {ok:true,reason:'Within today’s budget of '+budget(s)+'.'};
}
function mark(stats,id,useful){const s=cleanStats(stats),kind=kindOf(id),key=useful?'useful':'dismissed';s[key][kind]=Math.min(1000,(s[key][kind]||0)+1);return s;}
function remember(shown,id,now=Date.now()){const today=dayKey(now),base=shown?.day===today?shown.ids||[]:[];return {day:today,ids:base.includes(id)?base:[...base,id].slice(-20)};}
function explain({finding,stats,context={},now=Date.now(),shown}){
  if(!finding)return 'Tolby hasn’t told you anything lately.';
  const s=cleanStats(stats),kind=kindOf(finding.id),u=s.useful[kind]||0,d=s.dismissed[kind]||0,verdict=allow({id:finding.id,now,stats:s,shown,context});
  return `${finding.text}\nWhy: ${finding.why||'It came from something on this PC.'}\nHow Tolby decided to say it: ${verdict.reason} You marked this kind of nudge useful ${u} time${u===1?'':'s'} and not useful ${d}. Say “Tolby, that wasn’t useful” or “Tolby, that was useful” and it will adjust.`;
}
function parseFeedback(text){
  const s=String(text||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z ]+/g,' ').replace(/\s+/g,' ').trim().replace(/^(?:hey )?(?:talby|tolby) /,'').replace(/^tolby /,'');
  if(/^(?:that|this) (?:wasnt|was not|isnt|is not) (?:useful|helpful)$|^not useful$|^(?:stop|dont) (?:telling|tell) me (?:that|this)$/.test(s))return {type:'help',topic:'tolby-feedback',useful:false};
  if(/^(?:that|this) (?:was|is) (?:useful|helpful)$|^(?:more like (?:that|this))$/.test(s))return {type:'help',topic:'tolby-feedback',useful:true};
  if(/^why did you (?:tell|show) me (?:that|this)$|^why (?:that|this)$$/.test(s))return {type:'help',topic:'tolby-why'};
  return null;
}
module.exports={MAX_PER_DAY,MIN_PER_DAY,MUTE_AFTER,kindOf,dayKey,cleanStats,score,muted,budget,allow,mark,remember,explain,parseFeedback};
