'use strict';
const {rx}=require('./rx.cjs');
// Everyday requests that used to fall through to the (slower) AI path although they are plain
// computer commands: show the desktop, dark mode, do not disturb, the Recycle Bin, power, "spotify".
// Anything that can lose work (shut down, restart, sleep) always asks first and never forces apps
// to close: Windows still asks to save open documents.

const POWER_OPS=Object.freeze(['shutdown','restart','sleep','signout','cancel']);
const PC='(?:the |my |this )?(?:computer|pc|laptop|windows|machine)';

function seconds(durationText,durationNumbers){
  const prepared=durationNumbers(String(durationText||''));
  const unit=/(\d+(?:[.,]\d+)?)\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?|δευτερολεπτ[α-ω]*|λεπτ[α-ω]*|ωρ[α-ω]*)(?![\p{L}])/gu;
  const parts=[...prepared.matchAll(unit)];
  if(!parts.length||prepared.replace(unit,'').replace(/(?:^|\s)(?:and|και)(?=\s|$)/g,'').trim())return null;
  const total=parts.reduce((sum,m)=>sum+Number(m[1].replace(',','.'))*(/^(?:h|ωρ)/.test(m[2])?3600:/^(?:m|λεπτ)/.test(m[2])?60:1),0);
  return Number.isInteger(total)&&total>=1&&total<=86400?total:null;
}

