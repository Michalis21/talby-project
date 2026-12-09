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
  const PROUD_MS=1000,RELIEF_MS=5000,MOOD_WINDOW=20;
  const TONES={calm:{pace:.8,size:.85},warm:{pace:1,size:1.15},direct:{pace:1.2,size:.9},analytical:{pace:.95,size:.85}};
  function isQuestion(text){
    const t=String(text||'').trim().replace(/[’]/g,"'");
    return !!t&&(/\?\s*$/.test(t)||QUESTION.test(t));
  }
  // Mood comes from how the last replies actually went: 1 when they all worked, 0 when half or more failed.
  function moodOf(messages){
    const recent=(Array.isArray(messages)?messages:[]).filter(m=>m?.role==='assistant').slice(-MOOD_WINDOW);
    if(recent.length<3)return .5;
    const failed=recent.filter(m=>m.kind==='error'||m.status==='error').length/recent.length;
    return Math.max(0,Math.min(1,1-failed*2));
  }
  function summary(state,visual,at=Date.now()){
    const live=state?.voice?.live||null,last=Array.isArray(state?.messages)?state.messages.at(-1):null;
    const chip=live?.chip&&typeof live.chip.label==='string'?live.chip.icon+'|'+live.chip.label:'';
    const style=state?.personal?.onboarding?.complete?state.personal.onboarding.style:'';
    return {at,mood:moodOf(state?.messages),tone:TONES[style]||{pace:1,size:1},words:Array.isArray(state?.dictation?.dictionary)?state.dictation.dictionary.length:null,
      notice:String(state?.voice?.notice||''),kind:last?.role==='assistant'?String(last.kind||''):'',visual:visual||'idle',chat:String(state?.active||''),liveId:live?.id||'',chip,question:visual==='listening'&&isQuestion(live?.text),
      // A reply counts once it is complete: streamed replies finish later under the same id.
      doneId:last?.role==='assistant'&&last.status!=='streaming'&&last.status!=='checkpoint'?String(last.id||''):'',
      doneMs:last?.role==='assistant'&&Number.isFinite(last.doneMs)?last.doneMs:null};
  }
  // prev and next are summaries. Returns the cues to play, in order, at most one per kind.
  function derive(prev,next){
    const cues=[];if(!next)return cues;
    const was=prev?.visual||'idle',now=next.visual,busy=now==='thinking'||now==='executing';
    // When Talby started working on this request; carried forward until the reply lands.
    next.busySince=busy?(prev?.busySince??next.at):(was==='thinking'||was==='executing')?(prev?.busySince??null):null;
    if(now==='listening'&&was!=='listening')cues.push('eye-contact');
    if(now==='executing'&&was!=='executing')cues.push('anticipate');
    if(now==='error'&&was!=='error')cues.push('startle');
    // Voice trouble ("I didn't catch that") gets a puzzled look, not an alarm.
    if(next.notice&&next.notice!==prev?.notice&&now!=='error')cues.push('puzzled');
    // The dictionary grew: Talby just learned a word from your correction.
    if(prev&&Number.isFinite(next.words)&&Number.isFinite(prev.words)&&next.words>prev.words)cues.push('aha');
    // A nod when the live intent chip first appears, or changes to a different action.
    if(now==='listening'&&next.chip&&next.chip!==(prev?.liveId===next.liveId?prev?.chip:''))cues.push('nod');
    // Only replies that finish while Talby is open count, so opening the app never celebrates.
    if(prev&&next.chat===prev.chat&&next.doneId&&next.doneId!==prev.doneId&&now!=='error'){
      cues.push('ripple');
      const took=Number.isFinite(next.doneMs)?next.doneMs:Number.isFinite(prev.busySince)?next.at-prev.busySince:null;
      if(next.kind==='undo')cues.push('wince');
      else if(Number.isFinite(took)&&took<PROUD_MS)cues.push('pride');
      else if(Number.isFinite(took)&&took>=RELIEF_MS)cues.push('relief');
    }
    return cues;
  }
  return {derive,summary,isQuestion,moodOf,TONES,PROUD_MS,RELIEF_MS};
});
