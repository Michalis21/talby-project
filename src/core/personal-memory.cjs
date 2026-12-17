'use strict';
const crypto=require('node:crypto');
const onboarding=require('./onboarding.cjs');
const {normalize,parseIntent,validatePlanStep}=require('./intent.cjs');
const {parseLocalPlan}=require('./plans.cjs');
const DAY=86400000,RETENTION=30*DAY;
const OPTIONS={responseLength:['concise','balanced','detailed'],language:['auto','el','en']};
const copy=value=>structuredClone(value);
function scopeId(scope){if(typeof scope!=='string'||!scope||scope.length>1000)throw new Error('Personal memory needs a verified profile.');return crypto.createHash('sha256').update(scope).digest('hex');}
function alias(text){return normalize(text).replace(/^hey[,\s]+talby[,\s]*/,'').replace(/[.!?]+$/,'').trim();}
function safeSteps(steps){
  if(!Array.isArray(steps)||!steps.length||steps.length>6)throw new Error('A Quicker Action needs one to six supported actions.');
  return steps.map(step=>{const s=validatePlanStep(step);if(!['app','website','timer'].includes(s.type)||s.label)throw new Error('Quicker Actions currently support apps, websites and timers. File writing and other consequential actions need their own permissions.');return s;});
}
function compile(commands){if(typeof commands!=='string'||commands.length>1000)throw new Error('Describe up to six short local actions.');return safeSteps(parseLocalPlan(commands)||[parseIntent(commands)]);}
function validName(name){if(typeof name!=='string'||name.trim().length<3||name.trim().length>60)throw new Error('Choose a phrase between 3 and 60 characters.');const intent=parseIntent(name);if(intent.type!=='ai'&&!(intent.type==='clarify'&&/^start my\s/.test(alias(name))))throw new Error('Choose a personal phrase that does not replace a built-in command, such as “My focus time”.');return name.trim();}
function signature(steps){return crypto.createHash('sha256').update(JSON.stringify(safeSteps(steps))).digest('hex').slice(0,24);}
function preferenceCommand(text){
  const s=alias(text);let match=s.match(/^(?:remember (?:that )?i prefer|να θυμασαι οτι προτιμω) (short|concise|balanced|detailed|συντομες|αναλυτικες) (?:answers|απαντησεις)$/);
  if(match)return {key:'responseLength',value:({short:'concise',συντομες:'concise',αναλυτικες:'detailed'})[match[1]]||match[1]};
  match=s.match(/^remember (?:that )?i prefer answers in (greek|english)$/);if(match)return {key:'language',value:match[1]==='greek'?'el':'en'};
  return null;
}
const transfer=require('./memory-transfer.cjs');const MAX_FACTS=80;
function fresh(id){return {schema:1,scope:id,enabled:false,preferences:{responseLength:'concise',language:'auto'},changes:[],shortcuts:[],events:[],rejected:[]};}
function validate(data,id){
  if(data?.onboarding)onboarding.validate(data.onboarding);
  if(!data||data.schema!==1||data.scope!==id||typeof data.enabled!=='boolean'||!Array.isArray(data.shortcuts)||!Array.isArray(data.events)||!Array.isArray(data.changes)||!Array.isArray(data.rejected))throw new Error('Personal memory could not be verified. The existing file was preserved.');
  for(const [key,values] of Object.entries(OPTIONS))if(!values.includes(data.preferences?.[key]))throw new Error('Invalid personal preference.');
  if(data.shortcuts.length>20||data.events.length>120||data.changes.length>20)throw new Error('Personal memory exceeds its storage limits.');
  for(const item of data.shortcuts){validName(item.name);safeSteps(item.steps);if(typeof item.id!=='string'||!Number.isInteger(item.version)||!Array.isArray(item.history)||item.history.length>5)throw new Error('Invalid saved Quicker Action.');for(const version of item.history)safeSteps(version.steps);}
  if(data.facts!==undefined){if(!Array.isArray(data.facts)||data.facts.length>MAX_FACTS)throw new Error('Personal memory exceeds its storage limits.');for(const f of data.facts)if(typeof f?.id!=='string'||!transfer.CATEGORIES.includes(f.category)||typeof f.text!=='string'||!f.text||f.text.length>transfer.MAX_FACT||!Number.isFinite(f.at))throw new Error('Invalid saved memory.');}
  for(const event of data.events)if(typeof event.id!=='string'||!Number.isFinite(event.at)||typeof event.session!=='string'||!Number.isFinite(event.durationMs)||!['success','failed','cancelled','answered'].includes(event.outcome))throw new Error('Invalid learning event.');
  return data;
}
class PersonalMemory{
  constructor({load,save,now=Date.now,sessionId=crypto.randomUUID()}){Object.assign(this,{load,save,now,sessionId});this.cache=new Map();this.loading=new Map();this.queues=new Map();}
  async read(scope){const id=scopeId(scope);if(this.cache.has(id))return this.cache.get(id);if(!this.loading.has(id))this.loading.set(id,(async()=>{const stored=await this.load(id),data=stored?validate(stored,id):fresh(id);this.cache.set(id,data);return data;})().finally(()=>this.loading.delete(id)));return this.loading.get(id);}
  async change(scope,operation){const id=scopeId(scope),previous=this.queues.get(id)||Promise.resolve();const result=previous.catch(()=>{}).then(async()=>{const data=copy(await this.read(scope));data.events=data.events.filter(e=>e.at>=this.now()-RETENTION);data.rejected=data.rejected.filter(e=>e.at>=this.now()-90*DAY);const value=operation(data);validate(data,id);await this.save(id,data);this.cache.set(id,data);return value;});this.queues.set(id,result);return result;}
  peek(scope){if(!scope)return {ready:false,message:'Personal memory is waiting for account verification.'};const data=this.cache.get(scopeId(scope));return data?this.view(data):{ready:false,message:'Opening your private memory…'};}
  async snapshot(scope){return this.view(await this.read(scope));}
  view(data){
    const events=data.events.filter(e=>e.at>=this.now()-RETENTION),groups=new Map();
    for(const e of events)if(e.outcome==='success'&&e.steps?.length&&!e.shortcutId){let steps;try{steps=safeSteps(e.steps);}catch{continue;}const key=signature(steps),g=groups.get(key)||{id:key,steps,count:0,sessions:new Set()};g.count++;g.sessions.add(e.session);groups.set(key,g);}
    const known=new Set(data.shortcuts.map(s=>signature(s.steps))),rejected=new Set(data.rejected.filter(r=>r.at>=this.now()-90*DAY).map(r=>r.id));
    const candidates=[...groups.values()].filter(g=>g.count>=3&&g.sessions.size>=2&&!known.has(g.id)&&!rejected.has(g.id)).slice(0,6).map(g=>({id:g.id,steps:copy(g.steps),count:g.count,sessions:g.sessions.size,reason:`Completed ${g.count} times across ${g.sessions.size} app sessions. Suggested only; never runs automatically.`}));
    const shortcuts=data.shortcuts.map(item=>{const runs=events.filter(e=>e.shortcutId===item.id),successes=runs.filter(e=>e.outcome==='success').length;return {...copy(item),runs:runs.length,successes,rank:(successes+1)/(runs.length+2)};}).sort((a,b)=>b.rank-a.rank||b.runs-a.runs);
    const toolRuns=events.filter(e=>e.kind!=='ai');return {ready:true,profileId:data.scope,facts:copy(data.facts||[]),onboarding:copy(data.onboarding||onboarding.initial()),enabled:data.enabled,preferences:{...copy(data.preferences),...(data.onboarding?{interactionStyle:data.onboarding.style,goals:copy(data.onboarding.goals)}:{})},changes:copy(data.changes),shortcuts,candidates,events:copy(events.slice(-20).reverse()),metrics:{recorded:events.length,toolRuns:toolRuns.length,verified:toolRuns.filter(e=>e.outcome==='success').length,failed:events.filter(e=>e.outcome==='failed').length,explicitFeedback:events.filter(e=>e.feedback).length},retentionDays:30};
  }
  transferItem(line){
    const item=transfer.parseLine(line);
    if(item?.commands){validName(item.name);compile(item.commands);}
    return item;
  }
  async reviewTransfer(scope,{profileId,text}){
    if(profileId!==scopeId(scope))throw new Error('Your profile changed. Reopen personal memory.');
    if(typeof text!=='string'||text.length>16000)throw new Error('Paste a reply up to 16,000 characters.');
    const existing=(await this.read(scope)).facts||[];
    const {items,skipped}=transfer.parseReply(text,existing);
    const valid=items.filter(item=>{if(!item.commands)return true;try{validName(item.name);compile(item.commands);return true;}catch{skipped.unsupported++;return false;}});
    return {items:valid,skipped:skipped.sensitive+skipped.duplicate+skipped.unsupported,skippedBy:skipped};
  }
  async saveFact(scope,{category,text}){
    const item=transfer.parseLine(`${category} | ${typeof text==='string'?text:''}`);
    if(!item?.fact)throw new Error(item?.skip?'That looks like private information, so Talby won’t store it.':'Write a short fact, up to 200 characters.');
    await this.change(scope,data=>{data.facts=data.facts||[];if(data.facts.some(f=>transfer.similar(f.text,item.text)))return;if(data.facts.length>=MAX_FACTS)throw new Error('Memory is full. Remove a few saved facts first.');data.facts.push({id:crypto.randomUUID(),category:item.category,text:item.text,at:this.now()});});
  }
  async removeFact(scope,id){await this.change(scope,data=>{data.facts=(data.facts||[]).filter(f=>f.id!==id);});}
  async saveTransfer(scope,{profileId,line,text:edited}){
    if(profileId!==scopeId(scope))throw new Error('Your profile changed. Reopen personal memory.');
    const item=this.transferItem(line);
    if(item?.skip)throw new Error('That looks like private information, so Talby won’t store it.');
    if(!item)throw new Error('This entry is unsupported.');
    if(item.fact)return this.saveFact(scope,{category:item.category,text:edited??item.text});
    if(item.key)return this.setPreference(scope,item.key,item.value);
    return this.saveShortcut(scope,item);
  }
  async setEnabled(scope,value){if(typeof value!=='boolean')throw new Error('Choose whether personal learning is enabled.');await this.change(scope,data=>{data.enabled=value;});}
  async saveOnboarding(scope,value){
    if(value.profileId!==scopeId(scope))throw new Error('The active profile changed. Reopen personalization.');
    await this.change(scope,data=>{
      const next=onboarding.advance(data.onboarding||onboarding.initial(),value);
      data.onboarding=next;
      data.preferences.language=next.language;data.preferences.responseLength=next.responseLength;
    });
  }
  async restartOnboarding(scope,profileId){
    if(profileId!==scopeId(scope))throw new Error('The active profile changed. Reopen personalization.');
    await this.change(scope,data=>{
      const current=data.onboarding||onboarding.initial();
      data.onboarding={...current,revision:current.revision+1,step:0,complete:false,
        language:data.preferences.language,responseLength:data.preferences.responseLength};
    });
  }
  async setPreference(scope,key,value){if(!OPTIONS[key]?.includes(value))throw new Error('Choose a supported response preference.');await this.change(scope,data=>{if(data.preferences[key]===value)return;data.changes.unshift({key,from:data.preferences[key],to:value,source:'explicit',at:this.now()});data.changes=data.changes.slice(0,20);data.preferences[key]=value;});}
  async undoPreference(scope){await this.change(scope,data=>{const last=data.changes.shift();if(last&&OPTIONS[last.key]?.includes(last.from))data.preferences[last.key]=last.from;});}
  async saveShortcut(scope,{id,name,commands}){name=validName(name);const steps=compile(commands);return this.putShortcut(scope,{id,name,steps});}
  async putShortcut(scope,{id,name,steps}){name=validName(name);steps=safeSteps(steps);return this.change(scope,data=>{const existing=id?data.shortcuts.find(s=>s.id===id):null;if(id&&!existing)throw new Error('Quicker Action not found.');if(data.shortcuts.some(s=>s.id!==id&&alias(s.name)===alias(name)))throw new Error('That phrase is already in use.');if(existing){existing.history.unshift({name:existing.name,steps:copy(existing.steps),version:existing.version,at:this.now()});existing.history=existing.history.slice(0,5);Object.assign(existing,{name,steps,version:existing.version+1,updated:this.now()});return existing.id;}if(data.shortcuts.length>=20)throw new Error('You can keep up to 20 Quicker Actions.');const item={id:crypto.randomUUID(),name,steps,version:1,history:[],created:this.now(),updated:this.now()};data.shortcuts.push(item);return item.id;});}
  async resolve(scope,text){const data=await this.read(scope);let item=data.shortcuts.find(s=>alias(s.name)===alias(text));
    // "Start work mode", "run my focus time", "launch the study workspace" mean the saved action of that name.
    if(!item){const loose=alias(text).replace(/^(?:start|run|launch|activate|begin|set up|switch to) (?:my |the )?/,'').replace(/ (?:workspace|routine|setup)$/,'').trim();if(loose&&loose!==alias(text))item=data.shortcuts.find(s=>alias(s.name)===loose||alias(s.name).replace(/ (?:workspace|routine|setup)$/,'')===loose);}
    return item?{id:item.id,name:item.name,steps:safeSteps(item.steps),version:item.version}:null;}
  async removeShortcut(scope,id){await this.change(scope,data=>{const old=data.shortcuts.find(s=>s.id===id);if(old){data.rejected.push({id:signature(old.steps),at:this.now()});data.rejected=data.rejected.slice(-30);}data.shortcuts=data.shortcuts.filter(s=>s.id!==id);});}
  async rollbackShortcut(scope,id){await this.change(scope,data=>{const s=data.shortcuts.find(s=>s.id===id),old=s?.history[0];if(!old)throw new Error('No earlier version is available.');if(data.shortcuts.some(other=>other.id!==id&&alias(other.name)===alias(old.name)))throw new Error('The earlier phrase is now used by another Quicker Action. Rename it first.');const previous={name:s.name,steps:copy(s.steps),version:s.version,at:this.now()};Object.assign(s,{name:validName(old.name),steps:safeSteps(old.steps),version:s.version+1,updated:this.now(),history:[previous,...s.history.slice(1)]});});}
  async reject(scope,id){await this.change(scope,data=>{if(!/^[a-f0-9]{24}$/.test(id))throw new Error('Invalid suggestion.');data.rejected=data.rejected.filter(r=>r.id!==id);data.rejected.push({id,at:this.now()});data.rejected=data.rejected.slice(-30);});}
  async accept(scope,id,name){const candidate=(await this.snapshot(scope)).candidates.find(c=>c.id===id);if(!candidate)throw new Error('This suggestion is no longer available.');return this.putShortcut(scope,{name,steps:candidate.steps});}
  async record(scope,event){await this.change(scope,data=>{if(!data.enabled||data.events.some(e=>e.id===event.id))return;const outcome=event.outcome;if(!['success','failed','cancelled','answered'].includes(outcome))throw new Error('Invalid task outcome.');let steps;try{steps=safeSteps(event.steps);}catch{}const row={id:String(event.id).slice(0,80),at:this.now(),session:this.sessionId,kind:steps?'local':event.kind==='ai'?'ai':'tool',outcome,durationMs:Math.max(0,Math.min(3600000,Math.round(event.durationMs)||0)),source:['voice','text','shortcut'].includes(event.source)?event.source:'text',category:['speech','intent','tool','inference','personalization','cancelled'].includes(event.category)?event.category:null};if(steps)row.steps=steps;if(event.shortcutId&&data.shortcuts.some(s=>s.id===event.shortcutId))row.shortcutId=event.shortcutId;data.events.push(row);data.events=data.events.slice(-120);});}
  async feedback(scope,id,{helpful,category}){if(typeof helpful!=='boolean'||!['speech','intent','tool','inference','personalization'].includes(category))throw new Error('Choose a feedback category.');await this.change(scope,data=>{const event=data.events.find(e=>e.id===id);if(!event)throw new Error('This learning event has expired or belongs to another profile.');event.feedback={helpful,category,source:'explicit',at:this.now()};});}
  async reset(scope){await this.change(scope,data=>{const clean=fresh(data.scope);Object.keys(data).forEach(key=>delete data[key]);Object.assign(data,clean);});}
}
module.exports={PersonalMemory,scopeId,alias,safeSteps,compile,preferenceCommand};
