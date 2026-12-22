'use strict';
const {rx}=require('./rx.cjs');
// Screen memory: opt-in, on this PC only. While it is on, Talby reads the words in the window you are using
// every minute or so with the OCR built into Windows, keeps only those words (the picture is deleted right
// away), and lets you ask "What was I reading about solar panels?" later. The words live in memory only: they are
// never written to disk or sent anywhere, and they are erased when you turn it off, say "forget the last hour",
// or close Talby. Password managers, banks, private windows, lock screens and idle time are never read, and text
// that looks like a secret is cut out before anything is kept.
const LIMITS=Object.freeze({entries:600,chars:1500,minutes:1440,query:100,retentionMs:24*3600000});
const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[“”"'‘’.,:;!?…()[\]{}<>|*_]+/g,' ').replace(/\s+/g,' ').trim();
const STOP=new Set('a an the of to in on at for and or is was were i my me about with that this it its what did do you saw see read reading looking looked at from by as be been'.split(' '));

// Windows whose words are never read.
const BLOCKED_APPS=/(?:1password|bitwarden|keepass|lastpass|dashlane|nordpass|proton ?pass|enpass|authy|authenticator|credential|windows security|talby)/i;
const BLOCKED_TITLES=/(?:password|passcode|passphrase|incognito|inprivate|private (?:browsing|window)|\bbank|credit card|card number|paypal|wallet|seed phrase|recovery key|two.factor|2fa|one.time|\botp\b|sign.?in|log.?in|\bvpn\b|\btoken\b|\bsecret|medical|health record|tax return|\bssn\b)/i;
function blocked(window){
  const app=String(window?.app||''),title=String(window?.title||'');
  // Talby's own window is never read, but a page or document that only mentions Talby is ordinary text.
  return BLOCKED_APPS.test(app)||/^\s*talby\s*$/i.test(title)||BLOCKED_APPS.test(title.replace(/talby/gi,''))||BLOCKED_TITLES.test(title);
}

// Cuts out lines that mention secrets and long digit runs (cards, accounts), and single odd "words" that look like keys.
function redact(text){
  const kept=[];
  for(const line of String(text||'').split(/\r?\n/)){
    if(/pass(?:word|code|phrase)|secret|api[ _-]?key|private key|seed phrase|recovery (?:key|code)|\bcvv\b|\bpin\b|bearer\s|token/i.test(line))continue;
    let l=line.replace(/\b(?:\d[ -]?){12,19}\b/g,' ').replace(/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){3,7}\b/g,' ');
    l=l.split(/\s+/).filter(w=>!(w.length>=20&&/[A-Za-z]/.test(w)&&/\d/.test(w))).join(' ').trim();
    if(l)kept.push(l);
  }
  return kept.join('\n').slice(0,LIMITS.chars);
}
const words=text=>new Set(fold(text).split(' ').filter(w=>w.length>2&&!STOP.has(w)));
function similarity(a,b){if(!a.size||!b.size)return 0;let n=0;for(const w of a)if(b.has(w))n++;return n/(a.size+b.size-n);}

class ScreenMemory{
  constructor({now=()=>Date.now()}={}){this.now=now;this.on=false;this.entries=[];this.skipped=0;this.since=null;}
  start(){if(this.on)return false;this.on=true;this.entries=[];this.skipped=0;this.since=this.now();return true;}
  stop(){const was=this.on,count=this.entries.length;this.on=false;this.entries=[];this.skipped=0;this.since=null;return was?count:-1;}
  // Keeps the words of one window. Returns 'kept', 'same' (nothing new), 'blocked' or 'empty'.
  add({app,title,text,at}){
    if(!this.on)return 'off';
    if(blocked({app,title})){this.skipped++;return 'blocked';}
    const clean=redact(text);if(clean.replace(/\s/g,'').length<12)return 'empty';
    const w=words(clean),last=this.entries.find(e=>e.app===app&&e.title===title);
    if(last&&similarity(w,last.words)>0.85){last.at=at??this.now();return 'same';}
    this.entries.unshift({app:String(app||'').slice(0,60),title:String(title||'').slice(0,120),text:clean,words:w,at:at??this.now(),first:at??this.now()});
    this.prune();return 'kept';
  }
  prune(){const cutoff=this.now()-LIMITS.retentionMs;this.entries=this.entries.filter(e=>e.at>=cutoff).slice(0,LIMITS.entries);}
  // Words of the query must appear in the same capture; the more of them, the higher it ranks; newest first on ties.
  find(query,{limit=5}={}){
    const q=[...words(query)];if(!q.length)return [];
    const need=q.length<=2?q.length:Math.ceil(q.length*0.6);
    return this.entries.map(e=>({e,hits:q.filter(w=>e.words.has(w)||[...e.words].some(x=>x.startsWith(w)&&w.length>=4)).length}))
      .filter(x=>x.hits>=need).sort((a,b)=>b.hits-a.hits||b.e.at-a.e.at).slice(0,limit).map(x=>({app:x.e.app,title:x.e.title,at:x.e.at,snippet:snippet(x.e.text,q)}));
  }
  // Where the time went: minutes per app (and the main windows in it), from how long each window stayed in front.
  recap(){
    const apps=new Map();
    for(const e of this.entries){const mins=Math.max(1,Math.round(((e.at-(e.first??e.at))+60000)/60000)),a=apps.get(e.app||'An app')||{app:e.app||'An app',mins:0,titles:new Map()};a.mins+=mins;if(e.title)a.titles.set(e.title,(a.titles.get(e.title)||0)+mins);apps.set(a.app,a);}
    return [...apps.values()].sort((x,y)=>y.mins-x.mins).slice(0,6).map(a=>({app:a.app,mins:a.mins,top:[...a.titles.entries()].sort((x,y)=>y[1]-x[1]).slice(0,2).map(([t])=>t.slice(0,50))}));
  }
  forget(minutes){
    const before=this.entries.length;
    if(!minutes)this.entries=[];else{const cutoff=this.now()-minutes*60000;this.entries=this.entries.filter(e=>e.at<cutoff);}
    return before-this.entries.length;
  }
  view(){return {on:this.on,count:this.entries.length,skipped:this.skipped,since:this.since};}
}
function snippet(text,q){
  const flat=text.replace(/\s+/g,' '),low=fold(flat);let at=-1;
  for(const w of q){const i=low.indexOf(w);if(i>=0){at=i;break;}}
  if(at<0)return flat.slice(0,110);
  const from=Math.max(0,at-40);return (from>0?'…':'')+flat.slice(from,from+120).trim()+(flat.length>from+120?'…':'');
}

