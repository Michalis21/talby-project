'use strict';
const http=require('node:http'),crypto=require('node:crypto');
const {EventEmitter}=require('node:events');
function trustedOrigin(value,development=false){if(!value)return null;const u=new URL(value);if(u.username||u.password||u.search||u.hash||u.pathname!=='/'||(u.protocol!=='https:'&&!(development&&u.protocol==='http:'&&u.hostname==='127.0.0.1')))throw new Error('Invalid Talby service address.');return u.origin;}
function hostedURL(value,type){const u=new URL(value),hosts=type==='signin'?['accounts.google.com']:['checkout.stripe.com','billing.stripe.com'];if(u.protocol!=='https:'||u.username||u.password||u.port||!hosts.includes(u.hostname))throw new Error('Talby received an invalid secure page.');return u.href;}
// Models the account may pick in Manual mode, as the gateway lists them. Only
// plain display fields are kept; nothing here selects or authorizes a model.
function offeredModels(list){
  if(!Array.isArray(list))return [];
  return list.slice(0,40).filter(m=>m&&typeof m.id==='string'&&/^[a-z]{2,20}:[A-Za-z0-9_.:/-]{1,120}$/.test(m.id)).map(m=>({
    id:m.id,provider:String(m.provider||'').slice(0,20),label:String(m.label||m.id).slice(0,60),
    tier:m.tier==='advanced'?'advanced':'efficient',privacy:m.privacy==='provider-may-train'?'provider-may-train':'standard'}));
}
// Reads a streamed answer: one JSON object per line. Returns the final result, or
// throws the gateway's error, which may arrive after some words were shown.
async function readLines(response,onLine,signal){
  const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',size=0,final=null;
  const handle=line=>{
    if(!line.trim())return;
    let item;try{item=JSON.parse(line);}catch{throw new Error('Talby returned an unreadable response. Try again later.');}
    if(item.type==='done'){final=item;return;}
    if(item.type==='error'){throw Object.assign(new Error(typeof item.error==='string'?item.error.slice(0,500):'Talby could not finish this answer.'),{code:item.code,streamed:true});}
    onLine(item);
  };
  try{
    for(;;){
      const {done,value}=await reader.read().catch(()=>{throw Object.assign(new Error(signal?.aborted?'Task cancelled.':'The connection to Talby was interrupted.'),{streamed:true});});
      if(done)break;
      size+=value.byteLength;if(size>4000000)throw new Error('Talby returned a response that is too large.');
      buffer+=decoder.decode(value,{stream:true});
      let index;while((index=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,index);buffer=buffer.slice(index+1);handle(line);}
    }
    handle(buffer);
  }finally{reader.releaseLock();}
  if(!final)throw Object.assign(new Error('The answer was interrupted part way. Ask again for the full answer.'),{code:'interrupted',streamed:true});
  const {type,...result}=final;return result;
}
class Gateway extends EventEmitter {
  constructor({origin,development=false,load,save,open,fetcher=fetch}){super();this.origin=trustedOrigin(origin,development);Object.assign(this,{load,save,open,fetcher});this.session=null;this.account=null;this.refreshing=null;this.signing=false;this.signingOut=false;this.accountGeneration=0;}
  async initialize(){if(this.origin){try{this.session=await this.load();if(this.session)await this.sync();}catch{this.account=null;}}}
  snapshot(){return {configured:!!this.origin,signedIn:!!this.session&&!!this.account?.id,verificationPending:!!this.session&&!this.account?.id,signingIn:this.signing,accountId:this.account?.id||null,email:this.account?.email||null,displayName:this.account?.displayName||null,photo:/^https:\/\/lh[0-9]\.googleusercontent\.com\//.test(this.account?.photo||'')?this.account.photo:null,usage:this.account?.usage||null,catalog:this.account?.catalog||{available:false},plans:this.account?.plans||null,models:offeredModels(this.account?.models)};}
  async raw(path,body,signal,access,onLine){if(!this.origin)throw new Error('Talby accounts and cloud AI are not connected in this development build. Local voice and quick actions are available.');
    let response;try{response=await this.fetcher(this.origin+path,{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...(access?{Authorization:`Bearer ${access}`}:{})},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.any([signal||new AbortController().signal,AbortSignal.timeout(55000)])});}catch{throw new Error(signal?.aborted?'Task cancelled.':'Could not reach Talby. Your local actions still work.');}
    if(onLine&&response.ok&&/application\/x-ndjson/i.test(response.headers.get('content-type')||''))return readLines(response,onLine,signal);
    let data;try{data=await response.json();}catch{throw new Error('Talby returned an unreadable response. Try again later.');}
    if(!response.ok){const e=new Error(typeof data.error==='string'?data.error.slice(0,500):'Talby could not finish this request.');Object.assign(e,{status:response.status,code:data.code,resetAt:data.resetAt});if(['quota','budget','free_capacity'].includes(e.code)&&Number.isFinite(e.resetAt))e.message+=` Resets ${new Date(e.resetAt).toLocaleString()}.`;throw e;}return data;
  }
  async refresh(){if(!this.session)throw new Error('Sign in to Talby for AI questions.');if(!this.refreshing)this.refreshing=(async()=>{try{this.session=await this.raw('/auth/refresh',{refresh:this.session.refresh});await this.save(this.session);}catch(e){if(e.status===401){this.session=null;this.account=null;await this.save(null);this.emit('update');}throw e;}finally{this.refreshing=null;}})();return this.refreshing;}
  async authorized(path,body,signal,onLine){if(this.signingOut)throw new Error('Talby is signing out.');if(!this.session)throw new Error('Sign in to Talby for AI questions. Local actions work without an account.');if(this.session.expiresAt<Date.now()+30000)await this.refresh();try{return await this.raw(path,body,signal,this.session.access,onLine);}catch(e){if(e.status!==401||this.signingOut)throw e;await this.refresh();return this.raw(path,body,signal,this.session.access,onLine);}}
  async sync(){
    const generation=this.accountGeneration;
    try{const account=await this.authorized('/v1/account');if(generation!==this.accountGeneration||this.signingOut||!this.session)return this.snapshot();if(!account||typeof account.id!=='string'||!/^[a-z0-9_-]{16,128}$/i.test(account.id)||typeof account.email!=='string'||account.email.length>320)throw new Error('Talby could not verify this account. Sign in again.');this.account=account;}
    catch(error){if(generation===this.accountGeneration&&!this.signingOut){this.account=null;this.emit('update');}throw error;}
    this.emit('update');return this.snapshot();
  }
  async ask(text,signal,{quality='standard',onRoute,onText,correlationId,sessionId,mode='auto',route,history=[]}={}){
    if(!['standard','high'].includes(quality))throw new Error('Invalid answer quality.');
    const body={text,id:crypto.randomUUID(),quality,correlationId,sessionId,mode};
    if(route)body.route=route;
    if(history.length)body.history=history;
    if(typeof onText==='function')body.stream=true;
    const result=await this.authorized('/v1/answer',body,signal,typeof onText==='function'?line=>{if(line.type==='delta'&&typeof line.text==='string')onText(line.text.slice(0,100000));}:undefined);
    if(typeof result?.answer!=='string'||!result.answer.trim())throw new Error('Talby returned an invalid answer.');
    if(this.account)this.account.usage=result.usage;this.emit('update');
    if(quality==='high'&&result.routing?.quality!=='high'){
      throw Object.assign(new Error('Talby could not verify that an advanced model answered. Try again when advanced reasoning is available.'),{code:'reasoning_unavailable'});
    }
    if(result.routing)onRoute?.(result.routing);
    return result.answer;
  }
  // Asks cloud AI to choose registered actions. The reply is untrusted JSON: the
  // caller validates it with parseProposal and shows it for review before anything runs.
  async propose(text,signal,{catalog,types,mode='auto',route,correlationId,sessionId,onRoute}={}){
    const body={text,id:crypto.randomUUID(),catalog,types,mode,correlationId,sessionId};
    if(route)body.route=route;
    const result=await this.authorized('/v1/plan',body,signal);
    if(typeof result?.plan!=='string')throw new Error('Talby returned an invalid plan.');
    if(this.account&&result.usage)this.account.usage=result.usage;this.emit('update');
    if(result.routing)onRoute?.(result.routing);
    return result.plan;
  }
  async signIn(){
    if(!this.origin)throw new Error('Talby accounts are not connected in this development build.');if(this.signingOut)throw new Error('Wait for sign-out to finish.');if(this.signing)throw new Error('Sign-in is already open in your browser.');this.signing=true;this.emit('update');
    const verifier=crypto.randomBytes(48).toString('base64url'),challenge=crypto.createHash('sha256').update(verifier).digest('base64url'),state=crypto.randomBytes(32).toString('base64url');
    let resolveCode,rejectCode;const result=new Promise((resolve,reject)=>{resolveCode=resolve;rejectCode=reject;});result.catch(()=>{});
    const server=http.createServer((req,res)=>{
      res.setHeader('Cache-Control','no-store');
      res.setHeader('Referrer-Policy','no-referrer');
      res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'");
      let callback;
      try{callback=new URL(req.url,'http://127.0.0.1');}catch{}
      if(req.method!=='GET'||callback?.pathname!=='/callback'||callback.searchParams.get('state')!==state){
        res.writeHead(400);return res.end('Invalid sign-in response. Return to Talby.');
      }
      if(callback.searchParams.get('error')==='access_denied'){
        res.end('Sign-in cancelled. You can return to Talby.');
        rejectCode(new Error('Sign-in cancelled. You can try again whenever you are ready.'));
        return;
      }
      const code=callback.searchParams.get('code');
      if(!code||code.length>200){res.writeHead(400);return res.end('Invalid sign-in response. Return to Talby.');}
      res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8'});
      res.end('Sign-in received. Return to Talby.');
      resolveCode(code);
    });
    let timer;try{
      await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});timer=setTimeout(()=>rejectCode(new Error('Sign-in timed out. Try again.')),180000);timer.unref();
      const redirect=`http://127.0.0.1:${server.address().port}/callback`,start=await this.raw('/auth/start',{redirect,challenge,state});await this.open(hostedURL(start.url,'signin'));
      const code=await result;const next=await this.raw('/auth/exchange',{code,verifier});await this.save(next);this.account=null;this.session=next;await this.sync();return this.snapshot();
    }finally{clearTimeout(timer);server.close();server.closeAllConnections();this.signing=false;this.emit('update');}
  }
  async signOut(){
    if(this.signing||this.signingOut)throw new Error('An account change is already in progress.');
    this.signingOut=true;
    this.accountGeneration++;
    let failure;
    try{
      // A refresh can invalidate the previous access token. Wait for the
      // rotation and revoke with the current token before clearing the device.
      await this.refreshing;
      if(this.session?.expiresAt<=Date.now())await this.refresh();
      if(this.session)await this.raw('/v1/logout',{},undefined,this.session.access);
    }catch(error){failure=error;}
    finally{
      this.session=null;
      this.account=null;
      try{await this.save(null);}finally{this.signingOut=false;this.emit('update');}
    }
    if(failure)throw new Error('Signed out on this device. Talby could not confirm server-side revocation.');
    return this.snapshot();
  }
  async checkout(interval='month'){const data=await this.authorized('/v1/checkout',{interval:interval==='year'?'year':'month'});await this.open(hostedURL(data.url,'payment'));return {opened:true};}
  // Account rights: a copy of what the service keeps, and permanent deletion that also clears this device's session.
  async exportAccount(){return this.authorized('/v1/account/export');}
  async deleteAccount(confirm){
    if(this.signing||this.signingOut)throw new Error('An account change is already in progress.');
    if(confirm!=='DELETE MY TALBY ACCOUNT')throw new Error('Type DELETE MY TALBY ACCOUNT to confirm.');
    const result=await this.authorized('/v1/account/delete',{confirm});
    this.accountGeneration++;this.session=null;this.account=null;await this.save(null);this.emit('update');
    return {deleted:result?.deleted===true};
  }
  async portal(){const data=await this.authorized('/v1/portal',{});await this.open(hostedURL(data.url,'payment'));return {opened:true};}
}
function allowsOnDeviceFallback(error){
  // A refusal or a Manual choice is never quietly answered by another model.
  return error?.streamed!==true&&!['unsupported','reasoning_unavailable','action_requires_desktop','refused','manual_unavailable','interrupted'].includes(error?.code);
}
module.exports={offeredModels,Gateway,trustedOrigin,hostedURL,allowsOnDeviceFallback};
