'use strict';
// "Join my meeting", "Join my 3 o'clock", "Join the design review" (CAT-A415). The link is found in the connected calendar.
// Signature: it knows which one you mean. A meeting about to start beats the one that is running over, music is paused,
// and Talby stays quiet until the meeting ends. Hours early it says when it starts instead of opening an empty room.
// Only links of known meeting services are opened: an invitation is written by somebody else.
const SERVICES=[
  ['Zoom',/^(?:[a-z0-9-]+\.)*zoom(?:gov)?\.(?:us|com)$/,/^\/(?:j|my|s|w|wc)\/[^/]/],['Google Meet',/^meet\.google\.com$/,/^\/(?:[a-z]{3}-[a-z]{4}-[a-z]{3}|lookup\/[^/]+)\/?$/],
  ['Teams',/^teams\.(?:microsoft|live)\.com$/,/^\/(?:l\/meetup-join|meet)\/[^/]/],['Webex',/^(?:[a-z0-9-]+\.)*webex\.com$/,/^\/(?:meet|join|wbxmjs|m|[a-z0-9_.-]+\/j\.php)(?:\/|$)/i],
  ['Whereby',/^(?:[a-z0-9-]+\.)?whereby\.com$/,/^\/[^/]/],['Jitsi',/^meet\.jit\.si$/,/^\/[^/]/],['GoTo Meeting',/^(?:meet\.goto|(?:www\.|global\.)?gotomeeting|app\.goto)\.com$/,/^\/[^/]/]
];
// → {url, service} or null.
function meetingLink(value){
  let u;try{u=new URL(String(value));}catch{return null;}
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.href.length>1800)return null;
  const hit=SERVICES.find(([,host,at])=>host.test(u.hostname)&&at.test(u.pathname));return hit?{url:u.href,service:hit[0]}:null;
}
// The first meeting link in a line of a calendar file.
function linkIn(line){
  for(const m of String(line).slice(0,20000).replace(/&amp;/g,'&').matchAll(/https:\/\/[^\s"'<>\\,;)\]]{8,1800}/g)){const hit=meetingLink(m[0].replace(/[.:]+$/,''));if(hit)return hit;}
  return null;
}
const THING="(?:meeting|call|video ?call|video ?conference|(?:zoom|teams|google meet|webex) (?:call|meeting)|session|interview|class|lesson|webinar)";
const VERB="(?:join|hop (?:on|into|onto)|jump (?:on|into|onto)|get (?:me )?(?:in|into|on|onto)|enter|(?:take|bring|connect|put) me (?:to|into|in|through to)|go (?:to|into)|open|start|launch)";
const LEAD=/^(?:(?:hey |ok |okay )?talby[,:]? )?(?:(?:can|could|would) you )?(?:please )?/,TAIL=/(?:,? (?:please|thanks|thank you|for me))*[.!?]*$/;
const NOW='(?: (now|right now|early|anyway|already))?';
const PLAIN=new RegExp(`^${VERB} (?:the |my |this |our )?(?:next |current |upcoming )?${THING}(?: link)?${NOW}$|^${VERB} (?:the )?(?:zoom |teams |google meet |meet |meeting |video )?link (?:for|of|to) (?:the |my )?(?:next |current )?${THING}${NOW}$|^join (?:it|that|them|in)${NOW}$`);
const AT=new RegExp(`^join (?:the |my |our )?(\\d{1,2}(?:[:.]\\d{2})?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) ?(am|pm|o'?clock)?(?: ${THING})?${NOW}$`);
const NAMED=new RegExp(`^join (?:the |my |our )?(.{2,50}?)(?: ${THING})${NOW}$|^join (?:the |my |our )?${THING} (?:with|about|called|named|on|for) (.{2,50}?)${NOW}$|^join (?:the |my |our )?((?!(?:a|an|another|new|any) )(?:[\\p{L}\\p{N}&'-]+ ){0,2}(?:stand ?-?up|sync|retro(?:spective)?|all ?-?hands|check ?-?in|one ?-?on ?-?one|1:1|town ?hall|planning|review|demo|kick ?-?off))${NOW}$`,'u');
const HOURS={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12};
function parseJoin(text){
  if(typeof text!=='string'||text.length>110)return null;
  const said=text.toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().replace(LEAD,'').replace(TAIL,'');
  let m;
  if((m=PLAIN.exec(said)))return {type:'calendar',op:'join',...(m.slice(1).some(Boolean)?{early:true}:{})};
  if((m=AT.exec(said))){
    const [h,min='00']=m[1].split(/[:.]/);let hour=HOURS[h]??Number(h);if(hour>23||+min>59)return null;
    if(m[2]==='pm'&&hour<12)hour+=12;if(m[2]==='am'&&hour===12)hour=0;
    // Without am or pm, both three o'clocks fit; the calendar decides.
    return {type:'calendar',op:'join',time:`${String(hour).padStart(2,'0')}:${min}`,...(m[3]?{early:true}:{})};
  }
  if((m=NAMED.exec(said))){const title=(m[1]||m[3]||m[5]).replace(/^(?:next|current|upcoming) /,'').trim();if(/^(?:a|an|another|new|any)\b/.test(title)||title.length<2)return null;return {type:'calendar',op:'join',title,...(m[2]||m[4]||m[6]?{early:true}:{})};}
  return null;
}
const MIN=60000,SOON=15*MIN;
const fold=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
// events: from eventsBetween. → {event} to join now, {early} one that starts later, or {} for none.
function pickMeeting(events,{title,time,early}={},now=Date.now()){
  let list=events.filter(e=>!e.allDay&&e.end>e.start&&e.end>now);
  if(title){const want=fold(title).split(' ');list=list.filter(e=>{const has=fold(e.title).replace(/ /g,'')+' '+fold(e.title);return want.every(w=>has.includes(w));});}
  if(time){const [h,m]=time.split(':').map(Number);list=list.filter(e=>{const d=new Date(e.start);return d.getMinutes()===m&&(d.getHours()===h||h<=12&&d.getHours()===(h%12)+12);});}
  // An invitation nobody answered, or one marked as free, only when nothing else fits. A link decides between two at once.
  const rank=e=>(e.free?4:0)+(e.unanswered?2:0)+(e.link?0:1),by=(a,b)=>rank(a)-rank(b)||a.start-b.start;
  const soon=list.filter(e=>e.start>now-10*MIN&&e.start<=now+SOON).sort(by),on=list.filter(e=>e.start<=now).sort((a,b)=>rank(a)-rank(b)||b.start-a.start);
  const event=[...soon,...on].find(e=>e.link)||soon[0]||on[0];
  if(event)return {event,other:soon.find(e=>e!==event&&e.link&&Math.abs(e.start-event.start)<5*MIN)};
  const next=[...list].sort((a,b)=>a.start-b.start)[0];
  return next?early?{event:next}:{early:next}:{};
}
const clock=ms=>{const d=new Date(ms);return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;};
function howLate(start,now){const m=Math.round((now-start)/MIN);return m>=1?`it started ${m===1?'a minute':m<60?m+' minutes':'at '+clock(start)} ago`.replace(/(at \d\d:\d\d) ago/,'$1'):m<=-1?`it starts ${m<-60?'at '+clock(start):`in ${m===-1?'a minute':-m+' minutes'}`}`:'it’s starting now';}
function earlyMessage(e,now){
  const today=new Date(e.start).toDateString()===new Date(now).toDateString(),day=today?'':' on '+new Date(e.start).toLocaleDateString('en-GB',{weekday:'long'}),mins=Math.round((e.start-now)/MIN);
  return `Your next meeting is ${e.title} at ${clock(e.start)}${day}${mins<120?`, in ${mins} minutes`:''}.${e.link?' Say “Join it now” to open it early.':''}`;
}
const noLink=e=>`${e.title} has no meeting link in your calendar${e.location?`. It says: ${e.location.slice(0,120)}`:''}.`;
module.exports={parseJoin,meetingLink,linkIn,pickMeeting,earlyMessage,noLink,howLate,clock};
