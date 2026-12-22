'use strict';
// "Call this number", "email this address", "open this address", "show this address on the map" (CAT-A609): point at something on the
// screen and say what to do with it. Talby opens your own app with it filled in; the call or the message is still yours to start.
const {externalLink}=require('./external-link.cjs');
const op=(name,rest={})=>({type:'help',topic:'point-words',op:name,...rest});
const THING={'number':'number','phone number':'phone','email':'email','e-mail':'email','email address':'email','e-mail address':'email','web address':'link','price':'price'};
function parsePointThings(s){
  let m;
  if(/^(?:call|dial|ring|phone) (?:this|that) (?:(?:phone|mobile|telephone|cell) )?number$/.test(s))return op('call',{unit:'line'});
  if(/^(?:whats ?app|(?:text|message|write to) (?:this|that) (?:(?:phone|mobile|cell) )?number (?:on|in|with|via|over) whats ?app)(?: (?:this|that) (?:(?:phone|mobile|cell) )?number)?$/.test(s)&&/number/.test(s))return op('whatsapp',{unit:'line'});
  if(/^(?:text|sms|message|send an? (?:text|sms|message) to) (?:this|that) (?:(?:phone|mobile|cell) )?number$/.test(s))return op('text',{unit:'line'});
  if(/^(?:e-?mail|write to|(?:write|send|start) an? (?:new )?e-?mail to) (?:this|that) (?:e-?mail )?address$/.test(s))return op('mail',{unit:'line'});
  if((m=s.match(/^(?:e-?mail (?:this|that) (line|sentence|paragraph)|send (?:this|that) (line|sentence|paragraph) (?:by|in|as) (?:an )?e-?mail)(?: to (?:me|myself|someone|somebody))?$/)))return op('mail-text',{unit:m[1]||m[2]});
  if((m=s.match(/^(?:open|go to|visit|follow) (?:this|that) (?:(link)|url|address|web ?address|web ?site|site)$/)))return op('open',{unit:'line'});
  if(/^(?:map|(?:find|show|open|locate|see)(?: me)?) (?:this|that) (?:address|place|street|location) (?:on|in) (?:the |a |google )?maps?$|^map (?:this|that) (?:address|place|street|location)$|^where(?:'s| is) (?:this|that) (?:address|place|street)$/.test(s))return op('map',{unit:'line'});
  if(/^(?:(?:get |give me |show me )?(?:the )?directions|navigate|take me|how do i get) to (?:this|that) (?:address|place|street|location)$/.test(s))return op('route',{unit:'line'});
  if((m=s.match(/^copy (?:this|that) (.{5,15})$/))&&THING[m[1]])return op('copy-thing',{unit:'line',thing:THING[m[1]]});
  if(/^what (?:can|could) (?:i|you|we) (?:do|say)(?: to| with| about| for)? (?:this|that|here)$/.test(s))return op('offer',{unit:'line'});
  if(/^(?:say|pronounce|read(?: out)?) (?:this|that) word(?: out loud| aloud| for me)?$|^how (?:do (?:you|i)|to) (?:say|pronounce) (?:this|that) word$/.test(s))return op('say',{unit:'word'});
  return null;
}
const TLD='(?:com|org|net|edu|gov|io|co|app|dev|ai|info|biz|me|tv|eu|uk|gr|de|fr|es|it|nl|be|ch|at|ie|pt|pl|se|no|dk|fi|cz|ro|bg|hu|us|ca|au|nz|jp|in|br|mx|za|tr|cy|shop|store|online|site|tech|news|blog|page|gg|ly|to)';
const PATTERNS={
  email:/(?<![\w.+-])[\w][\w.%+-]{0,63}@(?:[a-z0-9-]{1,63}\.){1,5}[a-z]{2,24}(?![\w@-])/gi,
  link:new RegExp(`(?<![\\w@.-])(?:https?:\\/\\/[^\\s<>"'“”‘’]{4,2000}|(?:[a-z0-9-]{1,63}\\.){1,5}${TLD}(?![\\w-])(?:[/?#][^\\s<>"'“”‘’]{0,1900})?)`,'gi'),
  phone:/(?<![\w.,/-])(?:\+|00)?\(?\d[\d\s().\u00a0/\u2010-\u2013-]{5,22}\d(?![\w%])/g,
  price:/(?:[$€£¥]|(?:USD|EUR|GBP)\s)\s?\d[\d.,]*\d|[$€£¥]\s?\d|(?<![\d.,])\d(?:[\d.,]*\d)?\s?(?:[$€£¥]|(?:USD|EUR|GBP)\b)/g,
  number:/(?<![\w.,])[-+]?\d(?:[\d.,]*\d)?(?![\w])/g,
};
// A date or a run of separate figures looks like a phone number to a pattern; it isn't one.
const notPhone=t=>{const d=t.replace(/\D/g,'');return d.length<7||d.length>15||/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$|^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(t)||/^\d{1,3}(?:[.,]\d{3})+$/.test(t)||/^\d{4}\s?[-\u2013]\s?\d{4}$/.test(t);};
// The thing you point at: the one under the mouse, else the only one there. Two to choose from and none under the mouse is null, never a guess.
function findThing(text,at,kind){
  if(kind==='number')return findThing(text,at,'phone')||pick(text,at,'number');
  return pick(text,at,kind);
}
function pick(text,at,kind){
  const all=[];
  for(const m of String(text).matchAll(PATTERNS[kind])){
    let t=m[0];if(kind==='link')t=t.replace(/[.,;:!?…]+$/,'').replace(/\)$/,x=>t.includes('(')?x:'');
    if(kind==='phone'&&notPhone(t))continue;all.push({text:t,from:m.index,to:m.index+t.length});
  }
  const hit=at>=0?all.find(x=>at>=x.from&&at<=x.to):null;if(hit)return hit;
  const only=new Set(all.map(x=>x.text));return only.size===1?all[0]:null;
}
const SAY={phone:'a phone number',email:'an email address',link:'a web address',price:'a price',number:'a number'};
const missing=kind=>`I don’t see ${SAY[kind]} under the mouse. Point right at it, then ask again.`;
// "What can I do with this?" (CAT-A610): the words to say for what is really under the mouse, most useful first, never a list of everything.
function offer(text,at){
  const here=kind=>{const t=findThing(text,at,kind);return t&&(at<0||at>=t.from&&at<=t.to||t.text.length>text.trim().length*.4)?t.text:null;},short=t=>t.length>40?t.slice(0,39)+'…':t;
  let t;
  if((t=here('email')))return `That’s an email address, ${short(t)}. Say “email this address” or “copy this email”.`;
  if((t=here('link')))return `That’s a web address, ${short(t)}. Say “open this address”.`;
  if((t=here('phone')))return `That’s a phone number, ${short(t)}. Say “call this number”, “text this number” or “copy this number”.`;
  if((t=here('price')))return `That’s a price, ${short(t)}. Say “copy this price”.`;
  const words=text.trim().split(/\s+/).filter(w=>/\p{L}/u.test(w)).length;
  if(!words)return null;
  if(/\d/.test(text)&&/\b(?:street|st|road|rd|avenue|ave|lane|ln|square|boulevard|blvd|drive|platz|stra(?:ß|ss)e|rue|via|calle)\b/i.test(text)&&words<16)return 'That looks like an address. Say “show this address on the map” or “directions to this address”.';
  return words<4?'Say “copy this line”, “define this word” or “how do you pronounce this word”.':'Say “copy this sentence”, “fix this sentence”, “translate this paragraph” or “email this paragraph”.';
}
// What to do, as plain data: {open:{scheme,url},copy,message,fallback} | {request} | {message}. exact: the app itself gave the text.
function actionFor(intent,{text,at=-1,exact=false}){
  const kind={call:'phone',text:'phone',whatsapp:'phone',mail:'email',open:'link','copy-thing':intent.thing}[intent.op],check=exact?'':' I read it from a picture, so check it first.';
  if(kind){
    const thing=findThing(text,at,kind);if(!thing)return intent.op==='open'?{press:true,message:missing('link')}:{message:missing(kind)};
    const t=thing.text.trim();
    if(intent.op==='copy-thing')return {copy:t,message:`Copied ${t}.${check}`,thing};
    const dial=t.replace(/(?!^\+)\D/g,'');
    if(intent.op==='text')return {open:{scheme:'sms',url:'sms:'+dial},message:`Started a text to ${t}. Nothing is sent until you send it.${check}`,copy:t,fallback:`No texting app is set up on this PC, so I copied ${t}. “WhatsApp this number” works in the browser.${check}`,thing};
    if(intent.op==='whatsapp'){
      // WhatsApp needs the country code; guessing one could reach a stranger.
      if(!/^(?:\+|00)/.test(dial))return {copy:t,message:`WhatsApp needs the number with its country code, like +30, and ${t} has none. I copied it for you.`,thing};
      return {open:{scheme:'https',url:'https://wa.me/'+dial.replace(/^(?:\+|00)/,'')},message:`Opened WhatsApp with ${t}. Nothing is sent until you send it.${check}`,thing};
    }
    if(intent.op==='call')return {open:{scheme:'tel',url:'tel:'+dial},message:`Your calling app has ${t}. Start the call there.${check}`,copy:t,fallback:`No calling app is set up on this PC, so I copied ${t}.${check}`,thing};
    if(intent.op==='mail')return {open:{scheme:'mailto',url:'mailto:'+t.split('@').map(encodeURIComponent).join('@')},message:`Started an email to ${t}. Nothing is sent until you send it.${check}`,copy:t,fallback:`No email app is set up on this PC, so I copied ${t}.${check}`,thing};
    // One misread letter can be somebody else's site: an address from a picture is searched for, never opened.
    if(!exact)return {request:{type:'search',query:t.slice(0,200)},thing};
    let url;try{url=externalLink(/^https?:/i.test(t)?t:'https://'+t);}catch(error){return {message:error.message};}
    return {open:{scheme:'https',url},message:`Opened ${new URL(url).hostname.replace(/^www\./,'')}.`,thing};
  }
  if(intent.op==='offer')return {message:offer(text,at)||'Point at some words, a phone number, an address or a link, then ask again.',offered:true};
  const words=text.replace(/\s+/g,' ').trim();
  if(intent.op==='mail-text'){
    const first=text.trim().split('\n')[0].replace(/\s+/g,' ').split(/(?<=\p{L}[.!?…])\s/u)[0].trim(),subject=first.length>60?first.slice(0,60).replace(/\s+\S*$/,'')+'…':first.replace(/[.]$/,''),body=text.trim().replace(/\r\n?/g,'\n').slice(0,1500).replace(/\n/g,'\r\n');
    return {open:{scheme:'mailto',url:`mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`},message:`Started an email with the ${intent.unit}${text.trim().length>1500?', cut to its first 1,500 characters':''}. Add who it’s for; nothing is sent until you send it.${check}`,copy:text.trim(),fallback:`No email app is set up on this PC, so I copied the ${intent.unit}.`};
  }
  if(intent.op==='map'||intent.op==='route'){
    const place=words.replace(/^(?:(?:our |my |home |postal |delivery |shipping )?address|location|venue|where|place)\s*:\s*/i,'').slice(0,160);
    if(!/\p{L}{2}/u.test(place))return {message:'I don’t see a place under the mouse. Point at the address, then ask again.'};
    return {request:{type:'search',query:place,site:intent.op==='map'?'maps':'directions'}};
  }
  return {message:words,read:words}; // say
}
module.exports={parsePointThings,findThing,actionFor};
