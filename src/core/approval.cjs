'use strict';
// Specific, single-use approval for clicks that cannot be taken back (CAT-A311; engine brief A02).
// Before this, one "Go ahead" opened an 8-second window in which ANY risky click ran unreviewed, and a held
// "Click Send" ran against whatever window happened to be in front when "Go ahead" arrived. Now every hold
// remembers WHICH window (and, for numbered clicks, which control) was reviewed, "Go ahead" is only honoured while
// that is still true, and the approval is consumed by exactly one matching click.
const text=v=>String(v??'');
// Window identity: handle + process + process start time. A reused handle in a new process never matches.
const windowId=w=>w&&w.handle&&w.pid&&w.started?[w.handle,w.pid,w.started].map(text).join('|'):'';
// A numbered control: the window it was shown in, its automation reference and its name.
const controlId=(w,item)=>{const win=windowId(w);return win&&item&&item.ref!=null?`${win}|${text(item.ref)}|${text(item.name).slice(0,80)}`:'';};
function createApprovals({now=Date.now,ttlMs=8000,holdMs=120000}={}){
  let granted=null,held=null;
  return {
    // Remember what was reviewed: the request to run on "Go ahead" and the identity it was reviewed against.
    hold(request,id=''){held={request:text(request),id:text(id),at:now()};return held;},
    peek(){return held&&now()-held.at<holdMs?held:null;},
    // "Go ahead": returns the held request, or says why not. `currentId` is the identity of the window in front now.
    goAhead(currentId=''){
      const h=this.peek();held=null;
      if(!h)return {ok:false,reason:'nothing-held'};
      if(h.id&&h.id!==text(currentId))return {ok:false,reason:'changed',request:h.request};
      granted=h.id?{id:h.id,at:now()}:null;
      return {ok:true,request:h.request,id:h.id};
    },
    // One click may spend the approval, and only the control (or window) that was reviewed.
    take(id){const g=granted;granted=null;return !!(g&&id&&g.id===text(id)&&now()-g.at<=ttlMs);},
    // For a named click ("Click Send") the approval belongs to the window, not a numbered control.
    takeWindow(id){const g=granted;granted=null;return !!(g&&id&&g.id===text(id)&&now()-g.at<=ttlMs);},
    clear(){granted=null;held=null;},
  };
}
const driftMessage=()=>'The window in front of you changed since I asked, so I haven’t clicked anything. Say the request again from the window you mean.';
module.exports={windowId,controlId,createApprovals,driftMessage};
