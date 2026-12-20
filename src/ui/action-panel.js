'use strict';

(()=>{
  const byId=id=>document.getElementById(id);
  const panel=byId('action-panel'),thread=byId('thread'),details=byId('action-plan-details');
  if(!panel)return;
  const steps=byId('action-plan-steps'),approval=byId('inline-approval'),signal=byId('tide-signal');
  const deny=byId('inline-approval-deny'),allow=byId('inline-approval-allow');
  const executions={planned:'Queued',checking:'Checking access',ready:'Ready',running:'Running',ran:'Ran',
    'not-run':'Skipped',stopped:'Stopped',uncertain:'Sent · uncertain'};
  const proofs={pending:'Pending',checking:'Checking',verified:'Verified',handoff:'Handoff',partial:'Partial',
    unchanged:'No change',recorded:'Recorded',unconfirmed:'Unconfirmed','input-needed':'Needs input',
    'not-applicable':'Not applicable'};
  const methods={'win32-window':'Windows checked the window','chrome-page-load':'Chrome checked the loaded page',
    'file-read-back':'File read back','timer-read-back':'Timer read back','chrome-current-page':'Chrome checked the shared page',
    'spotify-session':'Spotify session checked','browser-url-handoff':'The browser received the request',
    'chrome-approved-dispatch':'Chrome received the approved action',
    'chrome-scroll-offset':'Chrome checked the scroll position','folder-scoped-read':'Read from the connected folder',
    'local-state':'Checked local state','local-inventory':'Read from this device'};
  let taskId=null,sequence=null,current=null,inFlight=null;

  function text(node,value){
    if(node.textContent!==value)node.textContent=value;
  }

  function reviewFor(state,task){
    const browser=state.browser?.approval;
    if(browser&&task?.actions.length){
      return {id:browser.id,channel:'browser',expiresAt:browser.expiresAt,title:['type','fill'].includes(browser.action)?'Type in Chrome':'Click in Chrome',
        risk:'moderate',facts:[['Target',browser.label],['Site',browser.url],['Text',browser.value]]};
    }
    const pending=state.extensionPolicy?.pending;
    if(!pending||pending.taskId!==task?.taskId)return null;
    const review=pending.review||{};
    const recipient=review.recipient?.startsWith('No external')?'':review.recipient;
    return {id:pending.id,channel:'extension',title:pending.title,risk:pending.risk,
      facts:[['Target',review.target],['Action',pending.action?.text||review.data],
        ['Recipient',recipient],['After approval',review.reversibility]]};
  }

  const needsTrack=row=>row.proof==='partial'&&(
    row.method==='spotify-uri'||row.method==='spotify-search-results'||
    row.type==='spotify-find'||row.title==='Find a track in Spotify Desktop');

  function trackRecovery(item){
    const recovery=document.createElement('details');
    recovery.className='track-recovery';
    recovery.innerHTML='<summary>Correct title and artist</summary><div>'+
      '<label>Song title<input type="text" dir="auto" maxlength="140" autocomplete="off"></label>'+
      '<label>Artist<input type="text" dir="auto" maxlength="56" autocomplete="off"></label>'+
      '<button class="text-button" type="button">Review request</button></div>';
    const [title,artist]=recovery.querySelectorAll('input');
    const notice=item.querySelector('.action-result-error');
    recovery.querySelector('button').onclick=()=>{
      const composer=byId('command');
      if(composer.value.trim()){
        text(notice,'Send or clear your draft first.');composer.focus();return;
      }
      const missing=[title,artist].find(field=>!field.value.trim());
      if(missing){text(notice,'Enter the song title and artist.');missing.focus();return;}
      text(notice,'');
      composer.value='Play '+title.value.trim()+' by '+artist.value.trim()+' on Spotify';
      composer.dispatchEvent(new Event('input',{bubbles:true}));
      composer.focus();
    };
    return recovery;
  }

  function createStep(){
    const item=document.createElement('li');
    item.className='action-step';
    item.innerHTML=`<div class="action-step-description"><strong dir="auto"></strong><small dir="auto"></small></div>
      <div class="action-step-field"><span class="action-step-label">Execution</span> <span class="action-step-execution"></span></div>
      <div class="action-step-field"><span class="action-step-label">Verification</span> <span class="action-step-proof"></span></div>
      <div class="action-step-result" hidden><p class="action-method"></p>
        <details class="action-note" hidden><summary>Preview saved note</summary><p></p><pre dir="auto" tabindex="0" role="region" aria-label="Saved note text"></pre></details>
        <button type="button" class="text-button action-undo" hidden>Undo timer</button>
        <p class="inline-error action-result-error" role="alert"></p></div>`;
    item.querySelector('.action-undo').onclick=event=>undoTimer(event.currentTarget,item.querySelector('.action-result-error'));
    return item;
  }

  async function undoTimer(button,notice){
    if(button.disabled||!button.dataset.timerId)return;
    const focused=document.activeElement===button;
    button.disabled=true;
    text(button,'Removing timer…');
    text(notice,'');
    try{
      await window.talby.timerControl({id:button.dataset.timerId,action:'cancel'});
      if(focused&&(document.activeElement===button||document.activeElement===document.body))byId('command').focus({preventScroll:true});
    }catch(error){text(notice,error.message);}
    finally{button.disabled=false;text(button,'Undo timer');}
  }

  function renderSteps(state,task,review){
    const rows=task?.actions||[];
    const done=task?.status==='completed';
    const terminal=done||['failed','cancelled'].includes(task?.status);
    const verified=rows.filter(row=>row.proof==='verified').length;
    text(byId('action-panel-title'),rows.length>1?'Action plan':'Action');
    text(byId('action-step-count'),rows.length+(rows.length===1?' step':' steps'));
    text(byId('action-proof-count'),verified?verified+' verified':'');
    details.hidden=!rows.length;
    const track=done&&rows.length===1&&needsTrack(rows[0]);
    const status=track&&!review?'Playback not confirmed':review?'Approval needed':done?(rows.length&&verified===rows.length?'Verified':
      rows.some(row=>['handoff','partial','unconfirmed'].includes(row.proof))?'Finished with unverified steps':'Finished'):
      ({running:'In progress',waiting:'Waiting for input',failed:'Failed',cancelled:'Stopped'})[task?.status]||'Preparing';
    panel.dataset.phase=review?'approval':status==='Verified'?'verified':
      task?.status==='failed'?'error':task?.status||'accepted';
    text(byId('action-panel-status'),status);
    const explanation=byId('action-outcome-help');
    if(explanation){
      const reason=review?'Check the target and what will change before allowing this action.':
        track?'Choose the recording in Spotify or correct the title and artist below.':
        terminal&&rows.some(row=>row.proof==='unconfirmed'||row.proof==='handoff')?'Check the destination before trying again. Talby couldn’t confirm the final result.':
        terminal&&rows.some(row=>row.proof==='partial')?'Only part of the task was confirmed. Review the steps before continuing.':
        task?.status==='cancelled'&&verified?'Completed steps remain in place. Review the steps for available undo options.':'';
      text(explanation,reason);
      explanation.hidden=!reason;
    }

    for(const [index,row] of rows.entries()){
      const item=steps.children[index]||steps.appendChild(createStep());
      const execution=terminal&&row.execution==='planned'?'not-run':row.execution;
      const verification=execution==='not-run'&&row.proof==='pending'?'not-applicable':row.proof;
      item.dataset.execution=execution;
      text(item.querySelector('strong'),row.title);
      const target=item.querySelector('small');
      text(target,[row.target,row.risk==='high'?'High risk':row.risk==='moderate'?'Moderate risk':''].filter(Boolean).join(' · '));
      target.hidden=!target.textContent;
      const executed=item.querySelector('.action-step-execution'),proof=item.querySelector('.action-step-proof');
      const retry=done&&!review&&needsTrack(row);
      text(executed,retry?'Sent':review&&execution==='checking'?'Awaiting approval':executions[execution]||executions.planned);
      text(proof,retry?'Check track':proofs[verification]||proofs.pending);
      proof.dataset.proof=verification;
      const method=retry?(row.method==='spotify-search-results'?'Several recordings matched.':'Spotify received a request. Playback could not be verified.'):methods[row.method]||'';
      const result=item.querySelector('.action-step-result'),note=result.querySelector('.action-note'),undo=result.querySelector('.action-undo');
      text(result.querySelector('.action-method'),method);
      const recovery=result.querySelector('.track-recovery');
      if(retry&&!recovery)result.querySelector('.action-method').after(trackRecovery(item));
      if(!retry&&recovery){
        if(recovery.contains(document.activeElement))byId('command').focus();
        recovery.remove();text(result.querySelector('.action-result-error'),'');
      }
      const canUndo=row.timerId&&state.timers?.some(timer=>timer.id===row.timerId)&&
        state.extensionPolicy?.policies?.['talby.timer-cancel']!=='blocked';
      if((!canUndo&&document.activeElement===undo)||(!row.preview&&note.contains(document.activeElement)))
        details.querySelector('summary')?.focus({preventScroll:true});
      undo.dataset.timerId=canUndo?row.timerId:'';
      undo.hidden=!canUndo;
      note.hidden=!row.preview;
      if(row.preview){
        text(note.querySelector('pre'),row.preview.text);
        text(note.querySelector('p'),row.preview.truncated?'First 6,000 characters':'');
      }
      result.hidden=!method&&note.hidden&&undo.hidden;
    }
    while(steps.children.length>rows.length){
      if(steps.lastChild.contains(document.activeElement))details.querySelector('summary')?.focus({preventScroll:true});
      steps.lastChild.remove();
    }
  }

  let expiryTimer;
  function expired(review){
    if(current!==review||!Number.isFinite(review.expiresAt)||review.expiresAt>Date.now())return false;
    allow.disabled=deny.disabled=true;
    text(byId('inline-approval-error'),'Approval expired. Ask again to review the current page.');
    return true;
  }

  function renderApproval(next){
    if(next?.id===current?.id)return;
    const restore=approval.contains(document.activeElement)||
      (inFlight?.focused===true&&document.activeElement===document.body);
    clearTimeout(expiryTimer);
    current=next;
    approval.hidden=!next;
    if(!next){
      if(restore)byId('command')?.focus({preventScroll:true});
      return;
    }
    text(byId('inline-approval-title'),next.title);
    const risk=byId('inline-approval-risk');
    risk.dataset.risk=next.risk;
    text(risk,({low:'Low risk',moderate:'Moderate risk',high:'High risk'})[next.risk]||'');
    const facts=byId('inline-approval-facts');
    facts.replaceChildren();
    for(const [label,value] of next.facts){
      if(!value)continue;
      const row=document.createElement('div'),term=document.createElement('dt'),detail=document.createElement('dd');
      term.textContent=label;detail.textContent=value;detail.dir='auto';
      row.append(term,detail);facts.append(row);
    }
    setApprovalBusy(false);
    text(byId('inline-approval-error'),'');
    if(Number.isFinite(next.expiresAt)&&!expired(next))
      expiryTimer=setTimeout(()=>expired(next),next.expiresAt-Date.now());
  }

  function setApprovalBusy(busy,allowed){
    allow.disabled=busy;deny.disabled=busy;
    text(allow,busy&&allowed?'Allowing…':'Allow once');
    text(deny,busy&&!allowed?'Denying…':'Deny');
    allow.parentElement.setAttribute('aria-busy',String(busy));
  }

  async function choose(allowed){
    if(!current||inFlight?.id===current.id||expired(current))return;
    const review=current;
    inFlight={id:review.id,focused:approval.contains(document.activeElement)};
    setApprovalBusy(true,allowed);
    text(byId('inline-approval-error'),'');
    try{
      const response={action:'approve',id:review.id,allowed};
      if(review.channel==='browser')await window.talby.browser(response);
      else await window.talby.extensions({...response,remember:false});
    }catch(error){
      if(current===review&&!expired(review)){
        setApprovalBusy(false);
        text(byId('inline-approval-error'),error.message);
        if(inFlight.focused&&(document.activeElement===document.body||approval.contains(document.activeElement)))
          (allowed?allow:deny).focus({preventScroll:true});
      }
    }finally{if(inFlight?.id===review.id)inFlight=null;}
  }

  function update(state,follow){
    const task=state.interaction?.task;
    const visible=Boolean(task?.actions?.length);
    const review=visible?reviewFor(state,task):null;
    const changed=task?.sequence!==sequence||Boolean(review&&review.id!==current?.id);
    sequence=task?.sequence;
    if(taskId!==task?.taskId){
      if(steps.contains(document.activeElement))byId('command')?.focus({preventScroll:true});
      taskId=task?.taskId;
      steps.replaceChildren();
      details.open=visible;
    }
    panel.hidden=!visible;
    if(visible)renderSteps(state,task,review);
    renderApproval(review);
    if(visible&&changed&&follow&&!panel.contains(document.activeElement))thread.scrollTop=thread.scrollHeight;
    const phase=state.voice?.phase==='capturing'?'listening':
      ['starting','transcribing'].includes(state.voice?.phase)?'thinking':
        review?'approval':visible&&panel.dataset.phase==='verified'?'verified':state.state;
    signal.dataset.phase=phase;
    if(phase==='listening')level(state.mic?.level);
  }

  function level(value){
    if(signal.dataset.phase!=='listening')return;
    const amplitude=Math.min(1,Math.max(0,Number(value)||0));
    signal.style.setProperty('--tide-level',String(amplitude));
  }

  deny.onclick=()=>choose(false);
  allow.onclick=()=>choose(true);
  window.TalbyActionPanel={update,level};
})();
