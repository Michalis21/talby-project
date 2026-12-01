'use strict';
const {EventEmitter}=require('node:events');
const {createHash,randomUUID}=require('node:crypto');
const {actionContract,describeActions,validateAction,actionReview,policyTools}=require('./action-registry.cjs');
const policies=new Set(['existing','allow','ask','blocked']);
const tools=new Set(describeActions().map(action=>action.id));
const plain=value=>value&&typeof value==='object'&&!Array.isArray(value)&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
const denied=message=>Object.assign(new Error(message),{code:'permission-denied',notStarted:true});
function effectivePolicy(action,data){
  const [own,...required]=policyTools(action).map(tool=>data.policies[tool]||'existing');
  if(own==='blocked'||required.includes('blocked'))return 'blocked';
  if(required.includes('ask'))return 'ask';
  return own;
}
function scopeKey(scope){if(typeof scope!=='string'||!scope||scope.length>600)throw new Error('Wait for a verified profile before changing extension permissions.');return createHash('sha256').update('extension-policy\0'+scope).digest('hex');}
function binding(action,scope,taskId,target=null){return createHash('sha256').update(JSON.stringify({action,scope,taskId,target})).digest('hex');}
function targetView(value){
  if(value===undefined||value===null)return null;
  const limits={label:300,resourceId:128,url:2048,mode:24};
  if(!plain(value)||typeof value.label!=='string'||!value.label||Object.keys(value).some(key=>!Object.hasOwn(limits,key)||typeof value[key]!=='string'||!value[key]||value[key].length>limits[key]||/[\x00-\x1f\x7f]/.test(value[key])))throw new Error('Invalid action target description.');
  if(value.url!==undefined){let url;try{url=new URL(value.url);}catch{throw new Error('Invalid action target address.');}if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw new Error('Invalid action target address.');}
  return Object.freeze({...value});
}
const clone=value=>JSON.parse(JSON.stringify(value));
class ExtensionPolicy extends EventEmitter{
  #profiles=new Map();#pending=null;#chain=Promise.resolve();#issued=new WeakMap();#restriction=null;
  constructor({load,save,scope,task,now=Date.now,approvalTimeout=60000}={}){
    super();if(typeof load!=='function'||typeof save!=='function'||typeof scope!=='function'||task!==undefined&&typeof task!=='function'||!Number.isSafeInteger(approvalTimeout)||approvalTimeout<1||approvalTimeout>60000)throw new Error('Invalid extension permission storage.');
    Object.assign(this,{load,save,scope,task,now,approvalTimeout});
  }
  serial(work){const result=this.#chain.then(work,work);this.#chain=result.catch(()=>{});return result;}
  #current(scope,taskId){
    scopeKey(scope);if(scope!==this.scope())throw new Error('The active profile changed. Review the action again.');
    if(taskId!==undefined&&this.task&&taskId!==this.task())throw new Error('That task is no longer active.');
  }
  async #profile(scope){
    const key=scopeKey(scope);if(this.#profiles.has(key))return this.#profiles.get(key);
    const stored=await this.load(key),data=stored===null||stored===undefined?{version:1,policies:{}}:stored;
    if(!plain(data)||data.version!==1||Object.keys(data).some(key=>!['version','policies'].includes(key))||!plain(data.policies)||Object.keys(data.policies).length>tools.size||Object.entries(data.policies).some(([tool,policy])=>!tools.has(tool)||!policies.has(policy)||policy==='existing'))throw new Error('Extension permissions could not be read. Existing saved data was preserved; reconnect after repairing permission storage.');
    const safe=clone(data);this.#profiles.set(key,safe);return safe;
  }
  #view(scope){
    const data=this.#profiles.get(scopeKey(scope));return {ready:!!data,policies:data?{...data.policies}:{},pending:this.#pending&&this.#pending.scope===scope?this.#public(this.#pending):null,enforcement:'tool-policy-plus-adapter-scopes'};
  }
  #public(pending){const review=actionReview(pending.action);if(pending.target)review.target=pending.target.label+(pending.target.url?' · '+pending.target.url:'');return {id:pending.id,taskId:pending.taskId,tool:pending.tool,title:pending.title,extension:pending.extension,effect:pending.effect,risk:pending.risk,action:clone(pending.action),target:pending.target?clone(pending.target):null,review,binding:pending.binding,createdAt:pending.createdAt,expiresAt:pending.expiresAt,scope:'current-profile',oneUse:true,adapterAuthorizationRequired:true};}
  peek(scope=this.scope()){
    try{this.#current(scope);return this.#view(scope);}catch{return {ready:false,policies:{},pending:null,enforcement:'tool-policy-plus-adapter-scopes'};}
  }
  view(scope=this.scope()){return this.serial(async()=>{this.#current(scope);await this.#profile(scope);this.#current(scope);return this.#view(scope);});}
  #receipt({action,target,tool,policy,scope,taskId,approvalId}){
    const receipt=Object.freeze({action,target,tool,policy,approvalId,adapterAuthorizationRequired:true});
    this.#issued.set(receipt,{scope,taskId,binding:binding(action,scope,taskId,target)});
    return receipt;
  }
  assertDispatchAllowed(action,{scope=this.scope(),taskId,receipt,forceAsk=false}={}){
    this.#current(scope,taskId);
    const issued=this.#issued.get(receipt);
    if(!issued||issued.scope!==scope||issued.taskId!==taskId||issued.binding!==binding(action,scope,taskId,receipt.target)){
      throw denied('This action needs an authorization for the current task and target.');
    }
    const data=this.#profiles.get(scopeKey(scope));
    if(!data)throw denied('Extension permissions are unavailable. No further action was sent.');
    const live=effectivePolicy(action,data),pending=this.#restriction;
    const changed=pending?.scope===scope&&policyTools(action).includes(pending.tool)?pending.policy:null;
    if(live==='blocked'||changed==='blocked')throw denied('This action is blocked in Extensions. No further action was sent.');
    if((live==='ask'||changed==='ask'||forceAsk)&&receipt.policy!=='ask'){
      throw denied('This action now needs approval. Run the command again to review it.');
    }
  }
  assertManual(tool,{scope=this.scope()}={}){return this.serial(async()=>{
    // A named direct user control is its own explicit intent, not an AI tool
    // request. It still cannot bypass a blocked tool or resource permissions.
    this.#current(scope);if(!tools.has(tool))throw new Error('Choose an existing Talby action.');
    const data=await this.#profile(scope);this.#current(scope);
    const policy=data.policies[tool]||'existing';if(policy==='blocked')throw new Error('This action is blocked in Extensions. No action was sent.');
    return {tool,policy,explicitUserControl:true,adapterAuthorizationRequired:true};
  });}
  async #persist(scope,next){await this.save(scopeKey(scope),clone(next));this.#profiles.set(scopeKey(scope),clone(next));}
  policy(scope,{tool,policy}={}){return this.serial(async()=>{
    this.#current(scope);if(!tools.has(tool)||!policies.has(policy))throw new Error('Choose an existing Talby action and its permission policy.');
    const data=await this.#profile(scope);this.#current(scope);
    // A newly blocked action cannot remain approvable while persistence is slow.
    if(policy==='blocked'&&this.#pending?.scope===scope&&policyTools(this.#pending.action).includes(tool))this.#finish(this.#pending,denied('This action was blocked before execution.'));
    const next={version:1,policies:{...data.policies}};if(policy==='existing')delete next.policies[tool];else next.policies[tool]=policy;
    if(policy==='blocked'||policy==='ask')this.#restriction={scope,tool,policy};
    try{await this.#persist(scope,next);}finally{this.#restriction=null;}
    this.#current(scope);this.emit('update',this.#view(scope));return this.#view(scope);
  });}
  async authorize(intent,{scope=this.scope(),taskId,signal,target=null,forceAsk=false}={}){
    if(!uuid(taskId))throw new Error('Invalid action task identity.');
    const action=Object.freeze(validateAction(intent)),contract=actionContract(action.type),resource=targetView(target);let wait=null,receipt=null;
    await this.serial(async()=>{
      signal?.throwIfAborted();this.#current(scope,taskId);const data=await this.#profile(scope);signal?.throwIfAborted();this.#current(scope,taskId);
      const policy=effectivePolicy(action,data);if(policy==='blocked')throw denied('This action is blocked in Extensions. No action was sent.');
      if(policy!=='ask'&&forceAsk!==true){receipt=this.#receipt({action,target:resource,tool:contract.id,policy,scope,taskId});return;}
      if(this.#pending)throw new Error('Another extension action is waiting for approval.');
      let resolve,reject;wait=new Promise((yes,no)=>{resolve=yes;reject=no;});wait.catch(()=>{});
      const createdAt=this.now(),pending={id:randomUUID(),taskId,scope,action,target:resource,binding:binding(action,scope,taskId,resource),tool:contract.id,title:contract.title,extension:contract.extension,effect:contract.effect,risk:contract.risk,createdAt,expiresAt:createdAt+this.approvalTimeout,resolve,reject,signal};
      pending.abort=()=>this.#finish(pending,new Error('Extension action cancelled before approval.'));
      pending.timer=setTimeout(()=>this.#finish(pending,new Error('Extension approval expired. No action was sent.')),this.approvalTimeout);pending.timer.unref();
      this.#pending=pending;signal?.addEventListener('abort',pending.abort,{once:true});
      if(signal?.aborted){pending.abort();return;}this.emit('update',this.#view(scope));
    });
    return wait||receipt;
  }
  #finish(pending,error){
    if(this.#pending!==pending)return false;this.#pending=null;clearTimeout(pending.timer);pending.signal?.removeEventListener('abort',pending.abort);
    error?pending.reject(error):pending.resolve(this.#receipt({...pending,policy:'ask',approvalId:pending.id}));
    this.emit('update',this.peek());return true;
  }
  approve({id,allowed,remember=false}={}){return this.serial(async()=>{
    const pending=this.#pending;
    if(!pending||!uuid(id)||pending.id!==id||typeof allowed!=='boolean'||typeof remember!=='boolean'||!allowed&&remember)throw new Error('That extension approval is no longer active.');
    try{this.#current(pending.scope,pending.taskId);}catch(error){this.#finish(pending,error);throw error;}
    if(pending.expiresAt<=this.now()||pending.signal?.aborted||binding(pending.action,pending.scope,pending.taskId,pending.target)!==pending.binding){this.#finish(pending,new Error('The action approval expired or changed. No action was sent.'));throw new Error('That extension approval is no longer active.');}
    if(!allowed){this.#finish(pending,denied('Extension action was denied. No action was sent.'));return this.peek();}
    const data=await this.#profile(pending.scope);if(effectivePolicy(pending.action,data)==='blocked'){this.#finish(pending,denied('This action is blocked in Extensions.'));throw new Error('This action is blocked in Extensions.');}
    if(remember)await this.#persist(pending.scope,{version:1,policies:{...data.policies,[pending.tool]:'allow'}});
    // Saving a remembered policy may yield to cancellation or profile changes.
    try{this.#current(pending.scope,pending.taskId);}catch(error){this.#finish(pending,error);throw error;}
    if(this.#pending!==pending||pending.signal?.aborted||pending.expiresAt<=this.now()){this.#finish(pending,new Error('Extension approval expired or was cancelled. No action was sent.'));throw new Error('That extension approval is no longer active.');}
    this.#finish(pending);return this.peek();
  });}
  cancel(message='Extension action cancelled before approval.'){if(this.#pending)this.#finish(this.#pending,new Error(message));}
  resetContext(){this.cancel('The active account, conversation or task changed. Review the action again.');this.emit('update',this.peek());}
  dispose(){this.cancel('Talby closed before approval.');this.removeAllListeners();}
}
module.exports={ExtensionPolicy};
