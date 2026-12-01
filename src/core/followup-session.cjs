'use strict';
const {randomUUID}=require('node:crypto');
const same=(a,b)=>!!a&&!!b&&a.scope===b.scope&&a.conversationId===b.conversationId;
// A visible answer is presentation evidence, never microphone authorization.
// Only an explicit microphone activation or a verified wake starts a session.
class FollowupSession {
  constructor({now=Date.now,maxWindows=2,activationMs=120000,conversationMs=30000}={}){
    if(!Number.isInteger(maxWindows)||maxWindows<1||maxWindows>4||!Number.isFinite(activationMs)||activationMs<conversationMs||!Number.isFinite(conversationMs)||conversationMs<3000)throw new Error('Invalid follow-up limits.');
    Object.assign(this,{now,maxWindows,activationMs,conversationMs});this.clear();
  }
  clear(){this.session=null;}
  begin(context){
    this.clear();if(!context?.scope||!context?.conversationId)return null;
    const token=randomUUID();this.session={token,context:{...context},started:this.now(),firstWindow:null,windows:0,eligible:null,seen:new Set()};return token;
  }
  isCurrent(token,context){return typeof token==='string'&&this.session?.token===token&&same(this.session.context,context);}
  bind(token,context,messageId){
    if(!this.isCurrent(token,context)||typeof messageId!=='string'||!messageId||this.session.seen.has(messageId))return false;
    this.session.eligible=messageId;return true;
  }
  claim(context,messageId){
    const s=this.session,now=this.now();
    if(!s||!same(s.context,context)||s.eligible!==messageId||s.seen.has(messageId)||now<s.started||now-s.started>=this.activationMs||s.windows>=this.maxWindows||s.firstWindow!==null&&(now<s.firstWindow||now-s.firstWindow>=this.conversationMs))return null;
    s.seen.add(messageId);s.eligible=null;s.windows++;if(s.firstWindow===null)s.firstWindow=now;
    return {token:s.token,remainingMs:Math.min(this.activationMs-(now-s.started),this.conversationMs-(now-s.firstWindow))};
  }
}
module.exports={FollowupSession};
