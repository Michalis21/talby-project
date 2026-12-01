'use strict';
const allowed=new Set(['status','inference','input','capture-started','capture-resumed','wake','processing','transcript','review','empty','capture-error','error','protocol-invalid']);
const reasons=new Set(['language-conflict','repetition','background-speech','alignment-unavailable','followup-timeout','command-timeout','no-speech','awaiting-command','audio_overflow','recognition','busy','model-memory','model-unavailable','microphone','permission','dependencies']);
class VoiceHealth {
  constructor({now=Date.now,limit=64}={}){if(!Number.isInteger(limit)||limit<1||limit>128)throw new Error('Invalid diagnostic limit.');this.now=now;this.limit=limit;this.started=now();this.events=[];this.counts={};this.engine=null;this.input=null;}
  observe(event){
    if(!event||!allowed.has(event.type))return;
    const item={at:this.now(),type:event.type};this.counts[event.type]=Math.min(1000000,(this.counts[event.type]||0)+1);
    if(event.type==='status'&&['off','starting','ready','reconnecting','error'].includes(event.state))item.state=event.state;
    const reason=event.review_reason||event.reason||event.code;if(reasons.has(reason))item.reason=reason;
    if(event.type==='error')item.recoverable=event.recoverable===true;
    if(event.type==='inference')this.engine={device:event.device==='cuda'?'cuda':'cpu',quality:event.quality==='enhanced'&&event.device==='cuda'?'enhanced':'standard',...(typeof event.standardModelResident==='boolean'?{standardModelResident:event.standardModelResident}:{})};
    if(event.type==='input')this.input={hostApi:event.host_api==='wasapi'?'wasapi':'default',category:event.category==='speech'?'speech':'default',sampleRate:Number.isInteger(event.sample_rate)&&event.sample_rate>=8000&&event.sample_rate<=192000?event.sample_rate:null,effectsVerified:false,fallback:event.fallback===true};
    if(event.type==='processing'&&Number.isFinite(event.audio_seconds))item.audioSeconds=Math.max(0,Math.min(120,event.audio_seconds));
    this.events.push(item);if(this.events.length>this.limit)this.events.shift();
  }
  snapshot(){return {schema:1,startedAt:this.started,collectedAt:this.now(),counts:{...this.counts},engine:this.engine?{...this.engine}:null,input:this.input?{...this.input}:null,recent:this.events.map(item=>({...item}))};}
}
module.exports={VoiceHealth};
