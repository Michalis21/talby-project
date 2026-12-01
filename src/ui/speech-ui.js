'use strict';
(()=>{
  let state=null,host=null;
  const pending=new Set();
  const text=(id,value)=>setText(document.getElementById(id),value);
  function render(){
    if(!ownsModal(host)||!state)return;
    const assets=state.localSpeech||{},engine=state.mic?.inference,enabled=state.settings?.enhancedSpeech===true,busy=['downloading','verifying'].includes(assets.state);
    text('speech-install-status',assets.message||'Standard on-device speech is available.');
    text('speech-engine-status',engine?.quality==='enhanced'?'Enhanced speech is active on this device.':enabled&&assets.installed?engine?.reason==='enhanced-loading'?'Enhanced speech is getting ready. Standard speech answers in the meantime.':engine?.reason?'Using standard speech because enhanced recognition is unavailable. Your audio remains on this computer.':'Enhanced speech is selected; compatibility is checked when voice starts.':'Standard speech is active when voice is enabled.');
    const progress=document.getElementById('speech-install-progress'),download=assets.download;
    const known=download&&Number.isFinite(download.total)&&download.total>0&&Number.isFinite(download.received);
    progress.hidden=!busy&&!(assets.state==='paused'&&known);
    if(known){
      const received=Math.min(download.total,Math.max(0,download.received));
      progress.max=download.total;progress.value=received;
      text('speech-download-detail',Math.floor(received/1048576)+' of '+Math.ceil(download.total/1048576)+' MiB downloaded');
    }else{progress.removeAttribute('value');text('speech-download-detail','');}
    const install=document.getElementById('speech-install'),pause=document.getElementById('speech-pause'),toggle=document.getElementById('speech-mode');
    install.hidden=assets.installed||busy;install.disabled=!state.native||pending.has('install');
    text('speech-install',pending.has('install')?'Opening setup…':assets.state==='paused'?'Resume speech download…':'Enable enhanced speech…');
    pause.hidden=!busy;pause.disabled=pending.has('pause');
    text('speech-pause',pending.has('pause')?'Pausing…':'Pause download');
    toggle.hidden=!assets.installed;toggle.disabled=busy||pending.has('enable');
    text('speech-mode',pending.has('enable')?'Updating…':enabled?'Use standard speech':'Use enhanced speech');
  }
  async function action(value){
    if(pending.has(value.action))return;
    const panel=host;
    pending.add(value.action);text('speech-install-error','');render();
    try{await window.talby.speech(value);}
    catch(error){if(ownsModal(panel))text('speech-install-error',error.message);}
    finally{pending.delete(value.action);render();}
  }
  function mount(element){
    host=element;if(!host)return;host.className='access-system';host.innerHTML='<h3>Enhanced on-device speech</h3><p>A more capable Greek and English recognizer for compatible NVIDIA GPUs. Your audio stays on this computer. Standard speech remains available.</p><p>Optional one-time download: 2.6 GB · installed files: 3.1 GB. Choose a drive with at least 5 GB free. NVIDIA runtime license terms apply.</p><p><a id="speech-runtime-license" href="https://docs.nvidia.com/cuda/eula/index.html">NVIDIA runtime terms ↗</a> · <a id="speech-cudnn-license" href="https://docs.nvidia.com/deeplearning/cudnn/backend/v9.5.1/reference/eula.html">cuDNN terms ↗</a></p><p id="speech-install-status" role="status"></p><p id="speech-engine-status"></p><progress id="speech-install-progress" aria-label="Enhanced speech download" hidden></progress><p id="speech-download-detail"></p><p id="speech-install-error" class="inline-error" role="alert"></p><div class="access-row-actions"><button id="speech-install" data-needs-internet class="secondary-button" type="button">Enable enhanced speech…</button><button id="speech-pause" class="secondary-button" type="button" hidden>Pause download</button><button id="speech-mode" class="secondary-button" type="button" hidden></button></div>';
    document.getElementById('speech-install').onclick=()=>action({action:'install'});document.getElementById('speech-pause').onclick=()=>action({action:'pause'});document.getElementById('speech-mode').onclick=()=>action({action:'enable',enabled:state.settings?.enhancedSpeech!==true});
    const diagnostics=document.createElement('p'),button=document.createElement('button'),detail=document.createElement('small');
    button.type='button';button.className='secondary-button';button.id='speech-diagnostics';button.textContent='Copy voice and action diagnostics';button.disabled=!state?.native;
    detail.textContent=' Local technical status only. No audio, conversation text, account details or automatic upload.';
    button.onclick=async()=>{
      button.disabled=true;text('speech-install-error','');
      try{await window.talby.voiceDiagnostics('copy');if(ownsModal(button))toast('Diagnostics copied.');}
      catch(error){if(ownsModal(button))text('speech-install-error',error.message);}
      finally{button.disabled=false;}
    };
    diagnostics.append(button,detail);host.append(diagnostics);
    for(const id of ['speech-runtime-license','speech-cudnn-license'])document.getElementById(id).onclick=event=>{event.preventDefault();window.talby.openLink?.(event.currentTarget.href).catch(error=>text('speech-install-error',error.message));};render();
  }
  window.TalbySpeech=Object.freeze({mount,update(value){state=value;render();}});
})();
