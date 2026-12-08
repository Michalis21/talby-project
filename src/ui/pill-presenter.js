'use strict';
// Presentation only: canonical messages and engine state remain authoritative.
(function(root,factory){const value=factory();if(typeof module==='object'&&module.exports)module.exports=value;else root.TalbyPill=value;})(typeof window!=='undefined'?window:globalThis,()=>{
  const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null;
  const graphemes=value=>segmenter?Array.from(segmenter.segment(String(value)),item=>item.segment):Array.from(String(value));
  function excerpt(value,limit=260){
    const text=String(value||'').trim(),parts=[];
    // Only segment the bounded preview. Full answers can be much longer and
    // remain canonical in the main application, not in this local reveal queue.
    for(const unit of segmenter?segmenter.segment(text):text){parts.push(typeof unit==='string'?unit:unit.segment);if(parts.length>limit)break;}
    if(parts.length<=limit)return {text,shortened:false};
    const candidate=parts.slice(0,limit).join('');
    const boundary=candidate.search(/\s+\S*$/u);
    // An excerpt never cuts through a word. A single unbroken token that cannot
    // fit is represented by the explicit main-app handoff rather than fragments.
    return {text:boundary<0?'':candidate.slice(0,boundary).trimEnd()+'…',shortened:true};
  }
  function fitExcerpt(value,limit,fits){
    const initial=excerpt(value,limit);if(fits(initial))return initial;
    let low=0,high=limit,result={text:'',shortened:!!value};
    while(low<=high){const middle=Math.floor((low+high)/2),candidate=excerpt(value,middle);if(fits(candidate)){result=candidate;low=middle+1;}else high=middle-1;}
    return result;
  }
  function project(state){
    const phase=state.voice?.phase,preview=state.voice?.preview,pending=state.interaction?.pending;
    const lastUser=(state.messages||[]).findLastIndex(m=>m.role==='user');
    const response=(state.messages||[]).slice(lastUser+1).filter(m=>m.role==='assistant').at(-1);
    const question=pending&&(state.messages||[]).find(m=>m.id===pending.messageId);
    const focus=state.desktop?.focusRequest,browserApproval=state.browser?.approval,policyApproval=state.extensionPolicy?.pending;
    const planReview=state.plan?.state==='review'&&Array.isArray(state.plan.steps)&&state.plan.steps.length?state.plan:null;
    const capturing=phase==='capturing'&&state.mic?.state==='ready'&&state.settings?.voiceEnabled!==false;
    const message=String(state.message||''),dictation=state.dictation||null;
    const dictationLive=dictation?.active===true&&['listening','executing'].includes(state.state);
    const dictationError=state.state==='error'&&!!dictation?.last&&/Copy last dictation/.test(message);
    const rewriteDone=!dictationLive&&state.state==='idle'&&/^Rewrote your selection in /u.test(message);
    const dictationDone=rewriteDone||!dictationLive&&state.state==='idle'&&/^(?:Typed \d+ words? into |Removed what Talby just typed in |Deleted the last (?:sentence|word) in |Replaced the last (?:sentence|word) in |Saved your writing style |Forgot your writing style|There is no saved writing style)/u.test(message);
    let mode=preview?'review':focus||browserApproval||policyApproval?'approval':capturing?'listening':dictationLive?(state.state==='executing'?'working':'listening'):phase==='starting'||phase==='transcribing'?'thinking':state.state==='executing'?'working':response?.status==='streaming'?'responding':pending||planReview?'approval':state.state==='error'?'error':state.requestPending?'thinking':dictationDone?'responding':response?'responding':'idle';
    const compact=mode==='idle'||state.interaction?.compact===true&&mode==='responding'&&response?.status!=='streaming'&&response?.status!=='interrupted'&&!state.requestPending;
    if(compact)mode='idle';
    const fromDictation=!compact&&!preview&&!policyApproval&&!pending&&(dictationLive&&!capturing||mode==='error'&&dictationError||mode==='responding'&&dictationDone&&response?.status!=='streaming');
    const errorText=mode==='error'&&!fromDictation&&!preview&&!pending&&message?message:'';
    // Live words while the person speaks (display only; the final transcript replaces them).
    const live=!compact&&mode==='listening'&&!preview&&state.voice?.live&&typeof state.voice.live.text==='string'?state.voice.live:null;
    const text=compact?'':live?live.text:fromDictation?message:errorText?errorText:preview?.text||policyApproval?.title||question?.text||pending?.question||response?.text||'';
    const id=live?'live:'+live.id:fromDictation?'dictation:'+message:errorText?'error:'+message:preview?'review:'+preview.id:policyApproval?'approval:'+policyApproval.id:pending?'question:'+pending.id+':'+(question?.id||pending.messageId||''):response?.id||'status';
    // A reviewed Write-mode draft: the answer on screen is the draft, and nothing has been typed yet.
    const draftReady=!compact&&!dictationLive&&!pending&&!preview&&!!dictation?.draft&&!!response&&response.id===dictation.draft.messageId&&response.status!=='streaming';
    return {draftReady,draftApp:draftReady?String(dictation.draft.app||''):'',mode,compact,text,id,live:!!live,response,pending,preview,focus,browserApproval,policyApproval,planReview,dictationError:mode==='error'&&dictationError,rewriteDone:fromDictation&&rewriteDone&&dictation?.original===true,fromDictation,phase,complete:response?.status!=='streaming',canCancel:!!(state.requestPending||pending||planReview||policyApproval||browserApproval||state.state==='waiting'||['starting','capturing','transcribing'].includes(phase))};
  }
  function safeLink(value){try{const url=new URL(value);return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password&&!/[\u0000-\u0020\u007f]/u.test(value)?url.href:null;}catch{return null;}}
  function createReveal({write,schedule,cancel,now,reduced=()=>false,onSettled=()=>{}}){
    let frame=null,key=null,target=[],shown=0,last=0,deadline=0,complete=true,disposed=false;
    function stop(){if(frame!==null)cancel(frame);frame=null;}
    function paint(){write(target.slice(0,shown).join(''),{complete:shown>=target.length,generating:!complete});}
    function tick(time){frame=null;if(disposed)return;const dt=Math.max(8,Math.min(50,time-(last||time-16)));last=time;const remaining=target.length-shown;const frames=Math.max(1,(deadline-time)/dt);shown=Math.min(target.length,shown+Math.max(2,Math.ceil(remaining/Math.min(7,frames))));paint();if(shown<target.length)frame=schedule(tick);else onSettled();}
    return {
      set(nextKey,text,options={}){
        if(disposed)return;const value=String(text||''),old=target.join('');complete=options.complete!==false;
        const next=graphemes(value);
        if(nextKey!==key){stop();key=nextKey;shown=0;last=0;}
        else if(!value.startsWith(old)){
          // Live words revised their tail: keep what still matches on screen and retype only the change.
          let same=0;while(same<Math.min(shown,next.length)&&target[same]===next[same])same++;shown=same;
        }
        target=next;
        if(reduced()||options.immediate){stop();shown=target.length;paint();onSettled();return;}
        if(shown===0&&target.length){shown=Math.min(target.length,14);paint();}
        if(shown<target.length){deadline=now()+(complete?140:110);if(frame===null)frame=schedule(tick);}else{paint();onSettled();}
      },
      flush(){stop();shown=target.length;paint();onSettled();},
      dispose(){disposed=true;stop();},
      inspect(){return {key,shown,target:target.length,pending:frame!==null,complete};}
    };
  }
  return {graphemes,excerpt,fitExcerpt,project,safeLink,createReveal};
});
