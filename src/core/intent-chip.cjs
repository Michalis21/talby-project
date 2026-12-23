'use strict';
// The pill's live "understood" chip: while the person is still speaking, the words heard so far are
// read with the same instant command reader, and a recognised action is shown as a short label
// ("Timer · 10 min"). Display only: nothing runs until the final transcript of the whole capture,
// which is read again from scratch. Requests for the AI, questions back and refusals show no chip.
const {interpretRequest}=require('./request-routing.cjs');

const cap=(s,n=34)=>{s=String(s||'').replace(/\s+/g,' ').trim();return s.length>n?s.slice(0,n-1).trimEnd()+'…':s;};
const title=s=>String(s||'').replace(/(^|[\s-])\p{Ll}/gu,c=>c.toUpperCase());
function duration(seconds){
  const s=Math.round(seconds);if(s<60)return s+' s';
  const h=Math.floor(s/3600),m=Math.round(s%3600/60);
  return h?(m?`${h} h ${m} min`:`${h} h`):`${m} min`;
}
const MEDIA={'play-pause':'Play or pause',pause:'Pause',play:'Play',next:'Next track',previous:'Previous track',stop:'Stop',seek:'Move in what’s playing',shuffle:'Shuffle',repeat:'Repeat'};
const WINDOW={minimize:'Minimise',maximize:'Maximise',close:'Close',focus:'Switch to',restore:'Restore',pin:'Keep on top',unpin:'Stop keeping on top',snap:'Snap',screen:'Other screen:',only:'Only',return:'Bring back'};

// action → {icon, label} or null. icon is a short name the pill maps to a glyph.
function chipFor(action){
  if(!action||typeof action!=='object')return null;
  switch(action.type){
    case 'timer':{
      const alarm=/^Alarm \((\d{1,2}:\d\d(?: [AP]M)?)\)$/.exec(action.label||'');
      if(alarm)return {icon:'alarm',label:'Alarm · '+alarm[1]};
      return {icon:'timer',label:(action.label?'Reminder · ':'Timer · ')+duration(action.seconds)+(action.label?': '+cap(action.label,18):'')};
    }
    case 'timer-cancel':return {icon:'timer',label:action.reminder?(action.all?'Cancel all reminders':'Cancel reminder'):action.all?'Cancel all timers':'Cancel timer'};
    case 'timer-list':return {icon:'timer',label:'Show timers'};
    case 'stopwatch':return {icon:'timer',label:'Stopwatch · '+action.op};
    case 'app':case 'start-app':return {icon:'open',label:'Open '+cap(title(action.target||action.name),26)};
    case 'calculation':return typeof action.result==='string'&&action.result.length<=48?{icon:'answer',label:cap(action.result,48)}:{icon:'answer',label:'Quick answer'};
    case 'weather':return {icon:'weather',label:'Weather'+(action.place?' · '+cap(action.place,16):'')+(action.day&&action.day!=='today'?' · '+action.day:'')};
    case 'media':if(action.by)return {icon:'media',label:(action.by<0?'Back ':'Ahead ')+duration(Math.abs(action.by))};
      return {icon:'media',label:MEDIA[action.key]||'Media'};
    case 'now-playing':return {icon:'media',label:'What’s playing'};
    case 'search':return {icon:'search',label:'Search “'+cap(action.query,22)+'”'};
    case 'address':return {icon:'open',label:'Go to '+cap(action.host,24)};
    case 'screenshot':return {icon:'capture',label:action.target==='window'?'Screenshot · window':'Screenshot'};
    case 'window':return {icon:'window',label:(WINDOW[action.op]||'Window')+(action.app&&action.app!=='this'?' '+cap(title(action.app),18):'')};
    case 'news':return {icon:'search',label:action.topic?'News: '+action.topic:'Top news'};
    case 'start-menu':return {icon:'window',label:'Start menu'};
    case 'show-desktop':return {icon:'window',label:'Show desktop'};
    case 'task':return {icon:'list',label:action.op==='add'&&action.title?'Add “'+cap(action.title,20)+'”':'Your list'};
    case 'define':return {icon:'answer',label:'Define “'+cap(action.word,20)+'”'};
    case 'research':return {icon:'search',label:'Research · '+cap(action.topic,22)};
    case 'calendar':return {icon:'calendar',label:action.op==='add'?'Add to calendar':'Calendar'+(action.span?' · '+action.span:'')};
    case 'files':return {icon:'list',label:action.query?'Find “'+cap(action.query,20)+'”':'Files'};
    case 'clipboard':return {icon:'list',label:'Clipboard'};
    case 'recycle-bin':return {icon:'list',label:action.op==='empty'?'Empty Recycle Bin':'Recycle Bin'};
    case 'power':return {icon:'system',label:{restart:'Restart',shutdown:'Shut down',cancel:'Cancel shutdown',sleep:'Sleep'}[action.op]||'Power'};
    case 'undo':return {icon:'system',label:'Undo'};
    case 'listen':return {icon:'system',label:'Listen'};
    case 'mic-off':return {icon:'system',label:'Microphone off'};
    case 'system':{
      try{const {describeControl}=require('./system-controls.cjs');const text=describeControl(action);if(typeof text==='string'&&text)return {icon:'system',label:cap(text,34)};}catch{}
      return {icon:'system',label:'Computer setting'};
    }
    case 'plan':return Array.isArray(action.steps)&&action.steps.length>1?{icon:'list',label:action.steps.length+' steps'}:null;
    default:return null;
  }
}
// A clause still open at the end ("…, no", "…except", "…and then", "…όχι") may be about to change the request,
// so the chip stays hidden until the next word arrives: a provisional intent is never shown on a correction marker.
const OPEN_END=/(?:^|[\s,])(?:no|nope|wait|actually|sorry|instead|except|but|and|then|or|also|plus|not|don't|dont|rather|όχι|οχι|άκυρο|ακυρο|περίμενε|περιμενε|εκτός|εκτος|αλλά|αλλα|και|μετά|μετα)[\s,.…]*$/i;
// A coin, a die or a pick is drawn once, when the request is finished. Drawn again with every live word, the pill
// would show heads and the answer would say tails.
function byChance(text){let drawn=false;require('./quick-answers.cjs').quickAnswer(text,{pick:()=>{drawn=true;return 0;}});return drawn;}
// Live words → chip. Two words at least, so "set" or "open" alone shows nothing.
function liveChip(text){
  if(typeof text!=='string')return null;
  if(OPEN_END.test(text.trim()))return null;
  const words=text.trim().split(/\s+/).filter(Boolean);
  if(words.length<2||text.length>280)return null;
  try{const action=interpretRequest(text);return action?.type==='calculation'&&(byChance(text)||byChance(require('./other-words.cjs').otherWords(text)||''))?{icon:'answer',label:'Ready when you are'}:chipFor(action);}catch{return null;}
}
module.exports={chipFor,liveChip,duration};
