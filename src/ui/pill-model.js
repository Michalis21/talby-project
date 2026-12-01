'use strict';
// Staged shared view model for the next pill iteration. No execution authority.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.TalbyPillModel=factory();})(typeof globalThis==='object'?globalThis:this,()=>{
  const states=new Set(['accepted','running','waiting','completed','failed','cancelled']);
  const kinds=new Set(['browser-manage','history-search','bookmark-search','site-find','clip-history','task','plan','timer','timer-list','timer-cancel','app','website','note','file','analyze','report','export','search','ai','help','clarify','preference','mic-off','system','window','clipboard','screenshot','screen-text','research','notes','files','task','recurring','snippet','repeat','speak','briefing','app-search','schedule','weather','media','now-playing','stopwatch','folder-connections','folder-list','folder-read','folder-create','browser-tabs','browser-read','browser-click','browser-type','browser-scroll','desktop-windows','desktop-inspect','desktop-focus','desktop-position','desktop-split']);
  const id=value=>typeof value==='string'&&/^[A-Za-z0-9:-]{1,100}$/.test(value);
  const clean=(value,max)=>typeof value==='string'?value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').slice(0,max):'';
  const finite=value=>typeof value==='number'&&Number.isFinite(value);
  function readTask(value){
    if(!value||value.version!==1||!id(value.taskId)||!Number.isSafeInteger(value.sequence)||value.sequence<1||!states.has(value.status)||!kinds.has(value.kind)||!finite(value.updatedAt)||value.updatedAt<0)return null;
    const step=value.step;if(step!==null&&step!==undefined&&(!Number.isSafeInteger(step.current)||!Number.isSafeInteger(step.total)||step.current<1||step.total<step.current||step.total>20))return null;
    return {version:1,taskId:value.taskId,sequence:value.sequence,status:value.status,kind:value.kind,message:clean(value.message,320),updatedAt:value.updatedAt,step:step?{current:step.current,total:step.total}:null};
  }
  function readTimers(values,now){
    if(!Array.isArray(values)||!finite(now))return [];
    const seen=new Set(),result=[];
    for(const value of values.slice(0,100)){
      if(!value||!id(value.id)||seen.has(value.id)||value.fired===true||!finite(value.seconds)||value.seconds<1||value.seconds>86400||!finite(value.due)||value.due<0||typeof value.paused!=='boolean'&&value.paused!==undefined||value.paused&&(!finite(value.remainingMs)||value.remainingMs<0||value.remainingMs>86400000))continue;
      seen.add(value.id);const remainingMs=value.paused?value.remainingMs:Math.max(0,value.due-now);
      result.push({id:value.id,label:value.reminder?clean(value.label,100)||'Reminder':'Timer',remainingMs,paused:value.paused===true,due:value.due,seconds:value.seconds,progress:Math.max(0,Math.min(1,remainingMs/(value.seconds*1000)))});
    }
    return result.sort((a,b)=>Number(a.paused)-Number(b.paused)||a.remainingMs-b.remainingMs||a.id.localeCompare(b.id)).slice(0,12);
  }
  function clock(milliseconds){const seconds=Math.ceil(Math.max(0,finite(milliseconds)?milliseconds:0)/1000),hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60),rest=seconds%60;return (hours?hours+':'+String(minutes).padStart(2,'0'):String(minutes).padStart(2,'0'))+':'+String(rest).padStart(2,'0');}
  function model(state={},now=Date.now()){
    const task=readTask(state.task),timers=readTimers(state.timers,now),phase=state.voice?.phase,voiceActive=['starting','capturing','transcribing','review'].includes(phase);
    let primary;
    if(voiceActive)primary={type:'voice',phase,label:({starting:'Preparing your microphone',capturing:'Listening',transcribing:'Turning speech into words',review:'Review the captured words'})[phase],detail:clean(state.voice?.notice,320)};
    else if(state.browser?.approval&&id(state.browser.approval.id))primary={type:'approval',label:'Browser action needs your review',detail:'Open Talby to review the exact action.'};
    else if(state.desktop?.focusRequest&&id(state.desktop.focusRequest.id)&&Number.isSafeInteger(state.desktop.focusRequest.index)&&state.desktop.focusRequest.index>0&&finite(state.desktop.focusRequest.expiresAt)&&state.desktop.focusRequest.expiresAt>now)primary={type:'focus',request:{id:state.desktop.focusRequest.id,index:state.desktop.focusRequest.index},label:'Bring window '+state.desktop.focusRequest.index+' forward',detail:'Windows needs your click. Earlier steps will not run again.'};
    else if(task&&(['accepted','running','waiting','failed'].includes(task.status)||task.status==='completed'&&now-task.updatedAt<5000&&task.kind!=='timer'))primary={type:'task',task,label:task.message||({accepted:'Ready to start',running:'Working',waiting:'Your input is needed',completed:'Done',failed:'The action could not be completed'})[task.status],detail:task.step?'Step '+task.step.current+' of '+task.step.total:''};
    else if(timers.length)primary={type:'timer',timer:timers[0],label:timers[0].label,detail:timers[0].paused?'Paused':'Running on this computer'};
    else primary={type:'ready',label:clean(state.message,160)||'Ready when you are',detail:''};
    return {version:1,primary,timers,task,busy:state.requestPending===true||['accepted','running'].includes(task?.status),queued:Number.isSafeInteger(state.voice?.queue?.length)?Math.min(3,state.voice.queue.length):0};
  }
  return {model,readTask,readTimers,clock,kinds:[...kinds]};
});
