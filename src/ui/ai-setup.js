'use strict';
(()=>{
  const byId=id=>document.getElementById(id),host=byId('ai-setup');if(!host)return;
  const start=byId('ai-setup-start'),pause=byId('ai-setup-pause'),progress=byId('ai-setup-progress'),errorMessage=byId('ai-setup-error');
  let state,starting=false,pausing=false,error='';
  function render(){
    if(!state)return;
    const d=state.onDevice||{},downloading=d.state==='downloading',paused=d.state==='paused',loading=d.state==='loading',failed=d.state==='error';
    const showingAction=Boolean(state.interaction?.task?.actions?.length);
    // An Ollama model already on this PC answers without any download.
    const o=state.intelligence?.ollama,ollamaReady=state.intelligence?.localEngine!=='built-in'&&o?.state==='ready'&&Boolean(o.model);
    host.hidden=!state.native||Boolean(state.account?.signedIn)||ollamaReady||(d.installed&&!failed&&!loading&&d.state!=='installed')||
      (showingAction&&!downloading&&!paused&&!loading&&!failed);
    if(host.hidden)return;
    setText(byId('ai-setup-title'),downloading?'Downloading on-device AI':paused?'Download paused':failed?'On-device AI needs attention':loading?'Starting on-device AI':'Ask Talby, without signing in.');
    const p=d.download,known=p&&Number.isFinite(p.received)&&Number.isFinite(p.total)&&p.total>0;
    const percent=known?Math.floor(100*Math.max(0,Math.min(1,p.received/p.total))):null;
    setText(byId('ai-setup-detail'),downloading?(known?(p.stage==='runtime'?'Preparing the engine':'Downloading your on-device AI')+' · '+percent+'%':'Preparing your download…'):paused?(known?percent+'% downloaded. Resume when you’re ready.':'Your progress is saved. Resume when you’re ready.'):failed||loading?d.message:'Enable on-device AI once. A 2.5 GB download, then your questions stay on this computer.');
    progress.hidden=!downloading&&!(paused&&known);
    if(known)progress.value=percent;else progress.removeAttribute('value');
    start.hidden=downloading;start.disabled=starting||loading;
    setText(start,starting||loading?'Starting…':paused?'Resume download':failed?'Try again':'Enable AI');
    pause.hidden=!downloading;pause.disabled=pausing;
    setText(pause,pausing?'Pausing…':'Pause download');
    setText(errorMessage,failed&&error===d.message?'':error);
  }
  async function request(action){
    const isPause=action==='pause-local';
    if(isPause?pause.disabled:start.disabled)return;
    if(isPause)pausing=true;else starting=true;
    error='';render();
    try{await window.talby.account(action);}
    catch(failure){error=failure.message;}
    finally{if(isPause)pausing=false;else starting=false;render();}
  }
  start.onclick=()=>request('install-local');pause.onclick=()=>request('pause-local');
  window.TalbySetup={update(next){state=next;render();}};
})();
