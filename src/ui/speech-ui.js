'use strict';
(()=>{
  let state=null,host=null,stopSample=null;
  const recording=()=>['starting','capturing'].includes(state?.voice?.phase)||state?.mic?.testing===true;
  const pending=new Set();
  const text=(id,value)=>setText(document.getElementById(id),value);
  function render(){
    if(!ownsModal(host)||!state)return;
    const assets=state.localSpeech||{},engine=state.mic?.inference,enabled=state.settings?.enhancedSpeech===true,busy=['downloading','verifying'].includes(assets.state);
    text('speech-install-status',assets.message||'Enhanced speech is optional.');
    text('speech-engine-status',state.mic?.state!=='ready'?(state.mic?.message||'Speech recognition is not ready.'):engine?.quality==='enhanced'?'Enhanced speech is active on this device.':enabled&&assets.installed?engine?.reason==='enhanced-loading'?'Enhanced speech is getting ready. Standard speech answers in the meantime.':engine?.reason?'Using standard speech because enhanced recognition is unavailable. Your audio remains on this computer.':'Enhanced speech is selected; compatibility is checked when voice starts.':'Standard speech is active when voice is enabled.');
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
  // Audition only installed voices. The engine owns saved voice preferences.
  function mountAudition(section){
    const sample=document.createElement('fieldset');
    sample.className='voice-sample';
    sample.innerHTML=`<legend>Hear a local voice</legend>
      <label for="sample-voice">Installed voice</label>
      <select id="sample-voice" disabled></select>
      <div class="sample-controls">
        <label>Speed <output id="sample-rate-value">1×</output><input id="sample-rate" type="range" min="0.5" max="2" step="0.1" value="1"></label>
        <label>Volume <output id="sample-volume-value">80%</output><input id="sample-volume" type="range" min="0" max="100" step="5" value="80"></label>
      </div>
      <p id="sample-line" dir="auto"></p>
      <button id="sample-play" type="button" class="secondary-button" disabled>Play sample</button>
      <p id="sample-info" role="status">Checking for voices on this device…</p>`;
    section.prepend(sample);
    const get=id=>sample.querySelector('#sample-'+id);
    const select=get('voice'),play=get('play'),info=get('info'),line=get('line');
    const rate=get('rate'),volume=get('volume'),synth=window.speechSynthesis;
    const hint='Preview only. To change the reading voice, ask Talby to list voices.';
    let current=null,choices=[],timeout;
    function fill(input){
      const fraction=(input.valueAsNumber-Number(input.min))/(Number(input.max)-Number(input.min));
      input.style.setProperty('--level',100*fraction+'%');
      input.setAttribute('aria-valuetext',input.value+(input===rate?' times speed':' percent'));
    }
    const clear=()=>{const mark=line.querySelector('mark');if(mark)mark.replaceWith(mark.textContent);};
    function finish(message){
      clearTimeout(timeout);current=null;clear();
      play.textContent='Play sample';info.textContent=message;
    }
    function stop(){
      if(!current)return;
      finish(hint);synth.cancel();
    }
    function describe(){
      stop();
      line.lang=choices[select.selectedIndex]?.lang||'en';
      line.textContent=/^el(?:-|$)/i.test(line.lang)?
        'Καλημέρα. Πώς μπορώ να σε βοηθήσω σήμερα;':'Good morning. What would you like to do today?';
    }
    function populate(){
      if(!sample.isConnected)return;
      const previous=select.value;
      choices=(synth?.getVoices()||[]).filter(v=>v.localService===true && /^(en|el)(-|$)/i.test(v.lang));
      select.replaceChildren(...choices.map(v=>new Option(v.name+' · '+v.lang,v.voiceURI)));
      if(choices.some(v=>v.voiceURI===previous))select.value=previous;
      select.disabled=play.disabled=!choices.length;
      describe();info.textContent=choices.length?hint:'No confirmed local English or Greek voice. Add one in your system speech settings.';
      line.hidden=!choices.length;
    }
    select.onchange=describe;
    for(const input of [rate,volume]){fill(input);input.oninput=()=>{
      fill(input);
      stop();
      get('rate-value').textContent=rate.value+'×';get('volume-value').textContent=volume.value+'%';
    };}
    play.onclick=()=>{
      if(current){stop();return;}
      if(synth.speaking||synth.pending||recording()){
        info.textContent='Wait for the current voice request to finish.';return;
      }
      const voice=choices[select.selectedIndex];
      if(!voice||!volume.valueAsNumber){info.textContent='Choose a voice and turn up the preview volume.';return;}
      const source=line.textContent,u=new SpeechSynthesisUtterance(source);
      u.voice=voice;u.lang=voice.lang;u.rate=rate.valueAsNumber;u.volume=volume.valueAsNumber/100;
      current=u;play.textContent='Stop sample';info.textContent='Preparing sample…';
      u.onstart=()=>{if(current===u){clearTimeout(timeout);info.textContent='Playing on this device.';
        timeout=setTimeout(()=>{
          if(current!==u)return;
          stop();info.textContent='Playback timed out. Try another installed voice.';
        },30000);}};
      u.onboundary=e=>{
        if(current!==u||e.name!=='word'||!Number.isInteger(e.charIndex)||e.charIndex<0||e.charIndex>=source.length)return;
        const start=e.charIndex,size=e.charLength||source.slice(start).match(/^\S+/u)?.[0].length;
        if(!size)return;
        const mark=document.createElement('mark');mark.textContent=source.slice(start,start+size);
        line.replaceChildren(source.slice(0,start),mark,source.slice(start+size));
      };
      u.onend=()=>{if(current===u)finish(hint);};
      u.onerror=()=>{if(current===u)finish('Playback stopped. Check your output device or choose another voice.');};
      timeout=setTimeout(()=>{if(current===u){stop();info.textContent='Playback did not start. Try another installed voice.';}},5000);
      try{synth.speak(u);}catch{u.onerror();}
    };
    const cleanup=()=>{
      if(stopSample===stop)stopSample=null;
      stop();synth?.removeEventListener('voiceschanged',populate);
      observer.disconnect();modal.removeEventListener('close',cleanup);
      window.removeEventListener('talby-playback-reset',reset);
    };
    const reset=()=>{if(current)finish(hint);};
    const modal=section.closest('dialog'),observer=new MutationObserver(()=>{if(!section.isConnected)cleanup();});
    observer.observe(document.getElementById('modal-content'),{childList:true});
    modal.addEventListener('close',cleanup);
    window.addEventListener('talby-playback-reset',reset);
    stopSample=stop;
    synth?.addEventListener('voiceschanged',populate);
    populate();
  }
  function mount(element){
    host=element;if(!host)return;host.className='access-system';host.innerHTML='<h3>Enhanced on-device speech</h3><p>A more capable Greek and English recognizer for compatible NVIDIA GPUs. Your audio stays on this computer. Standard speech remains available.</p><p>Optional one-time download: 2.6 GB · installed files: 3.1 GB. Choose a drive with at least 5 GB free. NVIDIA runtime license terms apply.</p><p><a id="speech-runtime-license" href="https://docs.nvidia.com/cuda/eula/index.html">NVIDIA runtime terms ↗</a> · <a id="speech-cudnn-license" href="https://docs.nvidia.com/deeplearning/cudnn/backend/v9.5.1/reference/eula.html">cuDNN terms ↗</a></p><p id="speech-install-status" role="status"></p><p id="speech-engine-status"></p><progress id="speech-install-progress" aria-label="Enhanced speech download" hidden></progress><p id="speech-download-detail"></p><p id="speech-install-error" class="inline-error" role="alert"></p><div class="access-row-actions"><button id="speech-install" data-needs-internet class="secondary-button" type="button">Enable enhanced speech…</button><button id="speech-pause" class="secondary-button" type="button" hidden>Pause download</button><button id="speech-mode" class="secondary-button" type="button" hidden></button></div>';
    if(state?.native&&host.closest('dialog'))mountAudition(host);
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
  window.TalbySpeech=Object.freeze({mount,update(value){state=value;if(recording())stopSample?.();render();}});
})();