const NUM={a:1,an:1,one:1,two:2,three:3,five:5,ten:10,fifteen:15,twenty:20,thirty:30,sixty:60};
const SM='(?:my |the )?screen memory';
function parseScreenMemory(text){
  const s=fold(text).replace(/^hey talby /,'').replace(/ please$/,'');
  if(rx(`^(?:turn on|start|enable|switch on) ${SM}$|^(?:ενεργοποιησε|ανοιξε|ξεκινα) (?:τη )?μνημη οθονης$`).test(s))return {type:'screen-memory',op:'on'};
  if(rx(`^(?:turn off|stop|disable|switch off) ${SM}$|^(?:απενεργοποιησε|κλεισε|σταματα) (?:τη )?μνημη οθονης$`).test(s))return {type:'screen-memory',op:'off'};
  if(rx(`^(?:is ${SM} on|${SM} status|what (?:do you|does talby) remember (?:about )?(?:my )?screen)$`).test(s))return {type:'screen-memory',op:'status'};
  let m=rx(`^(?:forget|clear|erase|delete) (?:${SM}|everything (?:in|on|from) ${SM}|everything you (?:saw|remember)(?: on my screen)?|what you (?:saw|remember)(?: on my screen)?|my screen)$`).exec(s);
  if(m)return {type:'screen-memory',op:'forget',all:true};
  m=/^(?:forget|clear|erase|delete) (?:what you saw (?:in )?|everything (?:from )?|(?:my )?screen memory (?:from )?)?(?:the )?last (an?|one|two|three|five|ten|fifteen|twenty|thirty|sixty|\d{1,3}) (minutes?|hours?|hour)(?: of (?:my )?screen(?: memory)?)?$/.exec(s);
  if(m){const n=NUM[m[1]]||Number(m[1]),minutes=/hour/.test(m[2])?n*60:n;if(minutes>=1&&minutes<=LIMITS.minutes)return {type:'screen-memory',op:'forget',minutes};}
  if(/^(?:recap my (?:day|screen)|(?:what|which apps?) did i (?:work on|use|spend (?:my )?time (?:on|in)) (?:today|so far|this (?:morning|afternoon))|where did my time go(?: today)?|how did i spend my (?:time|day)(?: today)?)$/.test(s))return {type:'screen-memory',op:'recap'};
  if(/^forget the last hour$/.test(s))return {type:'screen-memory',op:'forget',minutes:60};
  m=/^(?:what was i (?:reading|looking at|working on|doing|watching)|what did i (?:see|read|look at|watch)|where did i (?:see|read|find)|find (?:what|the thing|that thing|the page|that page) (?:i (?:saw|read|was reading|was looking at)|about)|search (?:my )?screen memory for|do you remember (?:seeing|reading)|remember (?:seeing|reading)) (?:about |on |with |for |the |a |an )*(.{2,100}?)(?: (?:earlier|before|today|(?:an|a|\d+|two|three) hours? ago|(?:\d+|ten|fifteen|twenty|thirty) minutes ago|on my screen))*$/.exec(s);
  if(m&&m[1]&&/[a-z0-9]{3}/.test(m[1]))return {type:'screen-memory',op:'find',query:m[1].trim()};
  return null;
}
function validateScreenMemoryStep(step){
  if(!step||step.type!=='screen-memory')return null;
  const only=(...keys)=>{if(Object.keys(step).some(k=>k!=='type'&&!keys.includes(k)))throw new Error('Screen memory does not take that option.');};
  if(['on','off','status','recap'].includes(step.op)){only('op');return {type:'screen-memory',op:step.op};}
  if(step.op==='forget'){only('op','minutes','all');
    if(step.all===true&&step.minutes===undefined)return {type:'screen-memory',op:'forget',all:true};
    if(Number.isInteger(step.minutes)&&step.minutes>=1&&step.minutes<=LIMITS.minutes&&step.all===undefined)return {type:'screen-memory',op:'forget',minutes:step.minutes};
    throw new Error('Say how much to forget: “Forget the last 10 minutes” or “Forget everything you saw”.');}
  if(step.op==='find'){only('op','query');if(typeof step.query!=='string'||!step.query.trim()||step.query.length>LIMITS.query||/[\x00-\x1f]/.test(step.query))throw new Error('Say what to look for, up to 100 characters.');return {type:'screen-memory',op:'find',query:step.query.trim()};}
  throw new Error('Choose what to do with screen memory.');
}
const clock=at=>new Date(at).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
const ago=(ms)=>{const m=Math.round(ms/60000);return m<1?'just now':m<60?`${m} min ago`:`${Math.round(m/60)} h ago`;};
function runScreenMemory(step,{memory,now=Date.now}){
  const a=validateScreenMemoryStep(step),ev=(state)=>({state,method:'local-state'});
  if(a.op==='on'){
    const started=memory.start();
    return {message:started?'Screen memory is on. About once a minute, while you are using your PC, Talby reads the words in the window in front of you and keeps only those words in memory on this PC. The picture is deleted right away. Nothing is saved to disk or sent anywhere, and everything is erased when you turn it off or close Talby. Password managers, banks, private windows and secrets are skipped. Ask “What was I reading about …?” any time, or say “Forget the last hour”.':'Screen memory is already on.',kind:'screen-memory',evidence:ev(started?'verified':'unchanged')};
  }
  if(a.op==='off'){const n=memory.stop();return {message:n<0?'Screen memory was already off.':`Screen memory is off and everything it kept (${n} ${n===1?'moment':'moments'}) has been erased.`,kind:'screen-memory',evidence:ev(n<0?'unchanged':'verified')};}
  if(a.op==='status'){const v=memory.view();return {message:v.on?`Screen memory is on. It holds ${v.count} ${v.count===1?'moment':'moments'} from the last ${Math.max(1,Math.round((now()-v.since)/60000))} minutes, only in memory.${v.skipped?` ${v.skipped} private ${v.skipped===1?'window was':'windows were'} skipped.`:''}`:'Screen memory is off. Say “Turn on screen memory” to try it. It keeps only words, only in memory, and only while you ask.',kind:'screen-memory',evidence:ev('unchanged')};}
  if(a.op==='forget'){
    const n=memory.forget(a.all?0:a.minutes);
    return {message:n?`Forgotten: ${n} ${n===1?'moment':'moments'}${a.all?'':` from the last ${a.minutes>=60&&a.minutes%60===0?a.minutes/60+(a.minutes===60?' hour':' hours'):a.minutes+' minutes'}`}.`:'There was nothing to forget.',kind:'screen-memory',evidence:ev(n?'verified':'unchanged')};
  }
  if(a.op==='recap'){
    if(!memory.on)return {message:'Screen memory is off, so I can’t recap your time. Say “Turn on screen memory” and ask again later: it keeps only words, only in memory.',kind:'screen-memory',evidence:ev('unchanged')};
    const rows=memory.recap();if(!rows.length)return {message:'Screen memory hasn’t seen enough yet to recap. Give it a few minutes.',kind:'screen-memory',evidence:ev('unchanged')};
    const span=Math.max(1,Math.round((now()-memory.since)/60000));
    return {message:`Since screen memory started (${span<60?span+' minutes':Math.round(span/60*10)/10+' hours'} ago), roughly:\n${rows.map(r=>`• ${r.app}: about ${r.mins} min${r.top.length?` — ${r.top.join('; ')}`:''}`).join('\n')}\nThese are estimates from what was in front of you, kept only in memory.`,kind:'screen-memory',evidence:ev('verified')};
  }
  if(!memory.on)return {message:'Screen memory is off, so there is nothing to search. Say “Turn on screen memory”: it keeps only words, only in memory, and you can erase it any time.',kind:'screen-memory',evidence:ev('unchanged')};
  const hits=memory.find(a.query);
  if(!hits.length)return {message:`I don’t remember seeing “${a.query}” in the last ${Math.max(1,Math.round((now()-memory.since)/60000))} minutes of screen memory.`,kind:'screen-memory',evidence:ev('unchanged')};
  const lines=hits.map((h,i)=>`${i+1}. ${h.app||'An app'}${h.title?` · ${h.title.slice(0,60)}`:''} · ${clock(h.at)} (${ago(now()-h.at)})\n   “${h.snippet}”`);
  return {message:`Found ${hits.length===5?'the latest 5 moments':hits.length===1?'one moment':hits.length+' moments'} about “${a.query}”:\n${lines.join('\n')}`,kind:'screen-memory',evidence:ev('verified')};
}
module.exports={ScreenMemory,LIMITS,blocked,redact,parseScreenMemory,validateScreenMemoryStep,runScreenMemory,fold};
