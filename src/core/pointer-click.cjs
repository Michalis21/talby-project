'use strict';
// "Right click here", "double click this", "click where I'm pointing" (CAT-A327): the mouse shows the place, the voice does the rest.
// The spot is read first: a password field, Talby itself or a control that can't be taken back is never pressed this way.
const {riskyName}=require('./risky-click.cjs');
const SPOT="(?:right )?(?:here|there|where (?:i'm|i am|im) pointing|where (?:the|my) (?:mouse|pointer|cursor) is|(?:under|at) (?:the|my) (?:mouse|pointer|cursor))",ONLY='(?:this|that|it)';
function parsePointerClick(s){
  let m=s.match(new RegExp(`^(right|double)[ -]?(?:click|tap)(?: on)?(?: (?:${SPOT}|${ONLY}))?$`));
  if(m)return {type:'click',name:'the pointer',at:'pointer',how:m[1]};
  m=s.match(new RegExp(`^(?:click|tap)(?: on)? ${SPOT}$`));
  return m?{type:'click',name:'the pointer',at:'pointer'}:null;
}
const refuse=message=>Object.assign(new Error(message),{notStarted:true});
async function clickPointer(intent,{point,bridge,talbyPid,label=app=>app,signal}){
  const window=await bridge.foregroundWindow({signal}),app=label(window.app)||'the app in front',spot={...point,handle:window.handle};
  let seen;
  try{seen=await bridge.lookPoint(spot,{talbyPid,signal});}
  catch(error){throw refuse(/covering that spot/.test(error.message)?`The mouse isn’t over ${app}, the window in front. Click into the window you mean first, then say it again.`:error.message);}
  const {name}=seen,named=/^(?:Button|Hyperlink|MenuItem|SplitButton)$/.test(seen.kind);
  if(intent.how!=='right'){
    if(riskyName(name))throw refuse(`“${name}” can’t be taken back once it’s pressed, so I haven’t clicked it. Say “click ${name}” if you want it, and I’ll ask once more.`);
    if(named&&!name)throw refuse('This button doesn’t tell Windows what it does, so I left it alone. Click it yourself, or say “right click here”.');
  }
  signal?.throwIfAborted();
  await bridge.clickPoint({...spot,how:intent.how},{talbyPid,signal});
  const did=intent.how==='right'?'Right-clicked':intent.how==='double'?'Double-clicked':'Clicked';
  return {message:`${did} ${named&&name?`“${name}”`:'where the mouse is'} in ${app}.`,kind:'window',evidence:{state:'handoff',method:'send-input'}};
}
module.exports={parsePointerClick,clickPointer};
