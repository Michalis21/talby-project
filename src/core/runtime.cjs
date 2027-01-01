'use strict';
const {EventEmitter}=require('node:events');
const {randomUUID}=require('node:crypto');
const {plainError}=require('./plain-errors.cjs');
const kinds=new Set(['task','plan','ai','help','clarify','preference','calculation',...require('../ui/commands.json').map(c=>c.id)]);
const statusFor={thinking:'running',executing:'running',waiting:'waiting',success:'completed',error:'failed',idle:'cancelled'};
const proofStates=new Set(['verified','handoff','partial','unchanged']);
class TaskRuntime extends EventEmitter {
  #task=null;#sequence=0;
  constructor({now=Date.now}={}){super();this.now=now;this.state='idle';this.controller=null;this.message='Ready when you are';}
  taskSnapshot(context){if(!this.#task||context&&(context.scope!==this.#task.scope||context.conversationId!==this.#task.conversationId))return null;const {scope,conversationId,...task}=this.#task;return {...task,step:task.step?{...task.step}:null,actions:task.actions.map(action=>({...action,...(action.preview?{preview:{...action.preview}}:{})}))};}
  #event(event){this.#task.sequence=++this.#sequence;this.#task.event=event;this.#task.updatedAt=this.now();this.emit('task',this.taskSnapshot());}
  clearTask(){if(!this.#task)return;this.#task.status='dismissed';this.#event('dismissed');this.#task=null;}
  set(state,message){if(state==='error')message=plainError(message);this.state=state;this.message=message;if(this.#task&&(this.controller||this.#task.status==='waiting')&&statusFor[state]){this.#task.status=statusFor[state];this.#task.message=typeof message==='string'?message.slice(0,320):'';this.#event(({waiting:'awaiting-input',success:'completed',error:'failed',idle:'cancelled'})[state]||'state');}this.emit('state',{state,message});}
  step(current,total,completed=false){if(!this.controller||!this.#task||!Number.isSafeInteger(current)||!Number.isSafeInteger(total)||current<1||total<current||total>6)throw new Error('Invalid task step.');this.#task.step={current,total,completed:completed?current:current-1};this.#event(completed?'step-completed':'step-started');this.emit('state',{state:this.state,message:this.message});}
  actionStage(index,{stage,target,outcome,verification,reason,notStarted,preview,timerId}){
    const action=this.#task?.actions[index];
    if(!this.controller||!action)return;
    if(stage==='target'){
      if(typeof target!=='string'||!target.trim()||target===action.target)return;
      action.target=target.slice(0,160);
    }else if(stage==='permission-check'){action.execution='checking';}
    else if(stage==='authorized'){action.execution='ready';}
    else if(stage==='started'){action.execution='running';}
    else if(stage==='returned'){action.execution='ran';action.proof='checking';}
    else if(stage==='result'){
      action.execution='ran';
      action.proof=proofStates.has(outcome)?outcome:'pending';
      action.method=typeof verification==='string'?verification:'';
      if(action.proof==='verified'&&preview)action.preview={...preview};
      if(action.proof==='verified'&&timerId)action.timerId=timerId;
    }else if(stage==='error'&&!proofStates.has(action.proof)){
      const uncertain=outcome==='uncertain';
      action.execution=notStarted||outcome==='denied'?'not-run':uncertain?(action.execution==='ran'?'ran':'uncertain'):'stopped';
      action.proof=reason==='needs-input'?'input-needed':uncertain?'unconfirmed':'pending';
    }else return;
    this.#event('action-stage');
    this.emit('state',{state:this.state,message:this.message});
  }
  async run(work,{kind='task',taskId=randomUUID(),scope=null,conversationId=null,actions=[]}={}){
    if(this.controller) throw new Error('A task is already running. Cancel it before starting another.');
    if(!kinds.has(kind)||typeof taskId!=='string'||!/^[a-f0-9-]{36}$/i.test(taskId))throw new Error('Invalid task identity.');
    const controller=new AbortController();this.controller=controller;
    const rows=actions.map(({title,target,risk,earlier})=>({
      title,target,risk,execution:earlier?'ran':'planned',proof:proofStates.has(earlier?.state)?earlier.state:earlier?'recorded':'pending',
      method:earlier?.method||''
    }));
    this.#task={version:1,taskId,sequence:0,status:'accepted',event:'started',kind,message:'Starting your task',createdAt:this.now(),updatedAt:this.now(),step:null,actions:rows,scope,conversationId};this.#event('started');
    try {
      this.set(rows.length?'executing':'thinking',rows.length?'Checking the action plan…':'Thinking it through…');
      const result=await work(controller.signal);
      if(controller.signal.aborted&&result?.committed===true){this.set('success',result.message+' '+(result.commitMessage||'The file was saved before cancellation completed.'));return {...result,cancelledAfterCommit:true};}
      controller.signal.throwIfAborted();
      // Completing the planner loop is different from completing the user's task.
      const outcome=result.actionOutcome;
      const waiting=result.awaitingClarification||['approval','question','paused','waiting','words','unproven'].includes(outcome);
      const state=waiting?'waiting':outcome&&!['done','answered'].includes(outcome)?'error':'success';
      this.set(state,result.message||(state==='success'?'Done':'Please check the task.'));
      return result;
    }
    catch(e){if(controller.signal.aborted){const uncertain=e?.mayHaveRun===true,error=Object.assign(new Error(uncertain?e.message:'Task cancelled.'),{cancelled:true,...(uncertain?{mayHaveRun:true}:{})});this.set('idle',uncertain?error.message:'Cancelled');throw error;}this.set(e.needsInput===true?'waiting':'error',e.message);throw e;}
    finally{if(this.controller===controller)this.controller=null;this.emit('settled');}
  }
  cancel(){this.controller?.abort();this.set('idle','Cancelled');}
}
const pillModes=new Set(['idle','listening','thinking','responding','working','approval','error','review']);
// Text-only answers stay within 160px (the renderer enforces it); a glance card may need up to 232px.
const PILL_MAX_WIDTH=364,PILL_MAX_HEIGHT=232;
function pillView(value){
  if(!value||typeof value!=='object'||Array.isArray(value)||!pillModes.has(value.mode)||!Number.isFinite(value.width)||!Number.isFinite(value.height))throw new Error('Invalid pill layout.');
  return {mode:value.mode,width:Math.round(Math.min(PILL_MAX_WIDTH,Math.max(92,value.width))),height:Math.round(Math.min(PILL_MAX_HEIGHT,Math.max(44,value.height)))};
}
function pillBounds(display,view={mode:'idle',width:92,height:44}){
  // Electron work areas are already in device independent pixels. Reapplying
  // scaleFactor would move or clip the overlay on mixed DPI displays.
  const b=display.workArea,layout=pillView(view);
  const width=Math.max(1,Math.min(layout.width,b.width-24)),height=Math.max(1,Math.min(layout.height,b.height-24));
  return {width,height,x:Math.round(b.x+(b.width-width)/2),y:b.y+Math.min(12,Math.max(0,b.height-height))};
}
// The dashboard never asks for more than the screen has: at 150% scaling a 1366 by 768 laptop leaves about 911 by 470.
function dashboardSize(workArea){
  const width=Math.min(1320,workArea.width-40),height=Math.min(900,workArea.height-40);
  return {width,height,minWidth:Math.min(720,width),minHeight:Math.min(560,height)};
}
module.exports={TaskRuntime,dashboardSize,pillBounds,pillView,PILL_MAX_WIDTH,PILL_MAX_HEIGHT};
