'use strict';
// "When I open Zoom, pause the music", "When the timer ends, play music", "Tell me when the battery is full" (CAT-A389).
// One spoken sentence becomes a rule: no builder, no triggers to look up. Signature: "when" is read the way people mean
// it. A timer or a download ends once, so that runs once; opening an app is a habit, so that runs every time. The answer
// always says which, and "Show my rules" lists them. Only things that lose no work may run (mayRunLater), checked again each time.
// What is looked at: which apps have a window, the power cable, the battery level, the lock screen, and the connection.
const {processesFor}=require('./window-control.cjs');
const {mayRunLater,asPromise,plainWords,putBack}=require('./later.cjs');
const desk=require('./desk-time.cjs'),everyDay=require('./every-day.cjs');
const BACK_MS=5*60000,MOST_AWAKE=720,MAX_RULES=20,PENDING_MS=2*60000;
const PC='(?:pc|computer|laptop|machine|notebook|screen)',THE='(?:the |my |this )',END='(?:ends|ended|is done|is up|is over|is finished|is complete|finishes|finished|completes|goes off|rings|runs out)';
const POWER='(?:charger|power(?: cable| cord)?|cable|laptop|pc|computer|notebook)';
const EARS='(?:headphones|headset|earphones|earbuds|ear buds|airpods|buds)',USER='(?:an app|any app|another app|some app|an app or website|someone|somebody|anyone|anybody|something|anything)',USES='(?:uses|is using|opens|starts using|turns on|switches on|accesses|gets into)',COMES='(?:turns on|comes on|goes on|switches on|is on|is used|is being used|gets used|starts)';
const SPAN='(half an hour|an hour|\\d{1,3} (?:minutes?|mins?|hours?)|(?:one|two|three|five|ten|fifteen|twenty|thirty|forty five|sixty) (?:minutes?|mins?|hours?))';
const WORD={one:1,two:2,three:3,five:5,ten:10,fifteen:15,twenty:20,thirty:30,'forty five':45,sixty:60};
const minutesOf=s=>{if(!s)return 10;if(s==='half an hour')return 30;if(s==='an hour')return 60;const m=/^(.+) ([mh])\w*$/.exec(s),n=WORD[m[1]]||+m[1];return m[2]==='h'?n*60:n;};
const PLAIN=[
  // Before "unplug": headphones are not the charger. And before app names: "camera" is also an app.
  ['camera',`${USER} ${USES} ${THE}?(?:camera|webcam)|${THE}(?:camera|webcam) ${COMES}`],
  ['microphone',`${USER} (?:else )?(?:${USES} ${THE}?(?:microphone|mic)|(?:listens|is listening|starts listening)(?: to me| in)?)|${THE}(?:microphone|mic) ${COMES}`],
  ['headphones-off',`i (?:unplug|disconnect|take off|remove) ${THE}?${EARS}|${THE}${EARS} (?:disconnect|are (?:unplugged|disconnected)|is (?:unplugged|disconnected)|disconnects)`],
  ['headphones-on',`i (?:plug in|connect|put on) ${THE}?${EARS}|i (?:plug|put) ${THE}?${EARS} (?:in|on)|${THE}${EARS} (?:connect|are (?:plugged in|connected)|is (?:plugged in|connected)|connects)`],
  ['timer',`${THE}(?:timer|countdown) ${END}`],
  ['start',`${THE}?(?:pc|computer|laptop|windows) (?:starts(?: up)?|boots(?: up)?|turns on|is turned on|comes on)|i (?:start(?: up)?|turn on|switch on|boot(?: up)?|log ?in(?:to| to)?|sign ?in(?:to| to)?) ${THE}?(?:pc|computer|laptop|windows)|i turn ${THE}?(?:pc|computer|laptop) on|i (?:log|sign) ?in`],
  ['away',`(?:i'm|i am|i've been|i have been|nobody(?:'s| is)(?: here)?) (?:away|gone|idle|not (?:here|at ${THE}?(?:pc|computer|desk)))(?: from ${THE}?(?:pc|computer|laptop|desk))?(?: for (?:more than |over )?${SPAN})?|i (?:leave|walk away|step away|go away)(?: from)?(?: ${THE}?(?:pc|computer|laptop|desk))?(?: for (?:more than |over )?${SPAN})?|i don'?t touch (?:it|${THE}(?:pc|computer|laptop|keyboard|mouse)) for ${SPAN}`],
  ['download',`${THE}download(?: that's running)? ${END}`],
  ['unplug',`i (?:unplug|disconnect) ${THE}?${POWER}|${THE}(?:charger|laptop|cable) (?:is|gets) (?:unplugged|disconnected)|i'm on battery`],
  ['plug',`i plug in ${THE}?${POWER}|i plug ${THE}?${POWER} in|i (?:connect|charge) ${THE}?${POWER}|${THE}(?:charger|laptop|cable) (?:is|gets) (?:plugged in|connected)|${THE}(?:laptop|battery) (?:is|starts) charging`],
  ['unlock',`i unlock ${THE}?${PC}`],['lock',`i lock ${THE}?${PC}|${PC} (?:is|gets) locked`],
  ['online',`${THE}(?:internet|wi-?fi|connection|network) (?:is|comes|gets) (?:back(?: on| online)?|working(?: again)?)|i'm (?:back )?online(?: again)?`],
  // After “online”: “I'm back online” is about the connection (CAT-A418).
  ['back',`(?:i(?:'m| am| get| come| have come|'ve come)?|we get|we're) back(?: (?:to|at|in|on|in front of) ${THE}?(?:pc|computer|laptop|desk|office|work|screen|house))?(?: from (?!the pc)(?:(?:the|my|a) )?[a-z]+)?|i return(?: to ${THE}?(?:pc|computer|laptop|desk))?|i(?:'m| am) (?:at|on|using) ${THE}?(?:pc|computer|laptop)(?: again)?|i sit (?:back )?down(?: again)?`],
  ['battery-full',`${THE}battery (?:is|gets) (?:full|fully charged|charged)|${THE}(?:laptop|pc|computer) is (?:fully )?charged`],
  ['battery-above',`${THE}battery (?:reaches|hits|gets to|is at|is above|is over|goes above|goes over) (\\d{1,3}) ?(?:%|percent)`],
  ['battery-low',`${THE}battery (?:is|gets|runs|is getting) low|${THE}battery (?:drops|falls|goes|is|gets) (?:to|under|below) (\\d{1,3}) ?(?:%|percent)`]
];
const OPENED='(?:opens|starts|launches|is open|is opened|is running|gets opened)',CLOSED='(?:closes|quits|exits|is closed|gets closed|shuts)';
const WHEN='(whenever|when|every ?time|each time|as soon as|once|the next time|next time|if)';
const LEAD=/^(?:(?:hey |ok |okay )?talby[,:]? )?(?:(?:can|could|would) you )?(?:please )?/,TAIL=/(?:,? (?:please|thanks|thank you))*[.!?]*$/;
const TELL=/^(?:(?:tell|notify|alert|ping|warn) me|let me know|give me a (?:shout|heads up))$/,REMIND=/^remind me (?:to |about |that )?(.{3,120})$/;
const known=name=>{const app=processesFor(name);return app.guess?null:{...app,label:processesFor(app.label).guess?name.replace(/(^| )\p{L}/gu,c=>c.toUpperCase()):app.label};};