// s: the folded, punctuation-free request. Returns an intent or null.
function parseEverydayExtras(s,{durationNumbers}={}){
  let m;
  // "Mute notifications for an hour": Windows can't be switched on a timer by an app, so this opens the same page as without the time.
  s=s.replace(/^((?:mute|silence|pause|stop|turn off|disable|block)\s+(?:all |my |the )?notifications?)\s+for\s+(?:an?\s+|\d+\s*)?(?:hour|hours|min|mins|minutes?|day|days)$/,'$1');
  if(/^(?:(?:turn on|turn off|switch (?:to|on|off)|enable|disable|use|go)\s+)?night (?:mode|theme)$/.test(s))
    return {type:'system',control:'settings',page:'colors'};
  if(/^(?:(?:turn on|turn off|switch on|switch off|enable|disable|start|stop|use)\s+)?(?:do not disturb|dnd|focus assist|focus mode|notifications? off)(?: mode)?(?: (?:on|off))?$|^(?:turn|switch) (?:do not disturb|focus assist) (?:on|off)$|^(?:mute|silence|pause|stop) (?:all )?notifications$|^(?:turn|switch) (?:off|on) (?:all |my |the )?notifications$|^(?:turn|switch) (?:all |my |the )?notifications (?:off|on)$|^(?:disable|enable|block) (?:all |my |the )?notifications$|^no (?:more )?notifications$|^μην ενοχλειτε$/.test(s))
    return {type:'system',control:'settings',page:'notifications'};
  if(/^(?:show(?: me)?|go to|take me to)(?: the| my)? desktop$|^(?:minimi[sz]e|hide) (?:all|everything)(?: windows| apps)?$|^(?:δειξε|πηγαινε)(?: μου)?(?: στην| την)? επιφανεια εργασιας$/.test(s))
    return {type:'show-desktop'};
  // The Start menu is the Windows key; "open start" alone used to ask which app to open.
  if(/^(?:open|show|bring up|pull up|launch|press|hit|tap|go to)(?: me)?(?: the| my)? (?:windows|win|start) (?:key|menu|button)$|^(?:open|show|launch) start$|^(?:start menu|windows key)$|^ανοιξε (?:το )?(?:μενου )?start$|^ανοιξε το μενου εναρξης$/.test(s))return {type:'start-menu'};
  // Text size is one Windows-wide setting; app zoom (Ctrl and +) differs per app, so Talby opens Text size.
  if(/^(?:make|set)(?: the| all| my)? (?:text|font|letters|writing)(?: on (?:the|my) screen| everywhere)? (?:bigger|larger|smaller|easier to read)$|^(?:increase|decrease|change|adjust)(?: the| my)? (?:text|font) size$|^(?:bigger|larger|smaller) (?:text|font|letters)$|^text size(?: settings)?$|^(?:μεγαλωσε|μικρυνε) (?:τα )?γραμματα$/.test(s))
    return {type:'system',control:'settings',page:'text-size'};
  // Closing every window at once could lose unsaved work, so Talby asks for something narrower.
  if(/^(?:close|quit|shut|exit)(?: down)? (?:all|every|everything)(?: (?:open|of (?:my|the)))?(?: windows| apps| programs)?$|^κλεισε (?:ολα|ολες)(?: τα παραθυρα| τις εφαρμογες)?$/.test(s))
    return {type:'clarify',message:'I won’t close every window at once, because unsaved work could be lost. Say “close Chrome”, or “minimize all windows” to clear the screen.'};
  if(/^(?:open|show)(?: me)?(?: the| my)? (?:recycle bin|trash|bin)$|^(?:ανοιξε|δειξε)(?: τον| το)? καδο(?: ανακυκλωσης)?$/.test(s))return {type:'recycle-bin',op:'open'};
  if(/^(?:empty|clear|clean)(?: out)?(?: the| my)? (?:recycle bin|trash)$|^(?:αδειασε|καθαρισε)(?: τον| το)? καδο(?: ανακυκλωσης)?$/.test(s))return {type:'recycle-bin',op:'empty'};
  // Power. "Turn off" alone or "go to sleep" could be meant for Talby, so the computer must be named.
  if(/^(?:cancel|abort|stop|undo)(?: the| my)? (?:scheduled )?(?:shut ?down|restart|reboot|power off)$|^(?:ακυρωσε|σταματα)(?: τον| την)? (?:τερματισμο|επανεκκινηση)$/.test(s))return {type:'power',op:'cancel'};
  if((m=s.match(rx(`^(?:(?:shut ?down|power off)(?: ${PC})?|turn off ${PC}|turn ${PC} off|shut ${PC} down)(?: in (.{1,40}))?$`)))||(m=s.match(/^(?:κλεισε|τερματισε) (?:τον υπολογιστη|το pc|το λαπτοπ)(?: σε (.{1,40}))?$/))){
    if(!m[1])return {type:'power',op:'shutdown',delay:0};
    const delay=durationNumbers?seconds(m[1],durationNumbers):null;
    return delay?{type:'power',op:'shutdown',delay}:{type:'clarify',message:'When should the computer shut down? For example “Shut down in 30 minutes”.',clarification:{kind:'command'}};
  }
  if((m=s.match(rx(`^(?:restart|reboot)(?: ${PC})?(?: in (.{1,40}))?$`)))||(m=s.match(/^(?:επανεκκινηση|κανε επανεκκινηση)(?: (?:τον υπολογιστη|στον υπολογιστη|το pc))?$/))){
    if(!m[1])return {type:'power',op:'restart',delay:0};
    const delay=durationNumbers?seconds(m[1],durationNumbers):null;
    return delay?{type:'power',op:'restart',delay}:{type:'clarify',message:'When should the computer restart? For example “Restart in 10 minutes”.',clarification:{kind:'command'}};
  }
  if(/^(?:sign|log) (?:me )?(?:out|off)(?: (?:of|from) (?:windows|(?:the |my |this )?(?:computer|pc|laptop)))?(?: now)?$|^(?:sign|log) out of my account$|^αποσυνδεσε με$|^αποσυνδεση$/.test(s))return {type:'power',op:'signout'};
  if(rx(`^(?:put ${PC} to sleep|sleep ${PC}|${PC} sleep|(?:turn on )?sleep mode|hibernate(?: ${PC})?)$`).test(s)||/^(?:βαλε (?:τον υπολογιστη|το pc|το λαπτοπ|το laptop) σε (?:αναστολη|υπνο)|(?:αναστολη|υπνος) (?:υπολογιστη|λαπτοπ))$/.test(s))return {type:'power',op:'sleep'};
  return null;
}
function validateEverydayStep(step){
  if(!step||typeof step!=='object')return null;
  if(step.type==='show-desktop'){if(Object.keys(step).length!==1)throw new Error('Show desktop takes no options.');return {type:'show-desktop'};}
  if(step.type==='start-menu'){if(Object.keys(step).length!==1)throw new Error('The Start menu takes no options.');return {type:'start-menu'};}
  if(step.type==='recycle-bin'){if(!['open','empty'].includes(step.op)||Object.keys(step).length!==2)throw new Error('Invalid Recycle Bin action.');return {type:'recycle-bin',op:step.op};}
  if(step.type==='power'){
    if(!POWER_OPS.includes(step.op))throw new Error('Invalid power action.');
    if(step.op==='shutdown'||step.op==='restart'){if(!Number.isInteger(step.delay)||step.delay<0||step.delay>86400||Object.keys(step).length!==3)throw new Error('Invalid power delay.');return {type:'power',op:step.op,delay:step.delay};}
    if(Object.keys(step).length!==2)throw new Error('Invalid power action.');return {type:'power',op:step.op};
  }
  return null;
}
const GRACE_SECONDS=15;
// "Stop", "wait" or "no" right after a shutdown or restart cancels it.
const STOP_WORDS=/^(?:stop|wait|no|nope|don'?t|cancel|cancel (?:it|that)|hold on|stop (?:it|that)|never ?mind|not now|keep working)$/;
function graceCancel(text,lastPower,now=Date.now()){if(!lastPower||now-lastPower.at>(GRACE_SECONDS+5)*1000)return null;const t=String(text||'').toLowerCase().replace(/[’‘]/g,"'").replace(/[.!?,]+/g,'').replace(/\s+/g,' ').trim();return STOP_WORDS.test(t)?{type:'power',op:'cancel'}:null;}
function powerArgs(action){
  const a=validateEverydayStep(action);
  // No /f: Windows still asks apps with unsaved work, so nothing is lost silently.
  // "Shut down" with no time gets a short grace period instead of a dialog (silent confirm, innovation 22):
  // Windows shows its own notice, and "Stop" within it cancels.
  if(a.op==='shutdown')return ['/s','/t',String(a.delay||GRACE_SECONDS)];
  if(a.op==='restart')return ['/r','/t',String(a.delay||GRACE_SECONDS)];
  if(a.op==='cancel')return ['/a'];
  if(a.op==='signout')return ['/l'];
  return null;
}
function humanDelay(total){const h=Math.floor(total/3600),m=Math.floor(total%3600/60),s=total%60;return [h&&`${h} hour${h>1?'s':''}`,m&&`${m} minute${m>1?'s':''}`,s&&`${s} second${s>1?'s':''}`].filter(Boolean).join(' ');}
function powerMessage(a){
  if(a.op==='cancel')return 'Cancelled the scheduled shutdown or restart.';
  if(a.op==='sleep')return 'Putting the computer to sleep.';
  if(a.op==='signout')return 'Signing you out of Windows. Windows will ask before closing apps with unsaved work.';
  const verb=a.op==='shutdown'?'shut down':'restart';
  return a.delay?`The computer will ${verb} in ${humanDelay(a.delay)}. Say “Cancel the ${a.op==='shutdown'?'shutdown':'restart'}” to stop it.`:`The computer will ${verb} in ${GRACE_SECONDS} seconds. Say “Stop” to keep working. Windows will ask before closing apps with unsaved work.`;
}
module.exports={graceCancel,GRACE_SECONDS,parseEverydayExtras,validateEverydayStep,powerArgs,powerMessage,POWER_OPS,humanDelay};
