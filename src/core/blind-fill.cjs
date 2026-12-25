'use strict';
// “Fill this form from what I copied” (CAT-A591, signature). Copy an email signature, a message or a list of details,
// then say it on any form. Talby matches them to the boxes on this PC, types into empty boxes only and reads each one
// back. When a box is called something unusual, an AI may be asked which detail goes there, and it is sent the names
// only: what you copied never leaves the PC. Nothing is ever sent or submitted.
const fold=t=>String(t||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const ASK=/^(?:(?:hey |ok |okay )?talby[,:]? )?(?:(?:can|could|would) you )?(?:please )?(?:fill(?: in| out)? (?:this|that|the|it)(?: (?:form|page|one))?(?: in| out)?|paste (?:my details|this|these details) into (?:this|the) (?:form|page)) ?(?:(?:from|with|using) (?:what i(?: just| have|'ve)? copied|(?:the |my )?clipboard|the copied (?:text|details))|from what i copied)?(?:,? please)?[.!?]*$/i;
const FROM=/copied|clipboard|^(?:[\s\S]* )?paste /i;
const parse=text=>{const t=String(text||'').replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();return ASK.test(t)&&FROM.test(t);};
const PRIVATE=/\b(?:password|passcode|pin|card|cvv|cvc|security code|iban|account (?:no|number)|sort code|routing|ssn|social security|tax (?:id|number)|passport)\b/i;
// The many names one thing goes by.
const KINDS=[['firstname',/^(?:first|given) name$|^forename$/],['lastname',/^(?:last|family) name$|^surname$/],['email',/\be ?mail\b/],['phone',/\b(?:phone|telephone|mobile|tel|cell|contact number)\b/],
  ['website',/\b(?:website|web site|url|web page|homepage)\b/],['company',/\b(?:company|business|organisation|organization|employer|firm)\b/],['title',/^(?:job title|title|position|role|occupation)$/],
  ['postcode',/\b(?:post ?code|postal code|zip)\b/],['city',/^(?:city|town)(?: city)?$/],['country',/^country(?: region)?$/],['address',/^(?:street )?address(?: line 1)?$|^street$/],['name',/^(?:full |your |contact )?name$/]];
const kindOf=name=>{const n=fold(name).replace(/ (?:required|optional)$/,'');return KINDS.find(([,re])=>re.test(n))?.[0]||n;};
const EMAIL=/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/,URL_=/\b(?:https?:\/\/|www\.)[^\s,;<>]+/i,PHONE=/\+?\d[\d ().-]{6,18}\d/;
const cardLike=v=>/^(?:\d[ -]?){13,19}$/.test(v.trim());
// What was copied, as named details.
function details(text){
  const out=[],have=new Set();
  const add=(label,value)=>{const v=String(value||'').replace(/\s+/g,' ').trim(),kind=kindOf(label);if(!v||v.length>160||!kind||have.has(kind)||PRIVATE.test(label)||cardLike(v))return;have.add(kind);out.push({label:String(label).trim().slice(0,40),kind,value:v});};
  const lines=String(text||'').slice(0,4000).split(/\r?\n/).map(l=>l.trim()).filter(Boolean).slice(0,40),loose=[];
  for(const line of lines){const m=/^([^:\t=]{2,40}?)\s*(?::(?!\/\/)|\t|=| [-–] )\s*(.+)$/.exec(line);if(m&&!/\d/.test(m[1]))add(m[1],m[2]);else loose.push(line);}
  for(const line of loose){
    const mail=EMAIL.exec(line);if(mail)add('Email',mail[0]);
    const web=URL_.exec(line);if(web)add('Website',web[0]);
    const tel=!mail&&!web&&PHONE.exec(line);if(tel&&tel[0].replace(/\D/g,'').length>=8&&!cardLike(tel[0]))add('Phone',tel[0]);
    if(/\b(?:Ltd|Limited|Inc|LLC|GmbH|S\.?A\.?|PLC|A\.?E\.?|I\.?K\.?E\.?)\.?$/.test(line))add('Company',line);
  }
  const first=loose[0]||'';if(/^\p{Lu}[\p{L}'-]+(?: \p{Lu}[\p{L}'-]+){1,2}$/u.test(first))add('Name',first);
  return out;
}
// Which detail goes in which box: the same kind of thing, and a full name split where the form asks for two.
function match(boxes,facts){
  const by=new Map(facts.map(f=>[f.kind,f])),parts=(by.get('name')?.value||'').split(' '),fills=[],open=[],used=new Set();
  boxes.forEach((box,i)=>{
    if(PRIVATE.test(box.name))return;
    const kind=kindOf(box.name);let fact=by.get(kind),value=fact?.value;
    if(!fact&&parts.length>1&&(kind==='firstname'||kind==='lastname')){fact=by.get('name');value=kind==='firstname'?parts[0]:parts.slice(1).join(' ');}
    if(fact){fills.push({box:i,value,label:box.name});used.add(fact);}else if(fold(box.name))open.push(i);
  });
  return {fills,open,spare:facts.filter(f=>!used.has(f))};
}
const SCHEMA={type:'object',properties:{pairs:{type:'array',items:{type:'object',properties:{box:{type:'integer'},detail:{type:'integer'}},required:['box','detail'],additionalProperties:false}}},required:['pairs'],additionalProperties:false};
// Names only. A label that could itself hold someone's details is left out.
const safe=label=>label.length<=40&&label.split(' ').length<=5&&!/[\d@]/.test(label);
const messages=(boxes,facts)=>[{role:'system',content:'A form has boxes, and the person has details. Say which detail belongs in which box, judging by the names only. Leave out any box or detail you are not sure of. Reply as JSON {"pairs":[{"box":number,"detail":number}]}.'},
  {role:'user',content:`Boxes:\n${boxes.map((b,i)=>`${i}. ${safe(b)?b:'(unnamed)'}`).join('\n')}\nDetails:\n${facts.map((f,i)=>`${i}. ${safe(f.label)?f.label:f.kind}`).join('\n')}`}];
async function run({window,items,text,read,click,type,ask=null,signal}){
  const facts=details(text),boxes=items.filter(i=>i.kind==='Edit'&&i.name.trim()&&i.bounds).slice(0,25);
  const no=message=>({filled:[],message});
  if(!facts.length)return no('I couldn’t find any details in what you copied. Copy something like an email signature, or lines such as “Name: …”, and say it again.');
  if(!boxes.length)return no('I don’t see any boxes to fill in this window. Click into the form and say it again.');
  const {fills,open,spare}=match(boxes,facts);let asked=false;
  if(ask&&open.length&&spare.length){
    try{
      const reply=await ask(messages(open.map(i=>boxes[i].name),spare),SCHEMA),seen=new Set(),taken=new Set();
      for(const p of (typeof reply==='string'?JSON.parse(reply):reply)?.pairs||[]){const i=open[p?.box],fact=spare[p?.detail];if(i===undefined||!fact||seen.has(i)||taken.has(fact))continue;seen.add(i);taken.add(fact);fills.push({box:i,value:fact.value,label:boxes[i].name});asked=true;}
    }catch(error){if(signal?.aborted)throw error;}
  }
  const filled=[],kept=[],missed=[];
  for(const fill of fills.sort((a,b)=>a.box-b.box)){
    signal?.throwIfAborted?.();
    const box=boxes[fill.box],at={x:Math.round(box.bounds.x+box.bounds.width/2),y:Math.round(box.bounds.y+box.bounds.height/2)};
    let before;try{before=await read(at);}catch{if(signal?.aborted)throw signal.reason;continue;}
    // Only the box that was listed, still in this window, and only while it is empty.
    if(before.window?.handle!==window.handle||before.element?.kind!=='Edit')continue;
    if(before.element.value&&fold(before.element.value)!==fold(box.name)){kept.push(box.name);continue;}
    try{await click(box,window.handle);await type(fill.value);const after=await read(at);
      if(fold(after.element?.value)===fold(fill.value))filled.push(box.name);else missed.push(box.name);
    }catch(error){if(signal?.aborted)throw error;missed.push(box.name);break;}
  }
  const list=names=>names.map(n=>`“${n.slice(0,40)}”`).join(', ');
  const rest=boxes.filter(b=>!filled.includes(b.name)&&!kept.includes(b.name)&&!missed.includes(b.name)).map(b=>b.name);
  return {filled,message:[filled.length?`Filled ${filled.length===1?'1 box':`${filled.length} boxes`} and read ${filled.length===1?'it':'each one'} back: ${list(filled)}.`:'I didn’t fill any box.',
    kept.length?`Already had something, so I left ${kept.length===1?'it':'them'}: ${list(kept)}.`:'',missed.length?`Please check ${list(missed)}.`:'',rest.length?`Still yours: ${list(rest.slice(0,6))}.`:'',
    `${asked?'The AI was given the names of the boxes only, never your details.':'Nothing left your PC.'} Nothing was sent.`].filter(Boolean).join(' ')};
}
module.exports={parse,details,match,messages,run,kindOf};
