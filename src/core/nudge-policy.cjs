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
const kindOf=id=>{const p=String(id||'').split(':');return (p[0]==='event'&&/^[a-z]{3,12}$/.test(p[1]||'')?'event-'+p[1]:p[0]).slice(0,24)||'other';};
const dayKey=(now)=>{const d=new Date(now);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
function cleanStats(value){
  const out={useful:{},dismissed:{}};if(!value||typeof value!=='object')return out;
  for(const key of ['useful','dismissed']){const src=value[key];if(!src||typeof src!=='object')continue;for(const [k,n] of Object.entries(src).slice(0,100)){if(/^[a-z-]{1,24}$/.test(k)&&Number.isFinite(n)&&n>=0)out[key][k]=Math.min(1000,Math.floor(n));}}
  return out;
}
// Time of day: Tolby also learns WHEN you wave a kind of nudge away (counts per kind and part of the day, nothing else).
const slotOf=now=>{const h=new Date(now).getHours();return h>=5&&h<12?'morning':h>=12&&h<17?'afternoon':h>=17&&h<22?'evening':'night';};
const slotKey=(kind,now)=>(kind+'-'+slotOf(now)).slice(0,24);
function score(stats,kind){const u=stats.useful[kind]||0,d=stats.dismissed[kind]||0;return (u+1)/(u+d+2);}
function muted(stats,kind){const d=stats.dismissed[kind]||0;return d>=MUTE_AFTER&&score(stats,kind)<MUTE_BELOW;}
const isSlot=k=>/-(?:morning|afternoon|evening|night)$/.test(k);
const total=o=>Object.entries(o).filter(([k])=>!isSlot(k)).reduce((a,[,b])=>a+b,0);
function budget(stats){const d=total(stats.dismissed),u=total(stats.useful);
  return Math.max(MIN_PER_DAY,Math.min(MAX_PER_DAY,MAX_PER_DAY-Math.floor(Math.max(0,d-u)/2)));}
// context: {fullscreen, screenShare, inMeeting}; shown: {day, ids:[...]} what has already been shown today.
function allow({id,now=Date.now(),stats,shown,context={},rules=[]}){
  const s=cleanStats(stats),kind=kindOf(id),today=dayKey(now),seen=shown?.day===today?shown.ids||[]:[];
  if(Number(context.quietUntil)>now)return {ok:false,reason:'You asked Tolby to be quiet until '+clockOf(context.quietUntil)+'.'};
  if(Number(context.focusUntil)>now)return {ok:false,reason:'Your focus session runs until '+clockOf(context.focusUntil)+', so Tolby waits.'};
  if(context.fullscreen)return {ok:false,reason:'You are in a full-screen app, so Tolby waits.'};
  if(context.screenShare)return {ok:false,reason:'You are sharing your screen, so Tolby waits.'};
  if(context.inMeeting)return {ok:false,reason:'You are in a meeting, so Tolby waits.'};
  if(rules.includes(kind))return {ok:false,reason:'You told Tolby to stop mentioning this.'};
  if(seen.includes(id))return {ok:true,reason:'Already shown today.'};
  if(muted(s,kind))return {ok:false,reason:'You marked this kind of nudge not useful, so Tolby only mentions it when you ask.'};
  {const sk=slotKey(kind,now),d=s.dismissed[sk]||0;if(d>=2&&score(s,sk)<=MUTE_BELOW&&!(s.useful[kind]>3*d))return {ok:false,reason:'You usually wave this kind of nudge away in the '+slotOf(now)+', so Tolby waits for another time of day.'};}
  if(seen.length>=budget(s))return {ok:false,reason:'Tolby has used today’s '+budget(s)+' nudge'+(budget(s)===1?'':'es')+'.'};
  return {ok:true,reason:'Within today’s budget of '+budget(s)+'.'};
}
function mark(stats,id,useful,now=Date.now()){const s=cleanStats(stats),kind=kindOf(id),key=useful?'useful':'dismissed',sk=slotKey(kind,now);s[key][kind]=Math.min(1000,(s[key][kind]||0)+1);s[key][sk]=Math.min(1000,(s[key][sk]||0)+1);return s;}
function remember(shown,id,now=Date.now()){const today=dayKey(now),base=shown?.day===today?shown.ids||[]:[];return {day:today,ids:base.includes(id)?base:[...base,id].slice(-20)};}
function explain({finding,stats,context={},now=Date.now(),shown}){
  if(!finding)return 'Tolby hasn’t told you anything lately.';
  const s=cleanStats(stats),kind=kindOf(finding.id),u=s.useful[kind]||0,d=s.dismissed[kind]||0,verdict=allow({id:finding.id,now,stats:s,shown,context});
  return `${finding.text}\nWhy: ${finding.why||'It came from something on this PC.'}\nHow Tolby decided to say it: ${verdict.reason} You marked this kind of nudge useful ${u} time${u===1?'':'s'} and not useful ${d}. Say “Tolby, that wasn’t useful” or “Tolby, that was useful” and it will adjust.`;
}
const clockOf=ts=>{const d=new Date(ts);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');};
// “Tolby, quiet for 2 hours” / “Tolby, quiet until 3 pm” / “Tolby, quiet until tomorrow” / “Tolby, you can talk again”: nothing is volunteered until then.
// Asking “What did I miss?” still shows everything. Only the end time is kept.
const MAX_QUIET_MS=48*3600*1000;
function parseQuiet(text,now=Date.now()){
  const s=String(text||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9: ]+/g,' ').replace(/\s+/g,' ').trim();
  if(!/^(?:hey )?tolby /.test(s))return null;
  const r=s.replace(/^(?:hey )?tolby /,'');
  if(/^(?:you can )?(?:talk|speak|nudge) (?:again|to me again)$|^back on$|^be back on$|^end quiet(?: time)?$|^stop being quiet$/.test(r))return {type:'help',topic:'tolby-quiet',until:0};
  let m=/^(?:be )?quiet for (an?|\d{1,3}|one|two|three|four|six|eight|twelve) (minutes?|mins?|hours?|hrs?)$/.exec(r);
  if(m){const words={a:1,an:1,one:1,two:2,three:3,four:4,six:6,eight:8,twelve:12},n=words[m[1]]||Number(m[1]),mins=/^h/.test(m[2])?n*60:n;
    if(n>=1&&mins>=5&&mins*60000<=MAX_QUIET_MS)return {type:'help',topic:'tolby-quiet',until:now+mins*60000};return null;}
  if(/^(?:be )?quiet until tomorrow(?: morning)?$/.test(r)){const d=new Date(now);d.setDate(d.getDate()+1);d.setHours(8,0,0,0);return {type:'help',topic:'tolby-quiet',until:d.getTime()};}
  m=/^(?:be )?quiet until (\d{1,2})(?::(\d{2}))? ?(am|pm)?$/.exec(r);
  if(m){let h=Number(m[1]);const min=Number(m[2]||0);if(min>59||h>24||(m[3]&&(h<1||h>12)))return null;
    if(m[3]==='pm'&&h<12)h+=12;if(m[3]==='am'&&h===12)h=0;if(h===24)h=0;
    const d=new Date(now);d.setHours(h,min,0,0);
    if(!m[3]&&h>=1&&h<=7&&d.getTime()<=now){d.setHours(h+12);} // “until 3”, said at noon, is this afternoon
    if(d.getTime()<=now)d.setDate(d.getDate()+1);
    if(d.getTime()-now>MAX_QUIET_MS)return null;return {type:'help',topic:'tolby-quiet',until:d.getTime()};}
  return null;
}
// “What did you hold back?”: Tolby is open about what it chose not to say today and why. Kept in memory only, for today, never saved.
function parseHeld(text){
  const s=String(text||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z ]+/g,' ').replace(/\s+/g,' ').trim().replace(/^(?:hey )?(?:talby|tolby) /,'');
  if(/^what did (?:you|tolby) (?:hold|keep) back(?: today)?$|^what (?:have|has) (?:you|tolby) (?:held|kept) back(?: today)?$|^what did (?:you|tolby) (?:keep quiet|stay quiet) about(?: today)?$|^what are you not telling me$/.test(s))return {type:'help',topic:'tolby-held'};
  return null;
}
function describeHeld(items,name='Tolby'){
  if(!items.length)return `${name} hasn’t held anything back today. Everything it noticed, it was free to say.`;
  return `${name} held back ${items.length===1?'1 thing':items.length+' things'} today:\n`+items.slice(0,8).map((x,i)=>`${i+1}. ${x.text} (${String(x.reason).replace(/\.$/,'')})`).join('\n')+'\nNothing was lost. Say “What did I miss?” to see everything now.';
}
function parseFeedback(text){
  const s=String(text||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z ]+/g,' ').replace(/\s+/g,' ').trim().replace(/^(?:hey )?(?:talby|tolby) /,'').replace(/^tolby /,'');
  if(/^(?:that|this) (?:wasnt|was not|isnt|is not) (?:useful|helpful)$|^not useful$|^(?:stop|dont) (?:telling|tell) me (?:that|this)$/.test(s))return {type:'help',topic:'tolby-feedback',useful:false};
  if(/^(?:that|this) (?:was|is) (?:useful|helpful)$|^(?:more like (?:that|this))$/.test(s))return {type:'help',topic:'tolby-feedback',useful:true};
  if(/^why did you (?:tell|show) me (?:that|this)$|^why (?:that|this)$$/.test(s))return {type:'help',topic:'tolby-why'};
  return null;
}

