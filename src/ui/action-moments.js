'use strict';
(()=>{
  const host=document.getElementById('action-moment');
  if(!host)return;
  const visual=window.TalbyActionVisuals;
  const families={
    'desktop-windows':'app','desktop-inspect':'app','desktop-focus':'app','desktop-position':'app','desktop-split':'plan',
    'browser-tabs':'website','browser-read':'website','browser-click':'website','browser-type':'website','browser-scroll':'website',
    'folder-connections':'file','folder-list':'file','folder-read':'file','folder-create':'note',
    app:'app','spotify-media':'app','spotify-find':'app',website:'website',timer:'timer',note:'note',file:'file',
    analyze:'analysis',report:'report',export:'export',search:'search',plan:'plan',ai:'voice'
  };
  const dock=document.createElement('div');
  dock.className='quick-action-dock';dock.setAttribute('role','group');dock.setAttribute('aria-label','Quick actions');
  host.before(dock);
  let state,kind='',dockKey='',dismissed='',settleKey='',settleAt=0,settleTimer,timerId,timerOperation;
  const composer=()=>document.getElementById('command');
  function show(element,visible){
    if(!visible&&element.contains(document.activeElement))composer()?.focus({preventScroll:true});
    element.hidden=!visible;
  }
  function renderDock(visible){
    show(dock,visible);
    if(!visible)return;
    const favorite=state.personal?.shortcuts?.[0],key=JSON.stringify([favorite?.id,favorite?.version,favorite?.name]);
    if(key===dockKey)return;
    dockKey=key;
    const actions=[
      {label:'Focus time',detail:'25-minute timer',family:'timer',command:'Set a timer for 25 minutes'},
      {label:favorite?.name||'Calculator',detail:favorite?'Run your Quicker Action':'Open the Windows app',family:favorite?'plan':'app',command:favorite?.name||'Open calculator'},
      {label:'What I know',detail:'What Talby has learned, and why',family:'note'}
    ];
    const focused=document.activeElement?.dataset.quickIndex;
    dock.replaceChildren();
    actions.forEach((action,index)=>{
      const button=document.createElement('button');
      button.type='button';button.className='quick-action-card';button.dataset.quickIndex=index;
      if(index===1&&favorite)button.title=action.label;
      button.innerHTML='<span class="quick-action-art" aria-hidden="true">'+visual.svg(action.family+'.ready')+'</span><span><b dir="auto">'+visual.escapeHTML(action.label)+'</b><small>'+visual.escapeHTML(action.detail)+'</small></span><span class="quick-action-arrow" aria-hidden="true">↗</span>';
      button.onclick=()=>action.command?send(action.command):window.TalbyPersonal.open();
      dock.append(button);
    });
    if(focused!==undefined)dock.children[Number(focused)]?.focus({preventScroll:true});
  }
  function timerButtons(timer){
    for(const button of host.querySelectorAll('.moment-actions button'))button.disabled=Boolean(timerOperation);
    const status=host.querySelector('.moment-detail');
    if(timerOperation?.id===timerId){
      setText(status,({pause:'Pausing timer…',resume:'Resuming timer…',extend:'Adding one minute…',cancel:'Cancelling timer…'})[timerOperation.action]);
    }else if(timer){
      setText(status,timer.paused?'Paused':timerRemaining(timer)>0?(Number.isFinite(timer.due)?'Rings at '+new Date(timer.due).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):'Counting down'):'Finishing…');
    }
    host.querySelector('.moment-actions').setAttribute('aria-busy',String(Boolean(timerOperation)));
  }
  async function controlTimer(button){
    if(timerOperation)return;
    const id=timerId,action=button.dataset.action,focused=document.activeElement===button;
    timerOperation={id,action};setText(host.querySelector('.moment-error'),'');timerButtons();
    try{await window.talby.timerControl({id,action});}
    catch(error){if(timerId===id)setText(host.querySelector('.moment-error'),error.message);}
    finally{
      timerOperation=null;
      if(kind==='timer')timerButtons(state.timers?.find(timer=>timer.id===timerId));
      if(focused&&(document.activeElement===document.body||document.activeElement===button)){
        const target=timerId===id&&!host.hidden&&button.isConnected?button:composer();
        target?.focus({preventScroll:true});
      }
    }
  }
  function renderTimer(timer){
    const changed=kind!=='timer'||timerId!==timer.id;
    if(changed){
      kind='timer';timerId=timer.id;
      host.innerHTML='<div class="moment-art" aria-hidden="true"></div><div class="moment-copy"><span class="moment-title" dir="auto"></span><span class="moment-clock" role="timer" aria-label="Time remaining"></span><p class="moment-detail" role="status"></p><p class="moment-error inline-error" role="alert"></p></div><div class="moment-actions"><button type="button" data-action="pause">Pause</button><button type="button" data-action="extend" aria-label="Add one minute">+1 min</button><button type="button" data-action="cancel" aria-label="Cancel this timer">Cancel</button></div>';
      for(const button of host.querySelectorAll('[data-action]'))button.onclick=()=>controlTimer(button);
    }
    const remaining=timerRemaining(timer),phase=timer.paused?'paused':'progress';
    host.dataset.phase=phase;
    setText(host.querySelector('.moment-title'),timerLabel(timer));
    setText(host.querySelector('.moment-clock'),formatCountdown(remaining));
    const toggle=host.querySelector('.moment-actions button');
    toggle.dataset.action=timer.paused?'resume':'pause';setText(toggle,timer.paused?'Resume':'Pause');
    const art=host.querySelector('.moment-art'),id=(timer.reminder?'reminder':'timer')+'.'+phase;
    const progress=Math.max(0,Math.min(1,remaining/Math.max(1000,timer.seconds*1000)));
    if(art.dataset.recipe!==id){art.dataset.recipe=id;art.innerHTML=visual.svg(id,{progress});}
    else art.querySelector('.viz-countdown')?.setAttribute('stroke-dashoffset',(100*(1-progress)).toFixed(3));
    timerButtons(timer);show(host,true);
  }
  function render(){
    if(!state||document.hidden)return;
    const timers=state.timers||[],currentTimer=timers.find(timer=>timer.id===timerId);
    const timer=((timerOperation||host.contains(document.activeElement))&&currentTimer)||[...timers].sort((a,b)=>Number(a.paused||false)-Number(b.paused||false)||(a.paused?a.remainingMs-b.remainingMs:a.due-b.due))[0];
    const voiceWorking=['starting','capturing','transcribing'].includes(state.voice?.phase);
    const working=taskBusy()||state.state==='listening'||voiceWorking;
    const hasPlan=Boolean(state.interaction?.task?.actions?.length);
    const settled=state.state==='success'&&Date.now()>=settleAt;
    renderDock(!hasPlan&&!timer&&!working&&(state.state==='idle'||settled));
    if(timer&&!working){renderTimer(timer);return;}
    timerId=null;
    if(hasPlan){show(host,false);kind='';return;}
    const family=voiceWorking?'voice':families[state.activity];
    const phase=visual.phaseFor(state.state),recipe=family+'.'+phase;
    const task=state.interaction?.task?.taskId||state.messages?.at(-1)?.taskId||state.messages?.at(-1)?.id||'';
    const key=JSON.stringify([state.active,task,recipe]);
    if(!family||state.state==='idle'||settled||dismissed===key){show(host,false);kind='';return;}
    if(kind!==key){
      kind=key;host.dataset.phase=phase;
      host.innerHTML='<div class="moment-art" aria-hidden="true">'+visual.svg(recipe,{values:state.visual?.values||[]})+'</div><div class="moment-copy"><span class="moment-title"></span><p class="moment-detail" dir="auto"></p><p class="moment-task-step" role="status" hidden></p></div><div class="moment-actions"><button type="button" data-dismiss aria-label="Hide action visualization">Hide</button></div>';
      host.querySelector('[data-dismiss]').onclick=()=>{dismissed=key;show(host,false);};
    }
    setText(host.querySelector('.moment-title'),visual.recipes.find(item=>item.id===recipe)?.title);
    setText(host.querySelector('.moment-detail'),state.message);
    const step=state.interaction?.task?.step,progress=host.querySelector('.moment-task-step');
    progress.hidden=!step||step.total<2;
    setText(progress,progress.hidden?'':step.completed+' of '+step.total+' steps completed');
    show(host,true);
  }
  function update(next){
    state=next;
    const key=next.state==='success'?JSON.stringify([next.active,next.interaction?.task?.taskId,next.messages?.at(-1)?.id,next.message]):'';
    if(key!==settleKey){
      settleKey=key;clearTimeout(settleTimer);
      if(key){settleAt=Date.now()+4000;settleTimer=setTimeout(render,4050);}
    }
    render();
  }
  window.TalbyMoments={update};
  const visibility=new IntersectionObserver(entries=>host.classList.toggle('moment-offscreen',!entries[0].isIntersecting));visibility.observe(host);
  const tick=setInterval(()=>{if(state?.timers?.length)render();},1000);
  document.addEventListener('visibilitychange',render);
  addEventListener('pagehide',()=>{clearInterval(tick);clearTimeout(settleTimer);visibility.disconnect();},{once:true});
})();
