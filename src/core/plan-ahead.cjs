'use strict';
// Planned ahead (CAT-A517): when the person pauses on words that are already a screen task, the plan is asked for in that pause.
// It is used only for exactly the same request about exactly the same screen; otherwise it is stopped and never shown.
// Planning presses nothing. One at a time, and it gives up for the session's rest if it keeps guessing wrong, so a shared
// allowance is not spent on words that were still changing.
const {fold}=require('./screen-memory.cjs');
const KEEP=20000,WASTED_MOST=3,REST=10*60*1000;
const keyOf=messages=>fold(messages.map(m=>m.content).join('\n'));

class PlanAhead{
  constructor({now=Date.now}={}){this.now=now;this.pending=null;this.wasted=0;this.restUntil=0;this.used=0;}
  ready(){return this.now()>=this.restUntil;}
  // run(signal) → the reply. Returns true when it started.
  start(messages,run){
    if(!this.ready()||this.pending)return false;
    const stop=new AbortController(),reply=Promise.resolve().then(()=>{stop.signal.throwIfAborted();return run(stop.signal);});reply.catch(()=>{});
    this.pending={key:keyOf(messages),at:this.now(),stop,reply};return true;
  }
  #waste(){if(++this.wasted>=WASTED_MOST){this.wasted=0;this.restUntil=this.now()+REST;}}
  // Stops an unused plan and waits until it has let go of the connection.
  async cancel(){const p=this.pending;if(!p)return;this.pending=null;p.stop.abort();this.#waste();await p.reply.catch(()=>{});}
  // Set aside because it was not needed, not because the words were wrong, so it is not counted against planning ahead.
  drop(){const p=this.pending;if(!p)return;this.pending=null;p.stop.abort();}
  // The reply for exactly these messages, or null. A failed early plan is simply asked again the usual way.
  async take(messages,signal){
    const p=this.pending;if(!p)return null;
    if(p.key!==keyOf(messages)||this.now()-p.at>KEEP){await this.cancel();return null;}
    this.pending=null;const stop=()=>p.stop.abort();signal?.addEventListener('abort',stop,{once:true});
    try{const reply=await p.reply;this.wasted=0;this.used++;return reply;}catch{signal?.throwIfAborted?.();return null;}
    finally{signal?.removeEventListener('abort',stop);}
  }
}
module.exports={PlanAhead,WASTED_MOST,REST};