// The condition at the start of the words → {on, app?, at?, rest}. App names are tried longest first: "Visual Studio Code opens".
function readCondition(words){
  for(const [on,re] of PLAIN){
    const m=new RegExp(`^(?:${re})(?=$|,| )`).exec(words);
    if(!m)continue;
    if(on==='away'){const at=minutesOf(m.slice(1).find(Boolean));return at>=1&&at<=240?{on,at,rest:words.slice(m[0].length)}:null;}
    const at=m.slice(1).find(Boolean);if(at&&(+at<5||+at>100))return null;
    return {on:on==='battery-above'&&+at===100?'battery-full':on,...(on==='battery-low'?{at:at?+at:20}:on==='battery-above'&&+at<100?{at:+at}:{}),rest:words.slice(m[0].length)};
  }
  const i=/^i (open|start|launch|close|quit|exit) (?:the |my )?(.+)$/.exec(words),parts=(i?i[2]:words.replace(/^(?:the|my) /,'')).split(' ');
  for(let n=Math.min(4,parts.length);n>0;n--){
    const name=parts.slice(0,n).join(' ').replace(/,$/,''),after=parts.slice(n).join(' '),app=known(name);if(!app)continue;
    if(i)return {on:/^(?:close|quit|exit)$/.test(i[1])?'app-close':'app-open',app:app.label,rest:(/,$/.test(parts[n-1])?', ':' ')+after};
    const m=new RegExp(`^(?:(${OPENED})|${CLOSED})(?=$|,| )`).exec(after);
    if(m)return {on:m[1]?'app-open':'app-close',app:app.label,rest:after.slice(m[0].length)};
  }
  return null;
}
const COMMANDS=[
  [/^(?:(?:show|list|read|tell) (?:me )?(?:all )?(?:my|the|your) rules|what (?:are my rules|rules (?:do i have|have i (?:made|set)|are (?:on|active|there)))|(?:do i have any|which) rules(?: do i have)?|my rules)$/,()=>({op:'list'})],
  [/^(?:delete|remove|stop|cancel|forget|turn off) (?:all (?:of )?(?:my |the )?rules|every rule|my rules)$/,()=>({op:'remove',which:'all'})],
  [/^(?:delete|remove|stop|cancel|forget|turn off) (?:the |my )?(?:(?:last|latest|newest) rule|rule)$|^(?:delete|remove|stop|cancel|forget|turn off) that rule$/,()=>({op:'remove',which:'last'})],
  [/^(?:stop|quit|don't|do not) (open|lock|mut|paus|turn|play|start|show)(?:p?ing|e)? (.{2,40}?) (?:every|each) .{3,40}$/,m=>({op:'remove',which:m[2]})],
  [/^(?:delete|remove|stop|cancel|forget|turn off) (?:the )?rule (?:number )?(\d{1,2}|one|two|three|four|five)$/,m=>({op:'remove',which:{one:1,two:2,three:3,four:4,five:5}[m[1]]||+m[1]})],
  [/^(?:delete|remove|stop|cancel|forget|turn off) (?:the|my) (?:rule (?:about|for|with) )?(.{2,40}?)(?: rule)?$/,(m,said)=>/\brule\b/.test(said)?{op:'remove',which:m[1]}:null]
];
// interpret reads one plain request.
function parseRule(text,interpret){
  if(typeof text!=='string'||text.length>200)return null;
  const clean=text.replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim(),plain=clean.toLowerCase().replace(LEAD,'').replace(TAIL,'');let said=plain;
  for(const [re,read] of COMMANDS){const m=re.exec(said),got=m&&read(m,said);if(got)return {type:'help',topic:'rules',...got};}
  // “Keep my PC awake until the download finishes”: done now, put back by a rule that runs once (CAT-A408).
  const until=/^(.{3,80}?),? (?:until|till) (.{4,80})$/.exec(said),when=until&&readCondition(until[2]);
  if(when&&!when.rest.trim()&&!['camera','microphone','start','back'].includes(when.on)){
    const words=plainWords(cased(clean,until[1]));let now=null;try{now=interpret(words);}catch{}
    const back=putBack(now);
    if(back&&(now.control==='keep-awake'||mayRunLater(now)))return {type:'help',topic:'rules',op:'add',now:now.control==='keep-awake'?{...now,minutes:MOST_AWAKE}:now,rule:{on:when.on,...(when.app?{app:when.app}:{}),...(when.at?{at:when.at}:{}),run:back,every:false}};
  }
  // “Lock my PC after ten minutes of inactivity” says the same as “when I’m away for ten minutes”.
  said=said.replace(new RegExp(`\\bafter ${SPAN} (?:of (?:inactivity|idling|no activity|not using it|doing nothing)|idle|without me)$`),(_,span)=>`when i'm away for ${span}`);
  // “Remind me when the battery is low” names no words to say back: it is the same as “tell me when …”.
  const bare=new RegExp(`^remind me (${WHEN} (.{4,190}))$`).exec(said),low=bare&&readCondition(bare[3]);
  if(low&&!low.rest.trim()&&low.on.startsWith('battery'))said='tell me '+bare[1];
  let m=new RegExp(`^(?:always )?${WHEN} (.{4,190})$`).exec(said),lead,cond,act;
  // “Remind me when I open Outlook to email Sam”.
  const late=!m&&new RegExp(`^remind me ${WHEN} (.{4,190})$`).exec(said);
  if(late){cond=readCondition(late[2]);const to=/^\s*,?\s*(?:to|about|that) (.{3,120})$/.exec(cond?.rest||'');return cond&&to?make(late[1],cond,'','',cased(clean,to[1])):null;}
  if(m){lead=m[1];cond=readCondition(m[2]);act=cond?.rest.replace(/^\s*,?\s*(?:then |please |i want you to |you should |you can )*/,'');}
  else{
    // The last "when" splits it: "Remind me to ask when we meet when I open Zoom".
    m=new RegExp(`^(.{3,120}),? ${WHEN} (.{4,120})$`).exec(said);
    if(m){lead=m[2];cond=readCondition(m[3]);act=m[1].replace(/,$/,'');if(cond?.rest.trim())cond=null;}
  }
  if(!cond&&m){
    // Windows shows a site as its browser, so a rule about it would never run. Better to say so than to promise.
    const site=/^i open (?:the |my )?([a-z0-9.]{2,20})\b/.exec(m[2])||/^i open (?:the |my )?([a-z0-9.]{2,20})$/.exec(m[3]||'');let page=null;try{page=site&&interpret('open '+site[1]);}catch{}
    if(page?.type==='website')return {type:'clarify',message:`I can notice apps opening, not websites inside your browser, so I can’t tell when ${site[1].charAt(0).toUpperCase()+site[1].slice(1)} opens. A browser works: “When I open Chrome, …”.`};
  }
  if(!cond||!act)return null;
  const always=/^(?:always )/.test(act)||/^always /.test(said);act=act.replace(/^always /,'');
  if(/^(?:auto(?:matically)?(?: |-))?lock(?: (?:it|up|everything|the screen))?$/.test(act))act='lock my pc';
  let run='',tell='';
  const note=REMIND.exec(act);
  if(TELL.test(act))tell='it';
  else if(note)tell=cased(clean,note[1]);
  else{
    let action=null;try{action=interpret(plainWords(act));}catch{}
    if(!mayRunLater(action)){
      if(!action||['ai','help','clarify','calculation','blocked','cancel','define','briefing','weather','news'].includes(action.type))return null;
      return {type:'clarify',message:`That isn’t something I do on my own, with nobody watching. Say “Tell me when ${spoken(cond)}” and you decide then.`};
    }
    run=plainWords(cased(clean,act));
  }
  // “Tell me when my download finishes” already has its own, better answer: how far it is, and what arrived (CAT-A407).
  if(tell==='it'&&cond.on==='download')return null;
  return make(lead,cond,always,run,tell);
}
function make(lead,{rest,...when},always,run,tell){
  const every=/^(?:whenever|every ?time|each time)$/.test(lead)||always?true:/^(?:as soon as|once|the next time|next time)$/.test(lead)||['timer','download','back'].includes(when.on)?false:['camera','microphone','start'].includes(when.on)||!tell; // A lookout that stops after one app is no lookout.
  return {type:'help',topic:'rules',op:'add',rule:{...when,...(run?{run:run.charAt(0).toUpperCase()+run.slice(1)}:{tell}),every}};
}
// The words as they were said, with their capitals: "Coldplay", not "coldplay".
function cased(original,lower){const at=original.toLowerCase().indexOf(lower);return at<0?lower:original.slice(at,at+lower.length);}
// The condition said back to the person.
function spoken({on,app,at}){
  return {start:'your PC starts',back:'you’re back at this PC',away:`you’ve been away for ${on==='away'?desk.span(at*60000):''}`,desk:`you have worked for ${on==='desk'?desk.span(at*60000):''}`,camera:'an app uses your camera',microphone:'another app uses your microphone','headphones-on':'you connect your headphones','headphones-off':'you disconnect your headphones',timer:'the timer ends',download:'the download finishes',unplug:'you unplug the charger',plug:'you plug in the charger',lock:'you lock this PC',unlock:'you unlock this PC',online:'the internet is back',
    'battery-full':'the battery is full','battery-above':`the battery reaches ${at}%`,'battery-low':`the battery drops to ${at}%`,'app-open':`${app} opens`,'app-close':`${app} closes`}[on];
}
const deed=rule=>rule.run?asPromise(rule.run):rule.tell==='it'?'tell you':`remind you: ${rule.tell}`;
const ruleText=rule=>rule.on==='clock'?everyDay.whenText(rule).replace(/^e/,'E')+': '+deed(rule):`${rule.every?'Every time':'Once, when'} ${spoken(rule)}: ${deed(rule)}`;
function addedMessage(rule,{note=''}={}){return (rule.on==='desk'?desk.addedMessage(rule):rule.every?`Every time ${spoken(rule)}, I’ll ${deed(rule)}. ${rule.on==='away'?'Away means no key and no mouse, unless you’re on a call or watching something full screen. ':''}Say “Stop that rule” to end it.`:`When ${spoken(rule)}, I’ll ${deed(rule)}.`)+(note?' '+note:'');}
// The first sentence says what happened; its own hint about undoing would contradict the promise that follows.
function untilMessage(done,rule){return /PC sleep/.test(rule.run)?`Your PC and screen stay awake. When ${spoken(rule)}, I’ll let them sleep again, or after ${MOST_AWAKE/60} hours at the latest.`:`${String(done).split(/(?<=[.!])\s/)[0]} When ${spoken(rule)}, I’ll ${deed(rule)}.`;}
function listMessage(rules){return rules.length?`${rules.length===1?'You have one rule':`You have ${rules.length} rules`}:\n${rules.map((r,i)=>`${i+1}. ${ruleText(r)}`).join('\n')}\nSay “Delete rule 1” to stop one.`:'You have no rules yet. Try “When I open Spotify, set the volume to 40”.';}
const ONS=new Set(['clock','start','away','back','desk','camera','microphone','headphones-on','headphones-off','timer','download','unplug','plug','lock','unlock','online','battery-full','battery-above','battery-low','app-open','app-close']);
// Saved with the settings, so each rule is checked like anything read from disk.
function cleanRules(value){
  if(!Array.isArray(value))return [];
  return value.filter(r=>r&&typeof r==='object'&&typeof r.id==='string'&&/^[\w-]{1,40}$/.test(r.id)&&ONS.has(r.on)&&typeof r.every==='boolean'
    &&(!r.on.startsWith('app-')||typeof r.app==='string'&&!!known(r.app))&&(!['battery-above','battery-low'].includes(r.on)||Number.isInteger(r.at)&&r.at>=5&&r.at<=100)&&(r.on!=='away'||Number.isInteger(r.at)&&r.at>=1&&r.at<=240)&&(r.on!=='clock'||everyDay.valid(r)&&!!r.run&&r.every)&&(r.on!=='desk'||Number.isInteger(r.at)&&r.at>=desk.LEAST&&r.at<=desk.MOST&&!!r.tell)
    &&(typeof r.run==='string'&&r.run.length>0&&r.run.length<=100)!==(typeof r.tell==='string'&&r.tell.length>0&&r.tell.length<=140))
    .slice(0,MAX_RULES).map(r=>({id:r.id,on:r.on,every:r.every,...(r.app?{app:r.app}:{}),...(r.at?{at:r.at}:{}),...(r.on==='clock'?{days:[...r.days],time:r.time,...(/^\d{4}-\d\d-\d\d$/.test(r.last||'')?{last:r.last}:{})}:{}),...(r.run?{run:r.run}:{tell:r.tell})}));
}
const same=(a,b)=>['on','app','at','run','tell','time','days'].every(k=>String(a[k]??'')===String(b[k]??''));
function pickRules(rules,which){
  if(which==='all')return rules;if(which==='last')return rules.slice(-1);
  if(Number.isInteger(which))return rules[which-1]?[rules[which-1]]:[];
  const words=String(which).toLowerCase();return rules.filter(r=>ruleText(r).toLowerCase().includes(words));
}

// Notices the moment something changes. The first look only learns how things are: an app that is already open has not "opened".
class RuleWatch{
  constructor({now=()=>Date.now()}={}){this.now=now;this.live={};this.ears=null;this.open=new Map();this.battery=new Map();this.online=null;this.power=null;this.waiting=[];}
  // Windows as the helper lists them → rules that apply now.
  apps(rules,windows){
    const names=new Set(windows.map(w=>String(w.app||'').toLowerCase().replace(/\.exe$/,''))),hits=[],seen=new Set();
    for(const rule of rules){
      if(!rule.on.startsWith('app-'))continue;
      const isOpen=processesFor(rule.app).processes.some(p=>names.has(p)),before=this.open.get(rule.app);
      if(before!==undefined&&before!==isOpen&&isOpen===(rule.on==='app-open'))hits.push(rule);
      seen.add(rule.app+(isOpen?'+':'-'));
    }
    this.open=new Map([...seen].map(s=>[s.slice(0,-1),s.endsWith('+')]));
    return hits;
  }
  // {percent, charging, pluggedIn}. A level that hovers does not fire twice: it must move 5% away first.
  level(rules,b){
    const hits=[],keep=new Map();
    if(b&&b.present!==false&&Number.isFinite(b.percent))for(const rule of rules){
      if(!rule.on.startsWith('battery-'))continue;
      const low=rule.on==='battery-low',at=rule.on==='battery-full'?99:rule.at,is=low?b.percent<=at&&!b.charging&&!b.pluggedIn:b.percent>=at,away=low?b.percent>=Math.min(100,at+5)||b.charging||b.pluggedIn:b.percent<=at-5;
      const told=this.battery.get(rule.id);
      // Asked while it is already so: "Tell me when the battery is full" at 100% is answered right away.
      if(is&&told!==true)hits.push(rule);
      keep.set(rule.id,is?true:away?false:told??false);
    }
    this.battery=keep;return hits;
  }
  // names: the apps that have the camera (or the microphone) open now. Each one that is new is said by name.
  uses(rules,on,names){
    const before=this.live[on];this.live[on]=new Set(names);
    const fresh=before?names.filter(n=>!before.has(n)):[];return fresh.length?rules.filter(r=>r.on===on).map(r=>({...r,who:fresh.slice(0,3)})):[];
  }
  headphones(rules,there){const before=this.ears;this.ears=there;return before!==null&&before!==there?rules.filter(r=>r.on===(there?'headphones-on':'headphones-off')):[];}
  connection(rules,online){const back=this.online===false&&online===true;if(typeof online==='boolean')this.online=online;return back?rules.filter(r=>r.on==='online'):[];}
  // Once per absence: coming back starts it again.
  away(rules,idle){
    this.left??=new Set();if(idle<60000)this.left.clear();
    return rules.filter(r=>r.on==='away'&&idle>=r.at*60000&&!this.left.has(r.id)&&this.left.add(r.id));
  }
  // Back at the PC (CAT-A418): the first key or mouse move after five minutes without one, after a lock, or after Talby was off.
  leave(){this.leftAt=true;}
  back(rules,idle){
    if(idle>=BACK_MS)this.leftAt=true;else if(this.leftAt&&idle<30000){this.leftAt=false;return rules.filter(r=>r.on==='back');}
    return [];
  }
  // Windows can report the cable twice for one plug.
  cable(rules,onBattery){const changed=this.power!==null&&this.power!==onBattery;this.power=onBattery;return changed?rules.filter(r=>r.on===(onBattery?'unplug':'plug')):[];}
  queue(rules){const at=this.now();for(const rule of rules)if(!this.waiting.some(w=>w.rule.id===rule.id))this.waiting.push({rule,at});}
  // Runs one at a time, when Talby is free. Too late to matter means not at all.
  next(){const now=this.now();this.waiting=this.waiting.filter(w=>now-w.at<=PENDING_MS);return this.waiting.shift()?.rule||null;}
}
const toldMessage=rule=>rule.on==='desk'?desk.breakMessage(rule):rule.on==='back'&&rule.tell!=='it'?`Welcome back. You wanted a reminder: ${rule.tell}.`:rule.tell==='it'&&rule.who?.length?`${rule.who.join(' and ')} just started using your ${rule.on}. Say “Open ${rule.on} settings” to decide which apps may.`:rule.tell==='it'?spoken(rule).replace(/^./,c=>c.toUpperCase())
  .replace(/ ends$/,' has ended').replace(/ finishes$/,' is finished').replace(/ opens$/,' is open now').replace(/ closes$/,' is closed now').replace(/^(You) (dis)?connect /,'$1 $2connected ').replace(/^You /,'You just ').replace(/ just (un)?plug(?= )/,' just $1plugged').replace(/ just (un)?lock(?= )/,' just $1locked').replace(/ drops to .*/,' is low').replace(/ reaches (\d+%)$/,' is at $1')+'.':'You wanted a reminder: '+rule.tell+'.';
module.exports={parseRule,cleanRules,pickRules,same,ruleText,addedMessage,untilMessage,listMessage,toldMessage,spoken,RuleWatch,MAX_RULES,PENDING_MS};
