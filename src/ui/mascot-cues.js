'use strict';
// Turns Talby's real state into short turtle cues. Every cue answers something that actually
// happened (voice started, Talby understood, an action began, a result came back), never a timer
// or a random roll: characters that react to real signals read as attentive, ones that act on
// their own read as needy (see docs/release/MASCOT_DESIGN.md).
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;else root.TalbyCues=api;
})(typeof self!=='undefined'?self:this,function(){
  // Questions in English usually open with one of these words, or end with a question mark.
  // Live words arrive without punctuation while you speak, so the opening word matters most.
  const QUESTION=/^(?:hey talby[, ]+)?(?:what|what's|whats|who|whom|whose|where|when|why|how|which|is|are|am|was|were|can|could|do|does|did|will|would|should|shall|may|might|have|has|had|isn't|aren't|don't|doesn't|won't)\b/i;
  const PROUD_MS=1000;
  function isQuestion(text){
    const t=String(text||'').trim().replace(/[’]/g,"'");
    return !!t&&(/\?\s*$/.test(t)||QUESTION.test(t));
  }
  function summary(state,visual){
    const live=state?.voice?.live||null,last=Array.isArray(state?.messages)?state.messages.at(-1):null;
    const chip=live?.chip&&typeof live.chip.label==='string'?live.chip.icon+'|'+live.chip.label:'';
    return {visual:visual||'idle',chat:String(state?.active||''),liveId:live?.id||'',chip,question:visual==='listening'&&isQuestion(live?.text),
      // A reply counts once it is complete: streamed replies finish later under the same id.
      doneId:last?.role==='assistant'&&last.status!=='streaming'&&last.status!=='checkpoint'?String(last.id||''):'',
      doneMs:last?.role==='assistant'&&Number.isFinite(last.doneMs)?last.doneMs:null};
  }
  // prev and next are summaries. Returns the cues to play, in order, at most one per kind.
  function derive(prev,next){
    const cues=[];if(!next)return cues;
    const was=prev?.visual||'idle',now=next.visual;
    if(now==='listening'&&was!=='listening')cues.push('eye-contact');
    if(now==='executing'&&was!=='executing')cues.push('anticipate');
    if(now==='error'&&was!=='error')cues.push('startle');
    // A nod when the live intent chip first appears, or changes to a different action.
    if(now==='listening'&&next.chip&&next.chip!==(prev?.liveId===next.liveId?prev?.chip:''))cues.push('nod');
    // Only replies that finish while Talby is open count, so opening the app never celebrates.
    if(prev&&next.chat===prev.chat&&next.doneId&&next.doneId!==prev.doneId&&now!=='error'){
      cues.push('ripple');
      if(Number.isFinite(next.doneMs)&&next.doneMs<PROUD_MS)cues.push('pride');
    }
    return cues;
  }
  return {derive,summary,isQuestion,PROUD_MS};
});