// Rules you set by voice ("Tolby, stop telling me about disk space"). They only change what Tolby volunteers: asking "What did I miss?" still shows everything.
const KINDS={overdue:'overdue tasks',soon:'meetings with no reminder',clash:'overlapping meetings',moved:'moved meetings',invite:'unanswered invitations',disk:'disk space',installers:'old installers',duplicate:'duplicate files',stale:'old files',early:'early meetings',promise:'promises you made','event-download':'finished downloads','event-meeting':'meeting heads-ups','event-resume':'reopen-last-session suggestions',routine:'routines you usually start'};
const KIND_WORDS={overdue:/overdue|late tasks?|tasks?/,'event-meeting':/meeting heads.?ups?|meeting alerts?/,soon:/meetings? (?:with(?:out)? (?:a )?reminders?)|reminders? for meetings?|upcoming meetings?/,clash:/overlap|clash|double.?booked|conflicting meetings?/,invite:/invit(?:e|ation)s?/,moved:/(?:moved|rescheduled) meetings?|meetings? that (?:were |are )?moved/,disk:/disk|storage|space/,installers:/installers?|setup files?/,duplicate:/duplicates?/,stale:/old files?|stale/,early:/early meetings?/,promise:/promises?|follow.?ups?/,'event-download':/downloads?/,'event-meeting':/meeting heads.?ups?|meeting alerts?/,routine:/routines?|shortcuts?/};
function kindFromWords(phrase){const p=String(phrase||'').toLowerCase();for(const [k,re] of Object.entries(KIND_WORDS))if(re.test(p))return k;return null;}
function parseRule(text){
  const s=String(text||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z ]+/g,' ').replace(/\s+/g,' ').trim().replace(/^(?:hey )?(?:talby|tolby) /,'').replace(/^tolby /,'');
  if(/^(?:what are|show|list) (?:tolbys |my tolby |the )?(?:tolby )?rules$|^what (?:rules|limits) (?:does|did) tolby (?:have|follow)$/.test(s))return {type:'help',topic:'tolby-rules'};
  let m=/^(?:stop (?:telling|reminding|warning|nudging) me (?:about|of)|dont (?:tell|remind|warn|nudge) me (?:about|of)|mute) (.{3,60})$/.exec(s);
  if(m){const kind=kindFromWords(m[1]);if(kind)return {type:'help',topic:'tolby-rule',kind,mute:true};}
  m=/^(?:tell|remind|warn) me (?:about|of) (.{3,60}) again$|^unmute (.{3,60})$/.exec(s);
  if(m){const kind=kindFromWords(m[1]||m[2]);if(kind)return {type:'help',topic:'tolby-rule',kind,mute:false};}
  return null;
}
function slotsLearned(s){return Object.keys(s.dismissed).filter(k=>isSlot(k)&&s.dismissed[k]>=2&&score(s,k)<=MUTE_BELOW).map(k=>{const m=/^(.*)-(morning|afternoon|evening|night)$/.exec(k),kind=Object.keys(KINDS).find(x=>(x+'-'+m[2]).slice(0,24)===k);return kind?KINDS[kind]+' in the '+m[2]:null;}).filter(Boolean).join(', ');}
function describeRules({level,muted=[],stats,name='Tolby',quietUntil=0}){
  const s=cleanStats(stats),lv={off:'off',observe:'observe only (it answers when you ask)',suggest:'suggest (it offers, you decide)',execute:'act with your OK'}[level]||level;
  const learned=Object.keys(KINDS).filter(k=>muted_(s,k)&&!muted.includes(k)).map(k=>KINDS[k]);
  return [`${name}'s rules:`,`• Level: ${lv}. Change it with “Let Tolby suggest” or “Let Tolby act with my OK”.`,
    `• Budget: up to ${budget(s)} offers a day, one at a time, never the same one twice in a day.`,
    quietUntil>Date.now()?`• Quiet time: Tolby is holding nudges until ${clockOf(quietUntil)}. Say “Tolby, you can talk again” to end it.`:'• Quiet time: none. Say “Tolby, quiet for 2 hours” or “Tolby, quiet until 3 pm” when you need focus.',
    '• Quiet: nothing while you are in a full-screen app or a meeting.',
    `• Stopped by you: ${muted.length?muted.map(k=>KINDS[k]||k).join(', '):'nothing'}. Say “Tolby, stop telling me about disk space”, or “Tell me about disk space again”.`,
    `• Times of day: ${slotsLearned(s)||'nothing learned yet'}.`,
    `• Stopped because you marked them not useful: ${learned.length?learned.join(', '):'nothing'}.`,
    '• Asking “What did I miss?” always shows everything.'].join('\n');
}
const muted_=muted;
module.exports={slotOf,slotKey,KINDS,parseRule,describeRules,kindFromWords,MAX_PER_DAY,MIN_PER_DAY,MUTE_AFTER,kindOf,dayKey,cleanStats,score,muted,budget,allow,mark,remember,explain,parseFeedback,parseQuiet,clockOf,parseHeld,describeHeld};
