'use strict';
const {rx}=require('./rx.cjs');
// Opt-in clipboard history. Off unless the person turns it on ("Turn on clipboard history"),
// and only for this session: it is never written to disk, it stops and empties when turned off
// or when Talby closes, and Talby says so when it starts. While it is on Talby checks the
// clipboard text once a second, skipping text that password managers mark as private and text
// that looks like a password. Pinning an item saves it as a snippet, which is kept.
const LIMITS=Object.freeze({items:30,chars:5000,pinName:60});
const PRIVATE_FORMATS=['ExcludeClipboardContentFromMonitorProcessing','CanIncludeInClipboardHistory','Clipboard Viewer Ignore'];
const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[.!?;]+$/,'').replace(/\s+/g,' ').trim();
const URL_RE=/\bhttps?:\/\/[^\s<>"']+/i;
const NUMBER_WORDS={first:1,second:2,third:3,fourth:4,fifth:5,last:1,latest:1,previous:2,πρωτο:1,δευτερο:2,τριτο:3,τελευταιο:1,προηγουμενο:2};

// A single word of 8 to 128 characters mixing letter cases with digits or symbols looks like a password.
function looksSecret(text){
  const t=String(text||'').trim();
  if(!t||/\s/.test(t)||t.length<8||t.length>128||URL_RE.test(t))return false;
  const kinds=[/[a-z]/,/[A-Z]/,/\d/,/[^A-Za-z0-9]/].filter(r=>r.test(t)).length;
  return kinds>=3;
}
class ClipboardHistory{
  constructor({read,formats=()=>[],now=()=>Date.now()}){Object.assign(this,{read,formats,now});this.items=[];this.on=false;this.last=null;this.skipped=0;}
  // read and formats may answer now or with a promise (Electron 44+); both are awaited.
  async start(){if(this.on)return false;this.on=true;this.items=[];this.skipped=0;try{this.last=await this.read();}catch{this.last=null;}return true;}
  stop(){const was=this.on;this.on=false;this.items=[];this.last=null;this.skipped=0;return was;}
  // While Talby itself borrows the clipboard (reading a selection to rewrite), nothing is
  // recorded; on resume the restored clipboard counts as already seen.
  pause(){this.paused=(this.paused||0)+1;}
  async resume(){this.paused=Math.max(0,(this.paused||0)-1);if(!this.paused&&this.on){try{this.last=await this.read();}catch{}}}
  // Called once a second while on. Returns true when a new item was kept.
  async poll(){
    if(!this.on||this.paused||this.polling)return false;
    this.polling=true;try{return await this.check();}finally{this.polling=false;}
  }
  async check(){
    let text;try{text=await this.read();}catch{return false;}
    if(!this.on||this.paused)return false;
    if(typeof text!=='string'||text===this.last)return false;
    this.last=text;
    if(!text.trim())return false;
    let formats=[];try{formats=await this.formats()||[];}catch{}
    if(formats.some(f=>PRIVATE_FORMATS.some(p=>f===p||String(f).includes('format="'+p+'"')))||looksSecret(text)){this.skipped++;return false;}
    const clipped=text.length>LIMITS.chars?text.slice(0,LIMITS.chars):text;
    this.items=[{text:clipped,at:this.now(),truncated:text.length>LIMITS.chars},...this.items.filter(x=>x.text!==clipped)].slice(0,LIMITS.items);
    return true;
  }
  view(){return {on:this.on,count:this.items.length};}
}

// Input: what the person said. Returns a clip-history step, or null.
function parseClipboardHistory(text){
  const s=fold(text);let m;
  const H='(?:clipboard history|copy history|ιστορικο (?:του )?προχειρου)';
  if(rx(`^(?:turn on|start|enable|switch on|keep) (?:the |my |a )?${H}$|^(?:ενεργοποιησε|ανοιξε|ξεκινα) (?:το )?${H}$`).test(s))return {type:'clip-history',op:'on'};
  if(rx(`^(?:turn off|stop|disable|switch off|clear|delete|erase) (?:the |my )?${H}$|^(?:απενεργοποιησε|κλεισε|σταματα|σβησε|καθαρισε) (?:το )?${H}$`).test(s))return {type:'clip-history',op:'off'};
  if(rx(`^(?:show|list|what(?:'s| is) in)(?: me)? (?:the |my )?${H}$|^(?:what (?:have|did) i copy(?: earlier| today| before)?)$|^(?:δειξε|ποιο ειναι) (?:μου )?(?:το )?${H}$`).test(s))return {type:'clip-history',op:'list'};
  if((m=/^(?:find|search for|look for|get|show me)(?: me)? the (link|url|address|email|text|number|phone number)(?: (?:about|with|containing|mentioning|for) (.{2,80}?))? (?:that )?i copied(?: earlier| before| today| yesterday)?(?: (?:about|with|containing) (.{2,80}))?$/.exec(s)))
    return {type:'clip-history',op:'find',kind:{url:'link',address:'link',link:'link',email:'email',number:'number','phone number':'number'}[m[1]]||'text',...((m[2]||m[3])?{query:(m[2]||m[3]).trim()}:{})};
  // "What changed between the two things I copied?" (CAT-A635).
  if(rx(`^(?:compare (?:the |my )?(?:last )?two (?:(?:things|texts|versions|items) (?:that )?i(?: just|'ve)? copied|copies|copied (?:texts|items|versions))|what(?:'s| is| has)? ?(?:changed|different) (?:between|in) (?:the |my )?(?:last )?two (?:(?:things|texts|versions|items) (?:that )?i(?: just|'ve)? copied|copies)|compare what i(?: just|'ve)? copied (?:with|to|against) (?:the one |what i copied )?before(?: that)?)$`).test(s.replace(/[.!?]+$/,'')))return {type:'clip-history',op:'compare'};
  // "Paste the link I copied this morning": the same search, said the way people say it (innovation 6).
  if((m=/^(?:paste|give me|bring back|get back|copy back|i need)(?: me)? the (link|url|address|email|email address|text|number|phone number)(?: (?:about|with|for) (.{2,80}?))? (?:that )?i copied(?: (?:this morning|earlier|before|today|yesterday|a minute ago|a while ago))?$/.exec(s)))
    return {type:'clip-history',op:'find',kind:{url:'link',address:'link',link:'link',email:'email','email address':'email',number:'number','phone number':'number'}[m[1]]||'text',...(m[2]?{query:m[2].trim()}:{})};
  // "What did I copy about pricing?" is a search of the history; "copy my second last copy" brings an older item back.
  if((m=/^what did i copy (?:about|with|containing|mentioning) (.{2,80})$/.exec(s)))return {type:'clip-history',op:'find',kind:'text',query:m[1].trim()};
  if((m=/^(?:copy|restore|bring back) my (previous|last|second|third|fourth|fifth|second last|second to last) copy$/.exec(s)))return {type:'clip-history',op:'copy',item:/second (?:to )?last/.test(m[1])?2:NUMBER_WORDS[m[1]]};
  if((m=/^(?:find|search) (?:my )?(?:clipboard history|copied items) for (.{2,80})$/.exec(s))||(m=/^βρες (?:το |τον )?(?:link|συνδεσμο|κειμενο) που αντεγραψα(?: (?:για|με) (.{2,80}))?$/.exec(s)))
    return {type:'clip-history',op:'find',kind:/link|συνδεσμο/.test(s)?'link':'text',...(m[1]?{query:m[1].trim()}:{})};
  if((m=/^(?:copy|restore|bring back|put back|paste|give me)(?: me)? the (previous|last|second|third|fourth|fifth) (?:text|thing|item|link) i copied(?: before that)?$/.exec(s))||(m=/^(?:copy|restore) (?:clipboard|copied) item (\d{1,2})$/.exec(s))||(m=/^(?:αντιγραψε|αντεγραψε|επαναφερε) (?:ξανα )?(?:το )?(προηγουμενο|δευτερο|τριτο) (?:κειμενο|στοιχειο) (?:που αντεγραψα)?$/.exec(s.replace(/\s+$/,''))))
    return {type:'clip-history',op:'copy',item:NUMBER_WORDS[m[1]]||Number(m[1])};
  if((m=/^(?:keep|save|pin) (?:this|that|the latest|the last copied) (?:link|text|item) (?:in|to|as|among) (?:my )?(?:saved|pinned) clipboard items$/.exec(s))||(m=/^pin (?:clipboard|copied) item (\d{1,2})$/.exec(s))||(m=/^(?:καρφιτσωσε|κρατα) (?:αυτο|αυτον) (?:τον |το )?(?:συνδεσμο|link|κειμενο) (?:στα )?(?:αποθηκευμενα|καρφιτσωμενα)(?: του προχειρου)?$/.exec(s)))
    return {type:'clip-history',op:'pin',item:Number(m[1])||1};
  return null;
}
function validateClipHistoryStep(step){
  if(!step||step.type!=='clip-history')return null;
  const keys=Object.keys(step).filter(k=>k!=='type');const only=(...allowed)=>{if(keys.some(k=>!allowed.includes(k)))throw new Error('Invalid clipboard history request.');};
  if(['on','off','list','compare'].includes(step.op)){only('op');return {type:'clip-history',op:step.op};}
  if(step.op==='find'){only('op','kind','query');if(!['link','email','number','text'].includes(step.kind)||step.query!==undefined&&(typeof step.query!=='string'||!step.query.trim()||step.query.length>80))throw new Error('Invalid clipboard history search.');return {type:'clip-history',op:'find',kind:step.kind,...(step.query?{query:step.query.trim()}:{})};}
  if(['copy','pin'].includes(step.op)){only('op','item');if(!Number.isInteger(step.item)||step.item<1||step.item>LIMITS.items)throw new Error('Choose a clipboard history item from 1 to 30.');return {type:'clip-history',op:step.op,item:step.item};}
  throw new Error('Invalid clipboard history request.');
}
const preview=t=>{const one=t.replace(/\s+/g,' ').trim();return one.length>90?one.slice(0,87)+'…':one;};
function matches(item,{kind,query}){
  const t=item.text;
  if(kind==='link'&&!URL_RE.test(t))return false;
  if(kind==='email'&&!/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(t))return false;
  if(kind==='number'&&!/\d[\d\s().+-]{4,}\d/.test(t))return false;
  return !query||fold(t).includes(fold(query));
}
const off=()=>Object.assign(new Error('Clipboard history is off. Say “Turn on clipboard history” first. It keeps what you copy from then on, in memory only, until you turn it off or close Talby.'),{notStarted:true});
// writeText puts text on the clipboard and returns what the clipboard holds afterwards.
async function runClipHistory(action,{history,writeText,saveSnippet,snippetNames=[]}){
  const a=validateClipHistoryStep(action);
  if(a.op==='on'){const started=await history.start();return {message:started?'Clipboard history is on for this session. Talby keeps the last 30 things you copy, in memory only (never saved to disk), and skips passwords and text your password manager marks as private. Say “Turn off clipboard history” to stop and erase it.':'Clipboard history is already on.',kind:'clip-history',evidence:{state:started?'verified':'unchanged',method:'local-state'}};}
  if(a.op==='off'){const was=history.stop();return {message:was?'Clipboard history is off and everything it kept has been erased.':'Clipboard history was already off. Nothing is kept.',kind:'clip-history',evidence:{state:was?'verified':'unchanged',method:'local-state'}};}
  if(!history.on)throw off();
  const items=history.items;
  if(a.op==='list')return {message:items.length?'Copied this session (newest first):\n'+items.map((x,i)=>`${i+1}. ${preview(x.text)}`).join('\n')+'\nSay “Copy clipboard item 2” to copy one again.':'Clipboard history is on, but nothing new has been copied yet.',kind:'clip-history',evidence:{state:'unchanged',method:'local-state'}};
  if(a.op==='compare'){
    if(items.length<2)throw Object.assign(new Error('Copy the old version, then the new one, and ask again. I have '+(items.length?'only one copy':'nothing copied')+' so far.'),{notStarted:true});
    return {message:require('./copy-diff.cjs').describeChanges(items[1].text,items[0].text),kind:'clip-history',evidence:{state:'unchanged',method:'local-state'}};
  }
  if(a.op==='find'){
    const hits=items.map((x,i)=>({x,i})).filter(({x})=>matches(x,a));
    if(!hits.length)throw Object.assign(new Error(`No ${a.kind==='text'?'copied text':a.kind} ${a.query?`mentioning “${a.query}” `:''}is in this session’s clipboard history.`),{notStarted:true});
    const top=hits[0];const found=a.kind==='link'?top.x.text.match(URL_RE)[0]:top.x.text;
    const after=await writeText(found);if(after!==found)throw Object.assign(new Error('Windows did not keep the found item on the clipboard.'),{mayHaveRun:true});
    return {message:`Found and copied: ${preview(found)} Press Ctrl + V to paste it.${hits.length>1?`\n${hits.length-1} more match. Say “Show my clipboard history” to see them.`:''}`,kind:'clip-history',evidence:{state:'verified',method:'clipboard-read-back'}};
  }
  const item=items[a.item-1];
  if(!item)throw Object.assign(new Error(items.length?`There are only ${items.length} items in this session’s clipboard history.`:'Nothing has been copied since clipboard history was turned on.'),{notStarted:true});
  if(a.op==='copy'){
    const after=await writeText(item.text);if(after!==item.text)throw Object.assign(new Error('Windows did not keep that item on the clipboard.'),{mayHaveRun:true});
    return {message:`Copied again: ${preview(item.text)}`,kind:'clip-history',evidence:{state:'verified',method:'clipboard-read-back'}};
  }
  // pin: saved as a snippet, the only part that is kept after Talby closes.
  if(item.text.length>4000)throw Object.assign(new Error('Pinned items can be up to 4,000 characters.'),{notStarted:true});
  const base=('Pinned '+preview(item.text.match(URL_RE)?.[0]?.replace(/^https?:\/\//,'')||item.text)).slice(0,LIMITS.pinName);
  const taken=new Set(snippetNames.map(n=>n.normalize('NFC').toLowerCase()));let name=base;for(let n=2;taken.has(name.toLowerCase());n++)name=(base.slice(0,LIMITS.pinName-4)+' '+n);
  await saveSnippet(name,item.text);
  return {message:`Pinned as the snippet “${name}”. Pinned items are kept after Talby closes. Say “Use my ${name} snippet” to copy it.`,kind:'clip-history',evidence:{state:'verified',method:'local-state'}};
}
module.exports={LIMITS,ClipboardHistory,parseClipboardHistory,validateClipHistoryStep,runClipHistory,looksSecret};
