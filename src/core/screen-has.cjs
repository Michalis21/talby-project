'use strict';
// "Is there an error on my screen?" / "Does my screen say invoice?" (CAT-A287): a yes-or-no look at the window in front.
// Talby reads the window on this PC (the same private read as Ask the screen), counts the matches itself and answers in
// well under a second of reading time with no AI and no network. It says how many it found and never guesses beyond the words.
const {extract}=require('./screen-copy.cjs');
const clean=t=>String(t||'').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().replace(/[?.!]+$/,'').replace(/^(?:hey |ok |okay )?(?:talby|tolby)[,!]?\s*/,'').replace(/^please /,'');
const WHERE='(?:(?:my |the |this )?(?:screen|window|page))';
const STOP=new Set(['an','a','any','the','something','anything','one']);
function parseScreenHas(text){
  const t=clean(text);let m;
  if((m=t.match(new RegExp(`^(?:is there|are there|do i have|is there any|do you see|can you see|do i see) (?:an? |any |the )?(error|warning|email address|email|link|phone number|code|number)s?(?: message)?(?: (?:on|in) ${WHERE})$`))))return {type:'help',topic:'screen-has',what:m[1].replace('email address','email').replace('phone number','phone')};
  if((m=t.match(new RegExp(`^(?:does|do) (?:my |the |this )?(?:screen|window) (?:say|show|mention|contain|have) (?:the (?:word )?|a |an )?["“]?([a-z0-9][a-z0-9 .'@&-]{1,40}?)["”]?$`)))&&!STOP.has(m[1]))return {type:'help',topic:'screen-has',needle:m[1]};
  if((m=t.match(new RegExp(`^(?:is|do you see|can you see|do i see|is there) (?:the (?:word )?|a |an )?["“]?([a-z0-9][a-z0-9 .'@&-]{1,40}?)["”]? (?:on|in) ${WHERE}$`)))&&!STOP.has(m[1])&&!/^(?:there|anything|something|an error|error|warning)$/.test(m[1])&&!/\b(?:button|menu|icon|tab|field|box|link)$/.test(m[1]))return {type:'help',topic:'screen-has',needle:m[1]};
  return null;
}
// "Read the error on my screen aloud": the window's own words (or just its error lines), spoken with the person's voice.
function parseScreenRead(text){
  const t=clean(text);let m;
  if((m=t.match(new RegExp(`^read (?:out )?(?:the )?(error|errors|error message|warning)s? (?:on|in|from) ${WHERE}(?: (?:out loud|aloud))?$|^read (?:me )?(?:the )?(error|error message)s? (?:on|in|from) ${WHERE} (?:to me|out loud|aloud)$`)))||(m=t.match(new RegExp(`^read ${WHERE} (?:out loud|aloud)$|^read (?:out loud|aloud) ${WHERE}$`))))return {type:'help',topic:'screen-read',...(m[1]||m[2]?{what:'error'}:{})};
  if(/^read (?:me )?(?:the )?(?:error|error message|warning)(?: message)? (?:out loud|aloud|to me)$/.test(t))return {type:'help',topic:'screen-read',what:'error'};
  return null;
}
const KIND={error:'error',warning:'error',email:'email',link:'link',phone:'phone',code:'code',number:'number'};
// Returns {found:boolean,count,sample}.
function look({what,needle},text){
  const s=String(text||'');
  if(needle){const re=new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s+'),'gi');const n=(s.match(re)||[]).length;return {found:n>0,count:n,label:`“${needle}”`};}
  if(what==='warning'){const n=(s.match(/^.*\bwarning\b.*$/gim)||[]);return {found:n.length>0,count:n.length,sample:n[0]?.trim().slice(0,100),label:'a warning'};}
  const r=extract(KIND[what],s,{all:true});const list=r?r.value.split('\n'):[];
  return {found:list.length>0,count:list.length,sample:list[0]?.slice(0,100),label:what==='error'?'an error line':'an '+what+' result'};
}
function answer(result,app){
  const where=app?`your ${String(app).replace(/\.exe$/i,'')} window`:'that window';
  if(!result.found)return `No. I read ${where} and found no ${result.label.replace(/^an? /,'')}. Nothing was saved and the picture is deleted.`;
  if(result.sample)return `Yes. I found ${result.count} in ${where}; the first is “${result.sample}”.`;
  return `Yes. ${result.label} appears ${result.count>1?result.count+' times':'once'} in ${where}.`;
}
module.exports={parseScreenHas,parseScreenRead,look,answer};
