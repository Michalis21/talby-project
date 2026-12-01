'use strict';

const {describeActions}=require('./action-registry.cjs');
const {localTextModel}=require('./request-routing.cjs');

const tools=new Set(describeActions().map(tool=>tool.id));
const categories=new Set(['conversation','summarization','reasoning','research','coding','planning','workflow','clarification',
  'unsupported-action','control','consequential-action',...describeActions().map(tool=>tool.extension)]);
const stages=new Set(['planned','permission-check','authorized','started','result','error','escalation','finished','speech']);
const receipts=new Set(['existing','allow','ask','blocked','validated-local-action','validated-local-plan','local-control','missing-input',
  'unsupported-action','incomplete-workflow','integration-unavailable','research-unavailable','reasoning-unavailable','on-device-text',
  'cloud-plan-available','provider-selected','provider-fallback','local-fallback','permission','precondition','app-unavailable','persistence','timeout','checkpoint','validation',
  'verification','needs-input','not-started','execution-uncertain','execution','cancelled','cancelled-uncertain','provider-failure',
  'provider-unavailable','provider-budget','voice-ready','voice-review','voice-empty','voice-error']);
const models=new Set([localTextModel.identifier,'cloud-text','cloud-advanced','local-speech-enhanced','local-speech-standard']);
const providers=new Set(['openai','anthropic','google','deepseek','moonshot','xai','mistral','qwen']);
const outcomes=new Set(['verified','handoff','partial','unchanged','answered','failed','completed','uncertain','cancelled','waiting','abandoned','denied']);
const checks=new Set(['win32-window','spotify-session','spotify-uri','browser-url-handoff','timer-read-back','local-state','chrome-current-page','chrome-page-load',
  'chrome-approved-dispatch','chrome-scroll-offset','file-read-back','folder-scoped-read','local-inventory','adapter-result']);
const requirements=new Set(['text','webSearch','local-executor',...describeActions().flatMap(tool=>tool.scopes)]);
const routes=new Set(['local','workflow','clarification','blocked','control','answer','speech']);
const inputs=new Set(['text','voice','shortcut']);
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const retainMs=7*86400000;
const maxEvents=144;

const allowedList=(value,allowed,max=12)=>Array.isArray(value)?[...new Set(value.filter(item=>allowed.has(item)))].slice(0,max):[];
function cleanEvent(input){
  if(!input||!Number.isSafeInteger(input.at)||input.at<0||!stages.has(input.stage))return null;
  const event={at:input.at,stage:input.stage};
  for(const [key,options] of [['tool',tools],['category',categories],['route',routes],['reason',receipts],['model',models],
    ['outcome',outcomes],['verification',checks],['source',inputs]]){
    if(options.has(input[key]))event[key]=input[key];
  }
  if(typeof input.taskId==='string'&&uuid.test(input.taskId))event.taskId=input.taskId;
  if(input.stage==='result'&&providers.has(input.provider)&&typeof input.model==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,99}$/.test(input.model)){
    event.provider=input.provider;event.model=input.model;
  }
  if(Number.isFinite(input.elapsedMs)&&input.elapsedMs>=0)event.elapsedMs=Math.min(600000,Math.round(input.elapsedMs));
  if(input.stage==='planned'){
    event.required=allowedList(input.required,requirements);
    event.available=allowedList(input.available,tools,tools.size);
  }
  return event;
}

class ActionDiagnostics {
  constructor(vault,{now=Date.now}={}){
    this.vault=vault;this.now=now;this.events=[];this.queue=Promise.resolve();this.available=true;this.dirty=false;this.writing=false;
  }

  async load(){
    try{
      const saved=await this.vault?.load();
      if(!saved)return;
      if(saved.schema!==1||!Array.isArray(saved.events)||saved.events.length>maxEvents)throw new Error('Invalid action diagnostics.');
      const now=this.now();
      this.events=saved.events.map(cleanEvent).filter(item=>item&&now-item.at<=retainMs&&item.at<=now+60000).slice(-maxEvents);
      // Recovered traces never grant permission to resume an action.
      const last=new Map();
      for(const row of this.events)if(row.taskId)last.set(row.taskId,row);
      for(const [taskId,row] of last)if(row.stage!=='finished')this.record(taskId,{stage:'finished',outcome:'abandoned'});
    }catch{this.available=false;}
  }

  record(taskId,data){
    const now=this.now(),event=cleanEvent({...data,taskId,at:now});
    if(!event)return;
    this.events=this.events.filter(row=>now-row.at<=retainMs);
    this.events.push(event);
    this.events=this.events.slice(-maxEvents);
    if(!this.vault||!this.available)return;
    this.dirty=true;
    if(this.writing)return;
    this.writing=true;
    this.queue=this.queue.then(async()=>{
      while(this.dirty){
        this.dirty=false;
        await this.vault.save({schema:1,events:this.events});
      }
    }).catch(()=>{this.available=false;}).finally(()=>{this.writing=false;});
  }

  snapshot(){
    const now=this.now();
    return {schema:1,persistent:!!this.vault&&this.available,retentionDays:7,
      recent:this.events.filter(item=>now-item.at<=retainMs).map(item=>cleanEvent(item))};
  }

  flush(){return this.queue;}
}
module.exports={ActionDiagnostics};
