'use strict';
// People say the same request in many ways, and a recogniser writes down what it thinks it heard: "mister Beast",
// "thirty per cent", "open no pad", "that a timer for ten minutes". This reads the words for what they sound like.
// Three steps, from always safe to careful:
//   1. one spelling for things written several ways (never changes the meaning);
//   2. an app or site named after "open", "close" and the like, matched by sound to a name Talby knows;
//   3. a first word that came out wrong, only when the rest of the sentence already says what was meant.
// Steps 2 and 3 run only when the request makes no sense as it stands, and only towards something harmless.
// Dictation and meetings never come here: those keep the words exactly as heard.
const {alike,closest,startsAlike}=require('./sounds-like.cjs'),{famousName}=require('./famous-names.cjs'),{placeName}=require('./places.cjs');

const FORMS=[
  [/\bper cent\b/gi,'percent'],[/\bto[ -]morrow\b/gi,'tomorrow'],[/\bto[ -]night\b/gi,'tonight'],
  [/\b(?:u[ -]?tube|yoo ?tube|you[ -]tube|ut?ube)\b/gi,'YouTube'],
  [/^such ?y ?tube\b/i,'Search YouTube'],[/^(search(?: ?y| you)? ?(?:tube|youtube)),? an open /i,'Search YouTube and open '],[/^search ?y ?(?:tooth|tube|toot)\b/i,'Search YouTube'],[/^(search )(?:you to+|you tooth|your tube|chew ?too?[bt]?e?) then(?= (?:open|play|find|show)\b)/i,'$1YouTube and'],
  [/\b(?:you to+|you tooth|chew toot|your tube|tube)(?= and (?:open|play|find|show|search)\b)/gi,'YouTube'],
  [/\b(?:mister|mistah|mistar)\.? (?=[a-z])/gi,'Mr. '],[/\bm\.? ?r\.? (?=[a-z]{2})/gi,'Mr. '],[/\b(?:missus|missis)\.? (?=[a-z])/gi,'Mrs. '],
  // The best known channel of all is written as one word.
  [/\bmr\.? ?beast(?=['’]?s?\b)/gi,'MrBeast'],
  // "MrBeast's show" run together: "MrBeastsChe", "MrBeastshow", "MrBeasts cho". No real word starts with this name.
  [/\bmr\.? ?beast['’]?s? ?(?:s?che|s?cho|shou?|shows?|shaw|shoe|chow|sha|shol?e?|jo|joe)\b/gi,"MrBeast's show"],
  [/\bopen(?=mr\.? ?beast)/gi,'open '],[/\b(mrbeast(?:['’]?s)?)(?=(?:show|channel|video)s?\b)/gi,'$1 '],
  // A pause for breath after the first word: "Open, Spotify, and play Coldplay".
  [/^(open|close|play|launch|start|search|mute|pause|take|set), (?=\S)/i,'$1 '],[/^(open [\w .]{2,24}), (and play\b)/i,'$1 $2'],
  // The day in a reminder: "call the dentist immoral at nine".
  [/^(remind me .+ )(?:immoral|tomato|to moral|two moro|tomorow)(?= at \d)/i,'$1tomorrow'],
  // Notepad comes back in pieces: "Open Note, but...", "up a notepad", "or the notepad".
  [/^(open|close|maximi[sz]e|minimi[sz]e) ?(?:note?,? (?:but|bad|bat|pat|card|path|pack|pet)|no(?:pe|te)? add|nupel|snow ?pad|out add?|node[- ]add|no pride)[.… ]*$/i,'$1 Notepad'],
  [/^(?:up|op|hope|or|oh)(?: ?(?:a|an|the|in|on))? (?=(?:notepad|calculator|spotify|chrome|youtube|excel|word|powerpoint|paint)[.!]?$)/i,'Open '],
  [/^(?:is that|let it|let a|said a|sit a|let's? (?:a|it)) (?:a )?timer (?=for \d)/i,'Set a timer '],[/^(?:mining|binding|mind in|remained|rewind|reminding) me to\b/i,'Remind me to'],
  [/^(?:you['’]?(?:ve)?|upe|ute|yoot|uke|youth|heat|new)[ -]?(?:a|the|of the)[ -]sound(?:[.!]? (?:yoot|mute|you) the sound)?(?=[.!]?$)/i,'Mute the sound'],[/\bYouTube and (?:helping|hoping|opened|opening|happen) /gi,'YouTube and open '],
  [/^(?:flows?|those|lows?|close) ?s?chrom(?:e|ed|an|a)?(?: and| an)? open(?:ed)? /i,'Close Chrome and open '],[/^(?:flows?|those|lows?) ?scrome\b/i,'Close Chrome'],
  [/^(?:we'll|well) then (?=spotify\b)/i,'Open '],
  [/\b((?:seconds?|minutes?|hours?)),? no,? (?:make at|may get|make get|maker|may cut) (?=\d)/gi,'$1, no, make it '],
  [/^cost (?=(?:the |this )?(?:music|song|video)[.!]?$)/i,'pause '],[/^((?:close|open|quit) )(?:crawl|krull?|crome|crone|chrom|kroll|groan|crown)(?=[.!]?$| and\b)/i,'$1Chrome'],
  [/^take (?:the|this|my) screenshot(?=[.!]?$)/i,'take a screenshot'],
  [/\b(?:wi|why|wee|whi) ?(?:fi|fy|phi|fee)\b/gi,'Wi-Fi'],[/\bblue tooth\b/gi,'Bluetooth'],
  [/\bscreen (?:shot|shut|short|shoot)\b/gi,'screenshot'],[/\bnote pad\b/gi,'Notepad'],
  // "… for ten minutes, now make it fifteen": said as a correction, heard as "now".
  [/\b((?:seconds?|minutes?|hours?|percent|am|pm)|\d+%)[,.?!]? (?:no|now|know)[,.]? (?:make it|make a|mega|maker) (?=\d|[a-z]+teen\b|(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|sixty)\b)/gi,'$1, no, make it ']
];
// "for seven thirty" comes back as "for 730", "7.30" or "7-30". Only next to a word about time.
const CLOCK=/\b(at|for|by|until|till) (\d{1,2})[-. ]?([0-5]\d)(?!\d|[.:-]\d|%| ?(?:seconds?|minutes?|mins?|hours?|days?|percent|euros?|dollars?|pounds?|people|items?|km|miles?|words?|pages?)\b)/gi;
const spell=text=>{
  const words=placeName(famousName(FORMS.reduce((w,[from,to])=>w.replace(from,to),text)));
  return /\b(?:alarm|remind|reminder|wake|meeting|appointment|calendar)\b/i.test(words)?words.replace(CLOCK,(all,at,h,m)=>Number(h)<24&&Number(h)>0?`${at} ${h}:${m}`:all):words;
};

const THING='(?:the |this |my )?(?:music|song|track|video|playback)';
const SOUND='(?:the )?(?:sound|volume|computer|audio)';
const COUNT='(?:\\d+|an?|half|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|forty-five|fifty|sixty|ninety)';
// [the rest of the sentence, the first word it needs, how alike the heard word must be (0: any stray word will do)]
const FRAMES=[
  [new RegExp(`^(?:a |the |an )?(?:timer?|time of|time for|dimer|tamer)(?: (?:for|of|to))? (${COUNT}[ -].*(?:seconds?|minutes?|hours?).*)$`,'i'),m=>'Set a timer for '+m[1],'set',0],
  [/^(?:an? |the )?(alarm (?:for|at) .+)$/i,m=>'Set an '+m[1],'set',0],
  [/^(the (?:volume|brightness) (?:up|down)(?: (?:to|by) .+)?)$/i,m=>'Turn '+m[1],'turn',m=>/ (?:to|by) /.test(m[1])?0:0.6],
  [/^(?:a |the )?(screenshots?)$/i,()=>'Take a screenshot','take',0],
  [/^(time is it(?: now)?)$/i,m=>'What '+m[1],'what',0],
  [/^me (to|about|that) (.+)$/i,m=>'Remind me '+m[1]+' '+m[2],'remind',0.5],
  [/^(YouTube (?:and|for) .+)$/i,m=>'Search '+m[1],'search',0],
  [/^(for .+)$/i,m=>'Search '+m[1],'search',0.36],
  [new RegExp(`^(${THING})$`,'i'),m=>'Pause '+m[1],'pause',0.62],
  [new RegExp(`^(${SOUND})$`,'i'),m=>'Mute '+m[1],'mute',0.38]
];
// Real words that also stand in front of these endings. They mean what they say.
const MEANT=new Set(('a an the is are was were do does did dont never not no and or but if when why how hows who whos where wheres what whats which play stop start cancel delete remove '+
  'pause resume unpause mute unmute raise lower increase decrease keep leave hear love like hate check test change fix show tell explain describe find give record download buy make share need want '+
  'open close quit launch turn set take search look remind call send email write read say type copy paste add put move lock minimize maximize restore switch help skip next previous louder quieter it this that').split(' '));
// Heard this often for a short command although it is a word of its own, and harmless to follow.
const SAID=[
  [/^(?:pass|cause|paws|pours|pose|pulse|oz|poors|pores|was|twas|post|host|ask|as|has|ours|buzz|force)$/i,'pause'],
  [/^(?:newt|nude|moot|mewt|meet|you|ute|hugh|yeet|knew|new|neat|need|eat|meat|mud|beat|use|u|you to|new to|you do|it'?ll|upe|youth|yuta)$/i,'mute'],
  [/^(?:flow|flows|blow|blows|low|lows|glow|clothes|cloth|floa|lose|loss|plus|chloe|clothe|those)$/i,'close'],
  [/^(?:burn|turned|burned|dunned|run|drawn|done|down|pin|torn|term|ten|tone|and)$/i,'turn']
];
const VERBS={open:'Open',close:'Close',maximize:'Maximize',minimize:'Minimize'};
let vocabulary=null;
// Every app and site name Talby already knows, in Latin letters. Short names are left out: too much sounds like "word".
function known(){
  if(vocabulary)return vocabulary;
  const {apps}=require('./app-catalog.cjs'),{KNOWN}=require('./window-control.cjs'),{ALIASES}=require('./open-anything.cjs'),{WEBSITES}=require('./intent.cjs');
  const names=new Set([...Object.values(apps).flatMap(a=>a.aliases),...Object.keys(KNOWN||{}),...Object.keys(ALIASES||{}),...Object.keys(WEBSITES||{})]);
  return vocabulary=[...names].filter(n=>/^[a-z][a-z0-9 .+-]*$/.test(n)&&n.replace(/[^a-z]/g,'').length>=5&&!/\.[a-z]{2,3}$/.test(n));
}
// Nobody says a Start menu name in full: "Adobe Premiere Pro 2025" is "Premiere Pro", "Ableton Live 12 Suite" is "Ableton".
const MAKER=/^(?:adobe|microsoft|mozilla|google|jetbrains|autodesk) (?=\S)/i;
const TRAILER=/ (?:\(.*\)|v?\d[\d.]*|x64|x86|64-bit|32-bit|community|professional|enterprise|edition|desktop|suite|studio|launcher|player|workplace|media player|live)$/i;
function spokenNames(installed){
  const out=new Set();
  for(const name of installed){let short=name.replace(MAKER,'');out.add(name);out.add(short);
    while(TRAILER.test(short)){short=short.replace(TRAILER,'');out.add(short);}}
  return [...out].filter(n=>n.length>=4);
}
const title=s=>s.replace(/(^| )[a-z]/g,c=>c.toUpperCase());
// The app a few heard words stand for, or null when they should be left alone.
function appNamed(words,article,installed){
  const heard=words.replace(/ (?:app|application|program|window|browser)$/i,'').toLowerCase(),names=known();
  if(heard.length<3||heard.split(' ').length>4||names.includes(heard)||/\.\w{2,}$|\d/.test(heard))return null;
  // Something of this name is on the PC: then that is what was meant, however odd it looks.
  if(installed.some(n=>n.toLowerCase().includes(heard)))return null;
  // One entry per name: an app Talby knows and the PC has must not compete with itself.
  const choices=new Map();for(const name of [...spokenNames(installed),...names])if(!choices.has(name.toLowerCase()))choices.set(name.toLowerCase(),name);
  const found=closest(heard,[...choices.values()],{least:0.7,lead:0.04});
  // "Blender" is one sound away from "calendar": a name that starts differently has to match almost exactly.
  if(!found||found.score<0.88&&!startsAlike(heard,found.name))return null;
  // "the blinds" is a thing in the room, not Blender; and a four letter name is too close to too many words.
  if(!names.includes(found.name.toLowerCase())&&(article&&found.score<0.88||found.name.length<=4&&found.score<0.895))return null;
  return title(found.name);
}
// Where an app's name sits in a request: before it, the name, after it.
const SLOTS=[
  /^((?:open(?: up)?|launch|start|close|quit|exit|maximi[sz]e|minimi[sz]e|restore|switch to|go to)( (?:the|my))? )(.+?)()$/i,
  /^(turn (?:up |down )?( ?(?:the|my) )?)(.+?)((?: volume)? (?:up|down)| volume)$/i,
  /^(turn (?:up|down)( (?:the|my))? )(.+?)()$/i,
  /^(is( (?:the|my))? )(.+?)( (?:open|running))$/i];
const BEFORE=/^(?:(?:u+m+|u+h+|erm|okay|ok)[,.…]* )?(?:(?:can|could|would|will) you (?:please )?|please )?/i;
const AFTER=/(?:,? (?:for me|please|thanks|thank you|now))*$/i;
function oneRequest(text,installed){
  for(const slot of SLOTS){
    const m=slot.exec(text);if(!m)continue;
    const name=appNamed(m[3],m[2],installed);
    if(name)return m[1]+name+m[4];
    if(slot!==SLOTS[0])continue;
    return null;
  }
  return null;
}
function nameByEar(text,installed){
  const before=BEFORE.exec(text)[0],after=AFTER.exec(text.slice(before.length))[0];
  // "Open disgord and obsidion": each half is read on its own, a bare second name too.
  const parts=text.slice(before.length,text.length-after.length).split(/( and then | and | then |, )/i);
  let changed=false,opening=false;
  for(let i=0;i<parts.length;i+=2){
    let fixed=oneRequest(parts[i],installed);
    if(!fixed&&i&&opening&&!SLOTS.some(slot=>slot.test(parts[i])))fixed=appNamed(parts[i],null,installed);
    if(fixed){parts[i]=fixed;changed=true;}
    opening=opening||SLOTS[0].test(parts[i]);
  }
  return changed?before+parts.join('')+after:null;
}
const clean=text=>text.trim().replace(/[.!?]+$/,'').replace(/\s+/g,' ');
function firstWord(text,asked){
  if(/^(?:on|an|and) ?mute$/i.test(text))return 'Unmute';
  {const m=/^(?:on|an|and|im|in|i'm|one) ?(?:mute|nuke|knew|newt) (the (?:sound|volume|computer|audio))$/i.exec(text);if(m)return 'Unmute '+m[1];}
  if(/^(?:e?x|ext|necks?|next)[ -]?(?:t[ -]?)?(?:songs?|som|sum|salm|psalm|sung)$/i.test(text))return 'Next song';
  {const m=/^(?:(?:the|it|of|a|i) )?(?:re)?(?:mind|mine|mined) (?:me|we|need|knee|be) to (.+)$/i.exec(text);if(m)return 'Remind me to '+m[1];}
  if(SAID[1][0].test(text)&&/^(?:newt|nude|moot|mewt|new to|meet)$/i.test(text))return 'Mute';
  const words=text.split(' ');
  // The first word may be missing, one word, or two that were one ("of mind me to").
  for(const [skip,first] of [[0,''],[1,words[0]],[2,words.slice(0,2).join(' ')]]){
    const rest=words.slice(skip).join(' ');if(!rest)break;
    const bare=first.toLowerCase().replace(/[^a-z ]/g,'');
    for(const [shape,fix,verb,least] of FRAMES){
      const m=shape.exec(rest);if(!m)continue;
      const need=typeof least==='function'?least(m):least,said=SAID.find(s=>s[1]===verb)?.[0].test(first);
      if(!skip){if(need===0&&verb!=='search'&&verb!=='turn'&&!/^the /i.test(text))return fix(m);continue;}
      // "Was the music …?" is a question; so is anything that starts with a word that means something here.
      if(asked&&verb!=='what'&&verb!=='remind'&&/^(?:pause|mute)$/.test(verb))continue;
      if(!said&&need===0){if(skip===1&&!MEANT.has(bare)||/^(?:that|need|there|theres|thats|take|it|at)(?: (?:s|is|the))?$/.test(bare)&&verb==='set'||skip===2&&/^(?:that|there|their|theyre|at)\b/.test(bare)&&verb!=='what')return fix(m);continue;}
      if(!said&&MEANT.has(bare))continue;
      if(said||alike(first,verb)>=need)return fix(m);
    }
  }
  // "In a mice Chrome", "flow Spotify": an app Talby knows, after something that sounds like open, close, maximize or minimize.
  for(let skip=1;skip<=3&&skip<words.length;skip++){
    const first=words.slice(0,skip).join(' '),app=/^(.+?)((?: and .+)?)$/i.exec(words.slice(skip).join(' ')),bare=first.toLowerCase().replace(/[^a-z ]/g,'');
    if(!app||MEANT.has(bare)||app[1].split(' ').length>3)continue;
    const heard=app[1].toLowerCase(),names=known(),target=names.includes(heard)?app[1]:skip>1&&closest(heard,names,{least:0.85,lead:0.05})?.name;if(!target)continue;
    const verb=SAID.find(s=>s[1]==='close')[0].test(first)?'close':closest(first,Object.keys(VERBS),{least:skip>1?0.68:0.55,lead:0.06})?.name;
    if(verb)return VERBS[verb]+' '+title(target)+app[2];
  }
  return null;
}
// Words that sound the same as the one meant ("whether", "turn of", "scroll done"). Read this way only when the
// request makes no sense as it stands, and only inside the phrase that makes the other word certain.
const HOMOPHONES=[
  [/^turn of (?=(?:the )?(?:volume|sound|music|bluetooth|wi-?fi|wife eye|dark mode)$)/i,'turn off '],[/\bwife eye\b/i,'Wi-Fi'],[/\bdork mode$/i,'dark mode'],
  [/^(what(?:'s| is) the )whether\b/i,'$1weather'],[/^lock the pea (?:sea|see)$/i,'lock the PC'],
  [/^(?:claws|clothes|cloths) (?=(?:the|this) (?:window|tab|app)$)/i,'close '],[/\b(?:the )?death stop$/i,'the desktop'],
  [/^place (?=the (?:music|song|video)$)/i,'resume '],[/^mute the sounds$/i,'mute the sound'],[/^(previous|next|last) sung$/i,'$1 song'],
  [/^volume (?:op|app)$/i,'volume up'],[/^volume dawn$/i,'volume down'],[/\b(volume|brightness) too (?=\d|[a-z]+ty\b|ten\b)/i,'$1 to '],
  [/^search the web four\b/i,'search the web for'],[/\bremind me too\b/i,'remind me to'],[/\bwake me (?:up )?at ate$/i,'wake me at 8'],
  [/\brecycle been$/i,'recycle bin'],[/\bdown loads$/i,'downloads'],[/\bdisc space$/i,'disk space'],[/\bbattery (?:leave all|levels?)$/i,'battery'],
  [/\bstop watch$/i,'stopwatch'],[/^flip a (?:coyne|koin)$/i,'flip a coin'],[/^what time is eat$/i,'what time is it'],
  [/^(read|check|show) my male$/i,'$1 my mail'],[/\b(?:callender|calender|colander)\b/i,'calendar'],[/^rite (?=an? )/i,'write '],
  [/^scroll (?:done|dawn)$/i,'scroll down'],[/^go (?:bag|beck)$/i,'go back'],[/^(refresh|reload) the paige$/i,'$1 the page'],
  [/^(open a |a )knew tab$/i,'$1new tab'],[/^zoom inn$/i,'zoom in'],[/^paced? it$/i,'paste it'],[/^under that$/i,'undo that'],
  [/^safe (?=(?:this|the) (?:file|document|page)$)/i,'save '],[/^print these$/i,'print this'],[/^open up you too$/i,'open YouTube'],
  // Heard from accented voices in the measurement run (CAT-A453).
  [/^(?:10|ten|then|tern|burn|curn|purn|during)[ -]?(on|off|up|down) (?=\S)/i,'turn $1 '],[/^(?:to )?(?:crawl|growl|scrolls|scrawl) (down|up)!?$/i,'scroll $1'],
  [/^it'?s (chrome|spotify|notepad|word|excel|edge|discord|steam|calculator) open$/i,'is $1 open'],[/^(?:give|gip) (?:this|the) song$/i,'skip this song'],
  [/^go my downloads$/i,'show my downloads'],[/^speaks lower$/i,'speak slower']
];
// These only ever read, look or press an everyday key; anything that sends, deletes or buys is never reached this way.
const NEVER=new Set(['ai','blocked','clarify','power','files','file','send','email','clipboard','recycle-bin','type','click']);
const homophones=words=>HOMOPHONES.reduce((w,[from,to])=>w.replace(from,to),words);
// interpret: the request parser. A sentence it already understands is never touched beyond its spelling.
const LOST=new Set(['ai','blocked','clarify']);
const RISKY=new Set(['ai','blocked','clarify','power','files','file','send','email','clipboard','recycle-bin','keys','type','click']);
function fixMisheard(text,{interpret,installed=[]}={}){
  if(typeof text!=='string'||text.length>400)return text;
  const spelled=spell(text),words=clean(spelled);
  if(!words||words.length>160||/[Ͱ-Ͽ]/.test(words))return spelled;
  const read=interpret||(t=>require('./request-routing.cjs').interpretRequest(t,{messages:[]}));
  const type=t=>{try{return read(t);}catch{return {type:'ai'};}};
  const now=type(words),lost=LOST.has(now?.type),guess=now?.type==='start-app'||now?.type==='window'||now?.type==='plan'&&now.steps?.some(s=>['start-app','window'].includes(s.type));
  if(!lost&&!guess){
    // Understood anyway, but written oddly ("Cause the music" already pauses): show the words that were meant.
    const same=SAID.some(([re])=>re.test(words.split(' ')[0]))&&firstWord(words,/\?\s*$/.test(spelled));
    return same&&JSON.stringify(type(same))===JSON.stringify(now)?same+'.':spelled;
  }
  const same=homophones(words);
  if(lost&&same!==words){const got=type(same);if(got&&!NEVER.has(got.type)&&!(got.type==='plan'&&got.steps?.some(x=>NEVER.has(x.type))))return same+'.';}
  for(const better of [nameByEar(words,installed),lost?firstWord(words,/\?\s*$/.test(spelled)):null]){
    if(!better||better.toLowerCase()===words.toLowerCase())continue;
    const next=nameByEar(better,installed)||better,intent=type(next);
    // Before dawn a reminder for "tomorrow" is met with a question about which morning: that is still understood.
    if(intent&&(!RISKY.has(intent.type)||intent.type==='clarify'&&/^Before dawn/.test(intent.message))&&!(intent.type==='plan'&&intent.steps?.some(s=>RISKY.has(s.type))))return next+'.';
  }
  return spelled;
}
module.exports={fixMisheard,spell};
