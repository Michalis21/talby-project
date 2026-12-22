'use strict';
const {rx}=require('./rx.cjs');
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
  const ORD={first:1,second:2,third:3,fourth:4,fifth:5,last:-1};
  if((m=t.match(rx(`^copy (all (?:the |my )?|the (first |second |third |fourth |fifth |last )?|my )?(email addresses|emails|email address|e-mail|email|links|link|urls|url|web address|phone numbers|phone number|phone|numbers|number|verification code|codes|code|error messages|error message|errors|error) (?:on|from|in) ${WHERE}$`)))){
    const kind=NOUN[m[3].replace(/(?:es|s)$/,x=>/addresses$/.test(m[3])?'es':'s').replace(/addresses$/,'address').replace(/(emails|links|urls|codes|errors|numbers)$/,w=>w.slice(0,-1)).replace(/messages$/,'message').replace(/phone numbers$/,'phone number')];
    if(kind){const all=/^all/.test(m[1]||'')||/s$/.test(m[3])&&!m[2]&&/^all/.test(m[1]||'');const nth=m[2]?ORD[m[2].trim()]:undefined;return {type:'help',topic:'screen-copy',kind,...(all?{all:true}:{}),...(nth?{nth}:{})};}
  }
  // "Copy the text from my screen" already belongs to the screenshot-text reader (CAT-A092).
  return null;
}
// Returns {value, count} or null. "numbers" keeps all of them, one per line; the rest copy the first match.
function extract(kind,text,{all=false,nth=0}={}){
  const s=String(text||'');if(kind==='text')return s.trim()?{value:s.trim(),count:1}:null;
  const re=KINDS[kind];if(!re)return null;
  let found=(s.match(rx(re.source,re.flags))||[]).map(x=>x.replace(/[.,;:]+$/,'').trim()).filter(Boolean);
  if(kind==='phone')found=found.filter(x=>x.replace(/\D/g,'').length>=7);
  if(kind==='code')found=found.filter((x,i,a)=>a.indexOf(x)===i);
  if(!found.length)return null;
  if(nth&&kind!=='number'){const uniq=[...new Set(found)],pick=nth<0?uniq.at(-1):uniq[nth-1];return pick?{value:pick,count:uniq.length,nth}:null;}
  return kind==='number'||all?{value:[...new Set(found)].slice(0,40).join('\n'),count:Math.min(40,new Set(found).size),all:true}:{value:found[0],count:found.length};
}
const LABEL={email:'email address',link:'link',phone:'phone number',code:'code',number:'numbers',error:'error line',text:'text'};
function describe(kind,result,app){
  const where=app?` from your ${String(app).replace(/\.exe$/i,'')} window`:'';
  if(!result)return `I read the window but couldn’t find ${kind==='number'?'any numbers':'an '+LABEL[kind]||'that'}, so I copied nothing.`;
  if(result.all&&kind!=='number')return `Copied ${result.count} ${result.count>1?({email:'email addresses',link:'links',phone:'phone numbers',code:'codes',error:'error lines'}[kind]||LABEL[kind]+'s'):LABEL[kind]}, one per line${where}. Nothing left this PC, and the picture is already deleted.`;
  if(result.nth)return `Copied the ${result.nth<0?'last':['','first','second','third','fourth','fifth'][result.nth]} ${LABEL[kind]} (“${result.value.slice(0,80)}”) of ${result.count}${where}. Nothing left this PC.`;
  const shown=kind==='text'?`${result.value.split(/\s+/).length} words`:`“${result.value.split('\n')[0].slice(0,80)}”${result.count>1&&kind==='number'?` and ${result.count-1} more`:''}`;
  const more=result.count>1&&kind!=='number'&&kind!=='text'?` (I saw ${result.count}; this is the first)`:'';
  return `Copied ${shown}${where}${more}. Nothing left this PC, and the picture is already deleted.`;
}
module.exports={parseScreenCopy,extract,describe};
