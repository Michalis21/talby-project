'use strict';
// Turns the desktop bridge's completed native read-back into a result that
// carries structured evidence through executeAction. Evidence holds window
// numbers and physical-pixel rectangles only: no titles, app names or content.
const labels={left:'on the left',right:'on the right',center:'in the center',maximize:'maximized'};
const TOLERANCE_PX=2;
const rect=b=>({x:b.x,y:b.y,width:b.width,height:b.height});
const near=(a,b)=>['x','y','width','height'].every(k=>Number.isSafeInteger(a?.[k])&&Number.isSafeInteger(b?.[k])&&Math.abs(a[k]-b[k])<=TOLERANCE_PX);

function unverified(message){
  return Object.assign(new Error(message+' The window action may already have run. Check the window before trying again.'),{code:'not_verified',mayHaveRun:true});
}
// Both rectangles come from the same per-monitor DPI aware helper: the DWM
// extended frame and the monitor work area, in physical pixels.
function placement(result,position){
  if(result?.verified!==true||result.position!==position||!Number.isSafeInteger(result.index))return null;
  if(!near(result.bounds,result.expected))return null;
  return {index:result.index,operation:'position',position,verified:true,expected:rect(result.expected),actual:rect(result.bounds)};
}

function focusResult(result){
  if(result?.verified!==true||result.focused!==true||!Number.isSafeInteger(result.index))throw unverified('Windows did not confirm the focused window.');
  return {message:'Focused window '+result.index+': '+result.title+'.',kind:'desktop',committed:true,commitMessage:'The window focus changed before cancellation completed.',
    evidence:{state:'verified',method:'win32-foreground',checks:{requested:1,confirmed:1,windows:[{index:result.index,operation:'focus',verified:true}]}}};
}

function positionResult(result,position){
  const check=placement(result,position);
  if(!check)throw unverified('The window rectangle does not match the requested '+(labels[position]||'position')+' placement.');
  return {message:'Window '+result.index+' is '+labels[position]+'. The result was verified.',kind:'desktop',committed:true,commitMessage:'The window position changed before cancellation completed.',
    evidence:{state:'verified',method:'win32-geometry',checks:{requested:1,confirmed:1,windows:[check]}}};
}

function splitResult(result){
  const [a,b]=result?.completed||[];
  const first=placement(a,'left'),second=placement(b,'right');
  if(result?.verified!==true||!first||!second||result.completed.length!==2)throw unverified('Talby could not confirm both window positions.');
  return {message:'Window '+first.index+' is on the left; window '+second.index+' is on the right. Both positions were verified.',kind:'desktop',committed:true,commitMessage:'The window layout was already applied before cancellation completed.',
    evidence:{state:'verified',method:'win32-geometry',checks:{requested:2,confirmed:2,windows:[first,second]}}};
}

// The bridge throws after the first window moved and the second did not
// verify. Report the verified half as partial, never as success or failure.
function partialSplitResult(error){
  const right=error?.partial?.pending,first=placement(error?.partial?.completed?.[0],'left');
  if(!first||!Number.isSafeInteger(right)||error?.cancelled)return null;
  const reason=String(error.cause?.message||'Windows did not confirm it.').slice(0,300);
  return {message:'Only part of the layout was confirmed. Window '+first.index+' is on the left and verified. Window '+right+' was not confirmed on the right: '+reason,
    kind:'desktop',committed:true,commitMessage:'Part of the window layout was already applied before cancellation completed.',
    evidence:{state:'partial',method:'win32-geometry',checks:{requested:2,confirmed:1,windows:[first]}}};
}

// The focus, position and split branch of the desktop shell's dispatchLocal.
async function dispatchWindowAction(bridge,intent,signal){
  if(intent.type==='desktop-focus')return focusResult(await bridge.focus(intent.index,signal));
  if(intent.type==='desktop-position')return positionResult(await bridge.position(intent.index,intent.position,signal),intent.position);
  if(intent.type!=='desktop-split')throw new Error('Unsupported window action.');
  try{return splitResult(await bridge.split(intent.left,intent.right,signal));}
  catch(error){const partial=signal?.aborted?null:partialSplitResult(error);if(partial)return partial;throw error;}
}

module.exports={dispatchWindowAction,focusResult,positionResult,splitResult,partialSplitResult,TOLERANCE_PX};
