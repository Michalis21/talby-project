'use strict';
// Append-only JSON-lines recorder for live benchmark runs. The host wires
// mark() to its capture, wake, endpoint, transcript, intent, dispatch, result
// and verification events; the operator adds independent proof afterwards.
const fs=require('node:fs');
const {performance}=require('node:perf_hooks');
const STAGES=['capture_start','wake','endpoint','transcript','intent','dispatch','result','verified'];
class TrialLog{
  constructor(file,session){this.file=file;this.session=session;this.#write({type:'session',...session});}
  #write(record){fs.appendFileSync(this.file,JSON.stringify(record)+'\n');}
  now(){return +(performance.timeOrigin+performance.now()).toFixed(1);}
  start(trialId,fields={}){const trial={type:'trial',sessionId:this.session.sessionId,trialId,stages:{},...fields};this.current=trial;this.mark('capture_start');return trial;}
  mark(stage,at=this.now()){if(!STAGES.includes(stage))throw new Error('Unknown stage '+stage);if(!this.current)throw new Error('No active trial.');this.current.stages[stage]=at;}
  finish(fields={}){const trial={...this.current,...fields};this.current=null;this.#write(trial);return trial;}
  falseActivation(details={}){this.#write({type:'false-activation',sessionId:this.session.sessionId,at:this.now(),...details});}
}
module.exports={TrialLog,STAGES};
