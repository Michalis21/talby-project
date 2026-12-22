'use strict';
// Approval ticket (engine, A02): a reviewed request is frozen into a single-use ticket bound to the
// profile, conversation, foreground window and an expiry. "Go ahead" redeems that ticket; it is never
// a free-standing permission. A different profile, conversation, window, a stale ticket or a second
// "Go ahead" is refused with a plain reason, and nothing runs.
const TTL_MS=120000,MAX=8;
const winId=w=>w&&w.handle&&w.pid?`${w.handle}:${w.pid}:${w.started||''}`:null;
function createStore({now=Date.now,ttl=TTL_MS}={}){
  let seq=0;const open=new Map();
  const sweep=()=>{const t=now();for(const[k,v]of open)if(v.expiresAt<=t||v.used)open.delete(k);while(open.size>MAX)open.delete(open.keys().next().value);};
  return {
    // The newest ticket is the only one a bare "Go ahead" can mean: issuing replaces earlier ones.
    issue({request,scope,conversationId,window=null,consequence=''}){
      open.clear();const id='ap'+(++seq).toString(36)+Math.floor(now()).toString(36);
      const t={id,request:String(request),scope:scope??null,conversationId:conversationId??null,target:winId(window),consequence:String(consequence).slice(0,200),createdAt:now(),expiresAt:now()+ttl,used:false};
      open.set(id,t);sweep();return {id,expiresAt:t.expiresAt};
    },
    // ctx: {scope, conversationId, window}. Returns {ok:true, request} once, else {ok:false, reason}.
    redeem(ctx){
      sweep();const t=[...open.values()].pop();
      if(!t)return {ok:false,reason:'none'};
      if(t.expiresAt<=now()){open.delete(t.id);return {ok:false,reason:'expired'};}
      if(t.scope!==(ctx.scope??null))return {ok:false,reason:'profile'};
      if(t.conversationId!==(ctx.conversationId??null))return {ok:false,reason:'conversation'};
      if(t.target&&t.target!==winId(ctx.window))return {ok:false,reason:'target'};
      t.used=true;open.delete(t.id);return {ok:true,request:t.request,consequence:t.consequence};
    },
    peek(){sweep();const t=[...open.values()].pop();return t?{request:t.request,expiresAt:t.expiresAt}:null;},
    clear(){open.clear();},
    // True when a fresh go-ahead was just redeemed for this window: lets one numbered click through, once.
    get size(){sweep();return open.size;},
  };
}
const REFUSALS={
  target:'The window in front changed since I showed you that, so I haven’t run it. Say it again and I’ll show you what it would do now.',
  profile:'That was for a different profile, so I haven’t run it.',
  conversation:'That was from a different conversation, so I haven’t run it. Ask again here.',
  expired:'That was a while ago, so I haven’t run it. Ask again and I’ll check it afresh.',
};
module.exports={createStore,winId,REFUSALS,TTL_MS};
