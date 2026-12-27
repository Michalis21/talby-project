'use strict';
// Talby's own AI router (CAT-A516). A source is anything that can plan steps: the person's free account, the model on this PC, and later
// Talby's shared pool. Nothing here knows any company: a source is {id, tier, usable(), act(messages, schema, signal)}.
// The lowest tier goes first; inside a tier, the one that has been answering well and fast. A source that fails rests, longer each
// time, so a dead or rate-limited one costs nothing while many people use Talby.
const REST_MS=Object.freeze({busy:5000,offline:10000,unavailable:30000});
const MAX_REST_MS=10*60*1000;

function createRouter({clock=Date.now,usableReply=reply=>Boolean(reply)}={}){
  const health=new Map();
  const of=id=>{let h=health.get(id);if(!h){h={ok:1,ms:0,fails:0,until:0};health.set(id,h);}return h;};
  const rest=(h,error)=>{
    h.fails++;h.ok*=.7;
    const base=REST_MS[error.code]??REST_MS.unavailable;
    // A source that says when it is back is believed; otherwise the wait doubles with each failure in a row.
    h.until=error.resetAt>clock()?error.resetAt:clock()+Math.min(MAX_REST_MS,base*2**(h.fails-1));
  };
  const order=sources=>sources.filter(s=>s&&s.usable()&&of(s.id).until<=clock())
    .sort((a,b)=>(a.tier-b.tier)||(of(b.id).ok-of(a.id).ok)||(of(a.id).ms-of(b.id).ms));
  async function act(sources,messages,schema,signal){
    let last=null;
    for(const source of order(sources)){
      signal?.throwIfAborted?.();
      const h=of(source.id),started=clock();
      try{
        const reply=await source.act(messages,schema,signal);
        if(!usableReply(reply))throw Object.assign(new Error('That AI’s answer could not be used.'),{code:'unavailable'});
        h.ms=h.ms?Math.round(h.ms*.7+(clock()-started)*.3):clock()-started;h.ok=h.ok*.7+.3;h.fails=0;h.until=0;
        return {reply,source:source.id};
      }catch(error){
        if(signal?.aborted)throw error;
        // One that rests its own models (the person's accounts) is never written off as a whole (CAT-A681).
        if(!source.selfPaced)rest(h,error);last=error;
      }
    }
    // The last real reason is told as it was; with every source resting, that is said instead.
    if(last){last.code||='unavailable';throw last;}
    throw Object.assign(new Error('No free AI is available right now. Try again in a little while.'),{code:'unavailable'});
  }
  return {act,order,health:id=>({...of(id)})};
}
module.exports={createRouter,REST_MS,MAX_REST_MS};
