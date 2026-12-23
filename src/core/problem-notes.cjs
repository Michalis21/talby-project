'use strict';
// "That didn't work": one sentence notes what failed, on this PC, and says why when Talby's own log
// knows. "Copy the problem report" puts the notes on the clipboard to read and send. Nothing is sent.
const MAX=30;
const clip=(text,max)=>{const t=String(text||'').replace(/\s+/g,' ').trim();return t.length>max?t.slice(0,max-1).trimEnd()+'…':t;};
const PRIVATE=/\b(?:password|passcode|pin|iban|card number|social security|bank)\b/i;
const FLAG=/^(?:(?:no|hey|ok(?:ay)?)[,.!]? )?(?:that|this|it) (?:(?:didn'?t|did not|doesn'?t|does not) work|failed|did(?:n'?t| not) do (?:it|anything))(?: again)?$/i;
const COPY=/^(?:copy|make|create|show)(?: me)?(?: (?:the|my|a))? (?:problem|bug) (?:report|notes|list)$/i;
const CLEAR=/^(?:clear|delete|forget)(?: (?:the|my|all))? (?:problem|bug) (?:report|notes|list)$/i;
function parseProblemAsk(text){
  const q=String(text||'').replace(/[’]/g,"'").trim().replace(/[.!?]+$/,'');
  if(FLAG.test(q))return {type:'help',topic:'problem',op:'flag'};
  if(COPY.test(q))return {type:'help',topic:'problem',op:'copy'};
  if(CLEAR.test(q))return {type:'help',topic:'problem',op:'clear'};
  return null;
}
function clean(list){
  return (Array.isArray(list)?list:[]).filter(n=>n&&Number.isFinite(n.at)&&typeof n.asked==='string'&&typeof n.said==='string').map(n=>({at:n.at,asked:clip(n.asked,160),said:clip(n.said,240)})).slice(-MAX);
}
// The request before this one and Talby's answer to it. `messages` ends with "that didn't work" itself.
function lastExchange(messages){
  const list=(Array.isArray(messages)?messages:[]).slice(0,-1);
  for(let i=list.length-1;i>=0;i--)if(list[i]?.role==='user'&&!parseProblemAsk(list[i].text)){
    const reply=list.slice(i+1).find(m=>m?.role!=='user');
    return {asked:String(list[i].text||''),said:String(reply?.text||'')};
  }
  return null;
}
function add(list,exchange,now=Date.now()){
  if(!exchange||!exchange.asked.trim())return null;
  const hidden=PRIVATE.test(exchange.asked)||PRIVATE.test(exchange.said);
  return clean([...clean(list),{at:now,asked:hidden?'(left out: it mentions something private)':exchange.asked,said:hidden?'':exchange.said}]);
}
function report(list,{version='',os=''}={}){
  const notes=clean(list);
  return [`Talby ${version} problem report${os?` · Windows ${os}`:''}`,...notes.map((n,i)=>`${i+1}. ${new Date(n.at).toISOString().slice(0,16).replace('T',' ')} UTC\n   I asked: ${n.asked}\n   Talby said: ${n.said||'(nothing)'}`)].join('\n');
}
module.exports={parseProblemAsk,clean,lastExchange,add,report,MAX};
