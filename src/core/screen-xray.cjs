'use strict';
// Screen X-ray (CAT-A290): one sentence, "X-ray my screen", and everything useful on the window in front is pulled out
// at once: emails, links, phone numbers, codes, error lines and the numbers with their total. Each shows as a tap-to-copy
// chip. It is read on this PC (the same private read as Ask the screen), uses no AI and no network, and the picture is
// deleted straight after reading. Nothing is shown that was not literally on the window.
const {extract}=require('./screen-copy.cjs');
const {numbersIn}=require('./screen-math.cjs');
const clean=t=>String(t||'').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().replace(/[?.!]+$/,'').replace(/^(?:hey |ok |okay )?(?:talby|tolby)[,!]?\s*/,'').replace(/^please /,'');
function parseXray(text){
  const t=clean(text);
  if(/^(?:x-?ray|scan|sweep|scrape)(?: (?:my|the|this))? (?:screen|window)$|^(?:screen|window) x-?ray$|^what(?:'s| is) on my screen at a glance$|^give me the (?:highlights|key things) (?:on|from) (?:my|this) (?:screen|window)$|^pull everything (?:useful )?(?:off|from) (?:my|this) (?:screen|window)$/.test(t))return {type:'help',topic:'screen-xray'};
  return null;
}
const MAX=8;
function build(text){
  const s=String(text||'');
  const list=k=>{const r=extract(k,s,{all:true});return r?[...new Set(r.value.split('\n'))].slice(0,MAX):[];};
  // Numbers and codes are counted from what is left once emails, links and phone numbers are taken out, so a phone number is not also a code and a sum.
  const emails=list('email'),links=list('link'),phones=list('phone');
  let rest=s;for(const v of [...emails,...links,...phones])rest=rest.split(v).join(' ');
  const rl=k=>{const r=extract(k,rest,{all:true});return r?[...new Set(r.value.split('\n'))].slice(0,MAX):[];};
  const nums=numbersIn(rest).filter(n=>Math.abs(n)<1e12);
  const money=(s.match(/[$€£]\s?\d[\d,]*(?:\.\d+)?/g)||[]).slice(0,MAX);
  return {emails,links,phones,codes:rl('code').filter(c=>!/^(?:19|20)\d\d$/.test(c)),errors:rl('error').map(x=>x.slice(0,120)),money,numberCount:0,total:0,plainNumbers:nums,words:s.split(/\s+/).filter(Boolean).length};
}
const fmt=n=>Number.isInteger(n)?n.toLocaleString('en-US'):(Math.round(n*1e6)/1e6).toLocaleString('en-US',{maximumFractionDigits:6});
// The reply is plain lines so screen readers get everything; the card is drawn from the same lines.
function message(x,app){
  // A total is only offered for plain numbers; with amounts or codes on screen a sum would mix kinds (or double count a printed total), so “Add up the numbers on my screen” stays the explicit way.
  if(!x.codes.length&&!x.money.length&&x.plainNumbers.length>1){x.numberCount=x.plainNumbers.length;x.total=x.plainNumbers.reduce((a,b)=>a+b,0);}
  const win=app?String(app).replace(/\.exe$/i,''):'window';
  const rows=[['Emails',x.emails],['Links',x.links],['Phone numbers',x.phones],['Codes',x.codes],['Amounts',x.money],['Errors',x.errors]].filter(([,v])=>v.length);
  const head=`Screen X-ray of your ${win} window: ${x.words} words read on this PC, no AI, picture deleted.`;
  if(!rows.length&&!x.numberCount)return head+'\nNothing to pull out: no emails, links, phone numbers, codes, amounts, numbers or errors.';
  const lines=rows.map(([k,v])=>`${k} (${v.length}): ${v.join(' · ')}`);
  if(x.numberCount)lines.push(`Numbers (${x.numberCount}): total ${fmt(x.total)}`);
  return head+'\n'+lines.join('\n');
}
module.exports={parseXray,build,message};
