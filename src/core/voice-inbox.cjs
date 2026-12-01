'use strict';
const validId=id=>typeof id==='string'&&/^[a-f0-9-]{36}:\d{1,12}$/.test(id);
const sameContext=(a,b)=>a.scope===b.scope&&a.conversationId===b.conversationId;
class VoiceInbox {
  constructor({limit=3,remember=512,now=Date.now}={}){
    if(!Number.isInteger(limit)||limit<1||limit>6||!Number.isInteger(remember)||remember<limit||remember>4096)throw new Error('Invalid voice queue limits.');
    Object.assign(this,{limit,remember,now});this.pending=[];this.seen=new Set();
  }
  get size(){return this.pending.length;}
  get full(){return this.size>=this.limit;}
  offer({id,text},context,{sessionToken=null,automatic=false}={}){
    if(!validId(id)||typeof text!=='string'||!text.trim()||text.length>8000)throw new Error('Invalid finalized voice request.');
    if(!context||typeof context.scope!=='string'||!context.scope||typeof context.conversationId!=='string'||!context.conversationId)return {status:'context-unavailable'};
    if(this.seen.has(id))return {status:'duplicate'};
    this.seen.add(id);if(this.seen.size>this.remember)this.seen.delete(this.seen.values().next().value);
    if(this.full)return {status:'full'};
    this.pending.push(Object.freeze({id,text,scope:context.scope,conversationId:context.conversationId,receivedAt:this.now(),sessionToken:typeof sessionToken==='string'?sessionToken:null,automatic:automatic===true}));return {status:'queued',position:this.size};
  }
  take(context){
    if(!this.size)return {status:'empty'};
    if(!context||!sameContext(this.pending[0],context)){const cancelled=this.clear();return {status:'context-changed',cancelled};}
    return {status:'ready',request:this.pending.shift()};
  }
  remove(id){if(!validId(id))throw new Error('Invalid queued voice identifier.');const before=this.size;this.pending=this.pending.filter(item=>item.id!==id);return this.size!==before;}
  clear(){const count=this.size;this.pending=[];return count;}
  discardAutomatic(){const before=this.size;this.pending=this.pending.filter(item=>!item.automatic);return before-this.size;}
  view(context){return this.pending.filter(item=>context&&sameContext(item,context)).map(({id,text,receivedAt})=>({id,text,receivedAt}));}
}
module.exports={VoiceInbox,validId};
