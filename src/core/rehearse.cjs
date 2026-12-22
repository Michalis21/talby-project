'use strict';
// "Rehearse" (CAT-A274, signature): "Rehearse: open Spotify and set a timer for 25 minutes" shows exactly what Talby would do,
// step by step, with what it touches and whether it can be undone, and runs NOTHING. Say "Go ahead" and it runs that same request.
// Skydive pauses at send/delete after it has started; Talby lets you read the whole plan first, for any request.
const fold=t=>String(t||'').replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();
function parseRehearse(text){
  const t=fold(text).replace(/^(?:hey |ok |okay )?(?:talby|tolby)[,!]?\s*/i,'');
  let m=t.match(/^(?:rehearse|dry[ -]?run)\s*[:,-]?\s+(.{3,300})$/i)
    ||t.match(/^what would (?:you do|happen) (?:if i (?:said|asked(?: you)?(?: to)?)|for|if i told you to)\s*[:,-]?\s*(.{3,300})$/i)
    ||t.match(/^(?:show me|tell me) what you(?:'d| would) do (?:for|if i said)\s*[:,-]?\s*(.{3,300})$/i);
  if(!m)return null;
  const request=m[1].replace(/^["“']|["”'?.!]+$/g,'').trim();
  return request.length>=3?{type:'help',topic:'rehearse',request}:null;
}
const isGoAhead=text=>/^(?:go ahead|do it|run it|yes,? (?:do|run) it|yes go ahead|ok go|okay go|ναι)[.!]?$/i.test(fold(text).replace(/^(?:hey |ok |okay )?(?:talby|tolby)[,!]?\s*/i,'').trim());
// interpret: text => intent; review: action => {target,data,reversibility}. Pure apart from those two.
function buildRehearsal(request,{interpret,review}){
  let intent;try{intent=interpret(request);}catch(e){return {ok:false,message:'I could not read that request, so there is nothing to rehearse.'};}
  const steps=intent?.type==='plan'?intent.steps:intent&&!['ai','clarify','help','blocked','cancel','calculation'].includes(intent.type)?[intent]:[];
  if(!steps.length){
    const why=intent?.type==='ai'?'That one is a question for the AI rather than an action, so there are no steps to rehearse.':intent?.type==='clarify'?'I would ask you a question first: '+String(intent.message||'').slice(0,140):'That is not an action Talby performs, so there is nothing to rehearse.';
    return {ok:false,message:why};
  }
  const lines=steps.slice(0,6).map((s,i)=>{let r;try{r=review(s);}catch{r=null;}
    return r?`${i+1}. ${r.operation}: ${String(r.data).replace(/\.$/,'')}. Touches: ${r.target}. ${r.reversibility}`:`${i+1}. ${s.type}`;});
  return {ok:true,steps:steps.length,message:`Rehearsal for “${request}” (nothing has run):\n${lines.join('\n')}\n\nSay “Go ahead” to run exactly this, or ignore it and nothing happens.`};
}
module.exports={parseRehearse,isGoAhead,buildRehearsal};
