'use strict';
// "Copy it off the screen" (CAT-A286): "Copy the email address on my screen", "Copy the link from this window",
// "Copy the code on my screen". Talby reads the window in front on this PC (the same private read as Ask the screen),
// picks the thing out of the words with plain patterns, puts it on the clipboard and says exactly what it copied.
// No AI and no network: nothing leaves the PC, and the picture is deleted straight after reading.
const clean=t=>String(t||'').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().replace(/[?.!]+$/,'').replace(/^(?:hey |ok |okay )?(?:talby|tolby)[,!]?\s*/,'').replace(/^please /,'').replace(/ please$/,'');
const KINDS={
  email:/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g,
  link:/\bhttps?:\/\/[^\s<>"')\]]+|\bwww\.[^\s<>"')\]]+/gi,
  phone:/(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?)?\d{2,4}[\s.-]\d{3,4}[\s.-]?\d{3,4}\b/g,
  code:/\b\d{4,8}\b/g,
  number:/[-+]?\$?€?\d[\d,]*(?:\.\d+)?%?/g,
  error:/^.*\b(?:error|exception|failed|failure|denied|cannot|can't|could not|couldn't|not found|unable to)\b.*$/gim
};
const NOUN={'email address':'email','email':'email','e-mail':'email','link':'link','url':'link','web address':'link','phone number':'phone','phone':'phone','number':'number','numbers':'number','code':'code','verification code':'code','error message':'error','error':'error'};
const WHERE='(?:(?:my |the |this )?(?:screen|window|page))';
function parseScreenCopy(text){
  const t=clean(text);let m;
  if((m=t.match(new RegExp(`^copy (?:the |all the |all my )?(email address|e-mail|email|link|url|web address|phone number|phone|numbers|number|verification code|code|error message|error) (?:on|from|in) ${WHERE}$`))))return {type:'help',topic:'screen-copy',kind:NOUN[m[1]]};
  // "Copy the text from my screen" already belongs to the screenshot-text reader (CAT-A092).
  return null;
}
// Returns {value, count} or null. "numbers" keeps all of them, one per line; the rest copy the first match.
function extract(kind,text,{all=false}={}){
  const s=String(text||'');if(kind==='text')return s.trim()?{value:s.trim(),count:1}:null;
  const re=KINDS[kind];if(!re)return null;
  let found=(s.match(new RegExp(re.source,re.flags))||[]).map(x=>x.replace(/[.,;:]+$/,'').trim()).filter(Boolean);
  if(kind==='phone')found=found.filter(x=>x.replace(/\D/g,'').length>=7);
  if(kind==='code')found=found.filter((x,i,a)=>a.indexOf(x)===i);
  if(!found.length)return null;
  return kind==='number'||all?{value:[...new Set(found)].slice(0,40).join('\n'),count:Math.min(40,new Set(found).size)}:{value:found[0],count:found.length};
}
const LABEL={email:'email address',link:'link',phone:'phone number',code:'code',number:'numbers',error:'error line',text:'text'};
function describe(kind,result,app){
  const where=app?` from your ${String(app).replace(/\.exe$/i,'')} window`:'';
  if(!result)return `I read the window but couldn’t find ${kind==='number'?'any numbers':'an '+LABEL[kind]||'that'}, so I copied nothing.`;
  const shown=kind==='text'?`${result.value.split(/\s+/).length} words`:`“${result.value.split('\n')[0].slice(0,80)}”${result.count>1&&kind==='number'?` and ${result.count-1} more`:''}`;
  const more=result.count>1&&kind!=='number'&&kind!=='text'?` (I saw ${result.count}; this is the first)`:'';
  return `Copied ${shown}${where}${more}. Nothing left this PC, and the picture is already deleted.`;
}
module.exports={parseScreenCopy,extract,describe};
