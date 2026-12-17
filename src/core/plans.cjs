'use strict';
const {parseIntent,parseAppList,durationNumbers,durationFragment,normalize}=require('./intent.cjs');
const {parseSpotifyFollowup}=require('./spotify-command.cjs');
const {validateAction}=require('./action-registry.cjs');
const {normalizeRequest,explicitAction}=require('./command-request.cjs');
function analyticsWorkflowGap(text){
  if(typeof text!=='string')return null;
  const request=text.replace(/^hey[ ,]+talby[ ,.:-]+/i,'').trim();
  if(!/^(?:divide|split|keep|open|analy[sz]e|compare|prepare|create|export)\b/i.test(request))return null;
  if(/\b(?:csv|tsv)\b/i.test(request))return null;
  if(!/\b(?:google analytics|ga4)\b/i.test(request)||!/\b(?:analy[sz]e|compare|collect|retrieve|report)\b/i.test(request))return null;
  return 'This workflow needs a Google Analytics data connection. Talby can work with a local CSV export and create a PDF from it. Analytics retrieval and email delivery are unavailable in this build. No workflow steps ran.';
}
// Split only outside quoted data. "And also" is a connector, not part of the next verb.
function clauses(text,explicitSequence=false){
  const parts=[];let start=0,quote='';
  const connectors=explicitSequence?/"|“|”|\s+(?:and\s+then|και\s+μετ[άα])\s+/gi:
    /"|“|”|,\s+(?:and\s+then\s+|then\s+|and\s+)?(?=(?:open|launch|start|type|press|set|play|search|turn|mute|unmute|take|save|close|show|remind|snap|put|minimi[sz]e|maximi[sz]e|pause|resume|lock|switch|copy|paste|cut|select|undo|redo|go|bookmark|scroll|click|zoom|refresh|reload|print|find|read|write)\b)|\s+(?:and\s+then|and\s+also|then|and|και\s+μετά|και\s+μετα|και)\s+/gi;
  for(const match of text.matchAll(connectors)){
    const token=match[0];
    if(token==='"'||token==='“'||token==='”'){
      if(token==='"'){
        let index=match.index,escaped=false;
        while(index>0&&text[--index]==='\\')escaped=!escaped;
        if(!escaped&&quote!=='curly')quote=quote?'':'straight';
      }else if(token==='“'&&!quote)quote='curly';
      else if(token==='”'&&quote==='curly')quote='';
    }else if(!quote){
      parts.push(text.slice(start,match.index).replace(/[,;]\s*$/,'').trim());
      start=match.index+token.length;
    }
  }
  if(quote)return [text];
  parts.push(text.slice(start).trim());
  return parts;
}
function inspectLocalPlan(text,whole=parseIntent(text)){
  if(typeof text!=='string'||text.length>8000)parseIntent(text);
  if(whole.type==='desktop-split'||whole.clarification?.kind==='desktop-split'||
     whole.type.startsWith('browser-')||whole.type==='timer'&&whole.label||['briefing','plan-ask','document-ask','app-search','speak','deliverable','schedule','workstreams'].includes(whole.type)||whole.source==='workstreams'||whole.type==='research'&&whole.mode==='report'||whole.type==='files'&&whole.op==='newfile'&&whole.text)return null;
  const literal=whole.type==='spotify-find'||whole.type==='search'||whole.type.startsWith('folder-');
  const request=normalizeRequest(text);
  const appList=parseAppList(request);
  if(appList)return {steps:appList.map(validateAction)};
  // Rejoin a fraction split off its duration: "an hour | a half" -> "an hour and a half".
  const parts=clauses(request,literal).reduce((list,part)=>{
    const unit=/(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|δευτερ\p{L}+|λεπτ\p{L}+|[ωώ]ρ\p{L}+)$/iu;
    if(list.length&&unit.test(list.at(-1))&&/^(?:a half|a quarter|μισ[ηήοό])$/iu.test(part))list[list.length-1]+=(/^μ/iu.test(part)?' και ':' and ')+part;
    else list.push(part);
    return list;
  },[]);
  // "Take a screenshot and save it to my desktop" is one capture with a destination,
  // and "… and save it" adds nothing: Talby always saves the capture.
  for(let i=parts.length-1;i>0;i--){
    if(!/^(?:save|put|drop|keep) (?:it|that|them|the (?:screen ?shot|picture|capture))\b/i.test(parts[i]))continue;
    const joined=parts[i-1]+' and '+parts[i];
    if(parseIntent(parts[i-1]).type==='screenshot'&&parseIntent(joined).type==='screenshot')parts.splice(i-1,2,joined);
  }
  // Typed text keeps its own "and": "type salt and pepper and press enter" types "salt and pepper",
  // then presses Enter. Everything after "type" belongs to the text, except a final key press.
  const typeAt=parts.findIndex(part=>/^(?:type|type out|write out)\s/i.test(part));
  if(typeAt>=0&&typeAt<parts.length-1){
    const tail=parts.slice(typeAt+1),lastIsKey=parseIntent(tail.at(-1)).type==='keys'&&!/^(?:type|write out)\s/i.test(tail.at(-1));
    // "Type hello, press enter, type world": an explicit comma or "then" before a real command ends the typed text.
    const esc=t=>t.slice(0,24).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const explicit=part=>new RegExp('(?:,\\s*(?:and\\s+(?:then\\s+)?)?|\\bthen|\\band then)\\s*'+esc(part),'i').test(request);
    const split=tail.findIndex(part=>explicit(part)&&parseIntent(part).type!=='ai'&&(/^(?:type|write out)\s/i.test(part)||parseIntent(part).type!=='keys'||parseIntent(part).text===undefined));
    if(split>=0){const joined=[parts[typeAt],...tail.slice(0,split)].join(' and ');parts.splice(typeAt,parts.length-typeAt,joined,...tail.slice(split));}
    else{
      const joined=[parts[typeAt],...(lastIsKey?tail.slice(0,-1):tail)].join(' and ');
      parts.splice(typeAt,parts.length-typeAt,joined,...(lastIsKey?[tail.at(-1)]:[]));}
  }
  if(parts.length<2||parts.some(part=>!part))return null;
  // “A timer for an hour and 30 minutes” is one duration, not two steps.
  if(whole.type==='timer'&&parts.slice(1).every(part=>durationFragment.test(durationNumbers(normalize(part).replace(/[.!?]+$/,'')))))return null;
  // Only a quoted note gives a reliable boundary between literal note text
  // and a separately spoken or typed action.
  if(whole.type==='note'){
    const first=parseIntent(parts[0]);
    if(first.type!=='note'||!/^"(?:[^"\\]|\\.)*"$|^“[^”]*”$/u.test(first.text))return null;
  }
  let steps=parts.map(part=>parseIntent(part));
  if(literal&&(steps[0].type!==whole.type||
    !steps.slice(1).some((step,index)=>step.type!=='ai'||explicitAction(parts[index+1]))))return null;
  if(steps[0].type==='ai'&&!explicitAction(parts[0]))return null;
  for(let index=1;index<steps.length;index++){
    if(steps[index].type!=='ai'&&steps[index].type!=='search')continue;
    const prior=steps[index-1];
    if(prior.type==='app'&&prior.target==='spotify'||prior.type==='spotify-media'||prior.type==='spotify-find'){
      steps[index]=parseSpotifyFollowup(parts[index])||steps[index];
    }
  }
  if(steps.length>6)throw new Error('Split your request into at most six local actions.');
  // A numeric compound duration ("one hour and twenty minutes") is one action.
  // So is a fraction ("an hour and a half", "δύο ώρες και μισή"), and a timer
  // whose length needs a question stays one question rather than a workflow.
  const timerQuestion=whole.type==='clarify'&&whole.clarification?.kind==='timer';
  if((whole.type==='timer'||timerQuestion)&&steps.slice(1).every((step,index)=>step.type==='ai'&&
    !explicitAction(parts[index+1])&&(timerQuestion||
    /^(?:[\p{L}\d.,-]+\s+){1,4}(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|δευτερ\p{L}+|λεπτ\p{L}+|[ωώ]ρ\p{L}+)[.!?;]?$/iu.test(parts[index+1])||
    /^(?:a half|half|a quarter|μισ[ηήοό])[.!?;]?$/iu.test(parts[index+1]))))return null;
  // A teaching request must wait for the user rather than dispatch later clauses.
  const teaching=steps.findIndex(s=>s.type==='numbers'&&['guide','advance','previous','find','tour'].includes(s.op));
  if(teaching>=0&&steps.length>1)return {failedStep:teaching+1,reason:'interactive-guide'};
  let firstUnsupported=-1;
  const validated=steps.map((step,index)=>{
    try{return validateAction(step);}
    catch(error){if(firstUnsupported<0)firstUnsupported=index;return null;}
  });
  if(firstUnsupported<0){
    const firstWebsite=validated.findIndex(step=>step.type==='website'||step.type==='search'||step.type==='browser-capture'&&step.url);
    const firstDependent=firstWebsite<0?-1:validated.findIndex((step,index)=>index>firstWebsite&&step.type.startsWith('browser-')&&
      step.type!=='browser-tabs'&&!(step.type==='browser-capture'&&step.url));
    if(firstDependent>=0)return {failedStep:firstDependent+1,reason:'share-browser-after-handoff'};
    return {steps:validated};
  }
  if(validated.some(Boolean)||steps.some(step=>step.clarification?.kind==='open'))return {failedStep:firstUnsupported+1};
  return null;
}
function parseLocalPlan(text){return inspectLocalPlan(text)?.steps||null;}
async function runPlan(steps,execute,signal,preflight,checkpoint={}){
  if(!Array.isArray(steps)||!steps.length||steps.length>6)throw new Error('A plan needs between one and six actions.');
  const validated=steps.map(validateAction),completed=[...(checkpoint.completed||[])],start=completed.length;
  if(start>=validated.length||completed.some((item,index)=>item.step!==index+1))throw new Error('Invalid workflow checkpoint.');
  if(validated.slice(start,-1).some(step=>step.type==='mic-off'))throw new Error('Put “Turn off the microphone” last so the workflow can finish.');
  const prepared=[];
  if(preflight)for(let i=start;i<validated.length;i++){
    signal?.throwIfAborted();
    try{prepared[i]=await preflight(validated[i],signal,i);}
    catch(error){
      signal?.throwIfAborted();
      return {completed,failedStep:i+1,error:error.message,preflightFailed:true,needsInput:error.needsInput===true};
    }
  }
  for(let i=start;i<validated.length;i++){
    let result,started=false;
    try{
      signal?.throwIfAborted();
      const mark=async()=>{
        if(started)throw new Error('This workflow step was already dispatched.');
        await checkpoint.before?.(i);
        started=true;
      };
      if(!checkpoint.prepareDispatch)await mark();
      result=await execute(validated[i],signal,i,prepared[i],mark);
      if(checkpoint.before&&!started)throw Object.assign(new Error('The workflow did not record its dispatch boundary.'),{mayHaveRun:true});
    }catch(error){
      if(started&&error.notStarted===true&&checkpoint.release){
        try{await checkpoint.release(i);}catch{}
      }
      if(signal?.aborted&&!completed.length&&error.mayHaveRun!==true)throw error;
      return {completed,failedStep:i+1,error:error.message,...(signal?.aborted?{cancelled:true}:{}),
        ...(error.needsInput===true?{needsInput:true}:{}),...(error.mayHaveRun===true?{mayHaveRun:true}:{})};
    }
    try{await checkpoint.after?.(i,result);}
    catch(error){
      if(!checkpoint.prepareDispatch)throw error;
      return {completed:[...completed,{step:i+1,result}],failedStep:i+1,error:error.message,checkpointFailed:true,mayHaveRun:true};
    }
    completed.push({step:i+1,result});
    if(result?.evidence?.state==='partial'&&validated[i].type.startsWith('desktop-')&&i+1<validated.length)
      return {completed,failedStep:i+2,error:`Step ${i+1} only partly completed, so Talby did not continue. Check the windows first`};
    if(signal?.aborted){
      if(i+1===validated.length)return {completed,failedStep:null,cancelledAfterLast:true};
      return {completed,failedStep:i+2,error:'Cancelled before this step started.',cancelled:true};
    }
    if(i+1<validated.length&&checkpoint.shouldPause?.())return {completed,failedStep:null,paused:true};
  }
  return {completed,failedStep:null};
}
module.exports={parseLocalPlan,inspectLocalPlan,runPlan,analyticsWorkflowGap};
