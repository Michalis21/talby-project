'use strict';

const {actionContract,validateAction,validateActionResult}=require('./action-registry.cjs');
const {isDeepStrictEqual}=require('node:util');

const unavailable=()=>Object.assign(new Error('Extension permissions are not ready.'),{code:'permission-unavailable',notStarted:true});
const effects=new Set(['verified','handoff','partial','unchanged']);
function evidenceFor(action,result){
  if(result.evidence&&effects.has(result.evidence.state)&&typeof result.evidence.method==='string')return result.evidence;
  // Focus, position and split must bring their own native read-back (validateActionResult).
  if(action.type==='desktop-inspect'||action.type==='desktop-read')return {state:'verified',method:'win32-window'};
  if(action.type==='browser-read')return {state:'verified',method:'chrome-current-page'};
  if(['browser-click','browser-type'].includes(action.type))return {state:'handoff',method:'chrome-approved-dispatch'};
  if(action.type==='browser-scroll')return {state:'verified',method:'chrome-scroll-offset'};
  if(result.saved===true||['note','report','export'].includes(action.type))return {state:'verified',method:'file-read-back'};
  if(action.type==='folder-read')return {state:'verified',method:'folder-scoped-read'};
  if(['folder-list','folder-find','folder-connections','timer-list','browser-tabs','desktop-windows'].includes(action.type))return {state:'verified',method:'local-inventory'};
  if(result.kind==='clarify'||action.type==='mic-off')return {state:'unchanged',method:'local-state'};
  return {state:'handoff',method:'adapter-result'};
}

async function executeAction(raw,{signal,scope,taskId,prepare,authorize,checkPermission,dispatch,beforeDispatch,onStage=()=>{}}){
  let stage='validation';
  let action;
  let started=false;
  try{
    action=validateAction(raw);
    const contract=actionContract(action.type);
    signal?.throwIfAborted();
    stage='precondition';
    const prepared=await prepare(action,signal);
    stage='permission';
    onStage({stage:'permission-check',tool:contract.id});
    if(typeof authorize!=='function'||typeof checkPermission!=='function')throw unavailable();
    const planned=Object.freeze(validateAction(prepared.action));
    if(planned.type!==contract.type)throw unavailable();
    const receipt=await authorize(planned,{signal,scope,taskId,target:prepared.target});
    signal?.throwIfAborted();
    action=validateAction(receipt.action);
    if(!isDeepStrictEqual(action,planned))throw unavailable();
    onStage({stage:'authorized',tool:contract.id,reason:receipt.policy});
    stage='precondition';
    prepared.check?.(signal);
    stage='permission';
    checkPermission(action,receipt);
    stage='checkpoint';
    await beforeDispatch?.();
    signal?.throwIfAborted();
    stage='precondition';
    prepared.check?.(signal);
    stage='permission';
    checkPermission(action,receipt);
    stage='execution';
    started=true;
    onStage({stage:'started',tool:contract.id});
    const result=await dispatch(action,signal,prepared,()=>checkPermission(action,receipt));
    stage='verification';
    onStage({stage:'returned',tool:contract.id});
    try{validateActionResult(action.type,result,action);}
    catch{
      throw Object.assign(new Error('Talby could not verify the action result. Check the source before trying it again.'),{
        code:'invalid-result',mayHaveRun:contract.effect!=='read'
      });
    }
    const evidence=evidenceFor(action,result);
    onStage({stage:'result',tool:contract.id,outcome:evidence.state,verification:evidence.method,
      ...(evidence.state==='verified'&&result.preview?{preview:result.preview}:{}),
      ...(evidence.state==='verified'&&result.timerId?{timerId:result.timerId}:{})});
    return {...result,evidence};
  }catch(error){
    if(!started&&error&&typeof error==='object'){
      error.notStarted=true;
    }
    const tool=action?'talby.'+action.type:undefined;
    const reason=failureReason(error,stage,signal);
    onStage({stage:'error',tool,reason,notStarted:error?.notStarted===true,
      outcome:signal?.aborted?'cancelled':error?.mayHaveRun?'uncertain':reason==='permission'?'denied':'failed'});
    throw error;
  }
}

function failureReason(error,stage,signal){
  if(signal?.aborted)return error?.mayHaveRun?'cancelled-uncertain':'cancelled';
  if(error?.code==='PERSISTENCE_UNAVAILABLE')return 'persistence';
  if(error?.code==='app-unavailable')return 'app-unavailable';
  if(['resource-permission','permission-denied'].includes(error?.code))return 'permission';
  if(['app-unverified','not_verified','invalid-result','browser-navigation-unverified'].includes(error?.code))return 'verification';
  if(error?.code==='focus_denied'||error?.needsInput===true)return 'needs-input';
  if(error?.name==='TimeoutError'||error?.code==='ETIMEDOUT')return 'timeout';
  if(['permission','precondition','checkpoint','validation','verification'].includes(stage))return stage;
  if(error?.notStarted===true)return 'not-started';
  return error?.mayHaveRun?'execution-uncertain':'execution';
}

module.exports={executeAction,evidenceFor,failureReason};
