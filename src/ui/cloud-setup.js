'use strict';
// "Scan to set up" (personalization, chapter A): a code for the phone, a live link, a timed first answer, and a red
// warning before skipping. The key itself is handled in the main process and never read back here.
window.TalbyCloudSetup=(()=>{
  const $=id=>document.getElementById(id);
  const plain=e=>String(e?.message||e).replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/,'');
  let timer=null,run=0,connected=false,proof=null;
  const markup=()=>`<div class="cloud-setup" id="cloud-setup" data-phase="loading">
    <p class="cloud-need" id="cloud-need"><i aria-hidden="true"></i><span>Put your phone on the <strong>same Wi-Fi</strong> as this PC</span></p>
    <div class="cloud-scan" id="cloud-scan">
      <div class="cloud-qr" id="cloud-qr" role="img" aria-label="Code to scan with your phone"></div>
      <ol class="cloud-how"><li><strong>Scan</strong> with your phone camera</li><li><strong>Create</strong> your free key at Groq</li><li><strong>Paste</strong> it on the phone. Done.</li></ol>
    </div>
    <ol class="cloud-track" aria-label="Connection progress"><li data-at="phone">Phone linked</li><li data-at="checking">Key checked</li><li data-at="connected">Cloud on</li></ol>
    <p class="cloud-status" id="cloud-status" role="status">Making your code…</p>
    <div class="cloud-proof" id="cloud-proof" hidden><p class="cloud-proof-text" id="cloud-proof-text" aria-live="polite"></p><small id="cloud-proof-time"></small></div>
    <div class="cloud-fallback" id="cloud-fallback">
      <button type="button" class="onboard-secondary" id="cloud-here">Do it on this PC instead</button>
      <button type="button" class="onboard-secondary" id="cloud-again" hidden>Show a new code</button>
      <details id="cloud-paste"><summary>Paste a key by hand</summary><ol class="cloud-guide"><li>Press <b>Do it on this PC instead</b> and sign in to Groq.</li><li>Press <b>Create API Key</b>, then <b>Copy</b>.</li><li>Talby picks it up. If it doesn’t, paste it here.</li></ol>
        <div class="cloud-paste-row"><input type="password" id="cloud-key" autocomplete="off" aria-label="Groq key" placeholder="gsk_…"><button type="button" class="onboard-secondary" id="cloud-connect">Connect</button></div></details>
    </div>
    <p class="cloud-fine">Groq is a separate free service for people <strong>18 or older</strong>. If Windows asks about network access for Talby, allow it on private networks.</p>
    <p class="cloud-error" id="cloud-error" role="alert"></p>
  </div>`;
  const SAY={waiting:'Waiting for your phone…',phone:'Phone linked. Paste the key there.',checking:'Checking the key with Groq…',connected:'Cloud is on.','no-network':'Your phone can’t reach this PC right now. Use this PC instead.',expired:'That code timed out. Show a new one.',off:''};
  function show(state){
    const box=$('cloud-setup');if(!box)return;
    const phase=state.connected?'connected':state.phase;
    box.dataset.phase=phase;
    const status=$('cloud-status');if(status.textContent!==SAY[phase])status.textContent=SAY[phase]||'';
    const order=['phone','checking','connected'],at=order.indexOf(phase);
    box.querySelectorAll('.cloud-track li').forEach((li,i)=>li.classList.toggle('done',i<=at));
    if(state.qr){const code=$('cloud-qr');if(code.dataset.url!==state.url){code.dataset.url=state.url;const n=state.qr.size;code.innerHTML=`<svg viewBox="-3 -3 ${n+6} ${n+6}" shape-rendering="crispEdges" aria-hidden="true"><rect x="-3" y="-3" width="${n+6}" height="${n+6}" fill="#fff"/><path d="${state.qr.path}" fill="#06120e"/></svg>`;}}
    const off=phase==='no-network'||phase==='expired'||phase==='connected';
    $('cloud-scan').hidden=off;$('cloud-need').hidden=off;$('cloud-fallback').hidden=phase==='connected';
    $('cloud-again').hidden=phase!=='expired'&&phase!=='no-network';
    const next=box.closest('form')?.querySelector('footer [type=submit]');if(next&&next.textContent!=='Save')next.textContent=phase==='connected'?'Continue':'Skip for now';
    if(phase==='connected'&&!connected){connected=true;prove();}
  }
  // The first answer, timed, the moment the key lands: proof rather than a promise.
  async function prove(){
    const mine=run,box=$('cloud-proof'),text=$('cloud-proof-text');if(!box)return;
    box.hidden=false;
    if(!proof){text.textContent='Asking your cloud to say hello…';
      try{proof=await window.talby.cloudSetup({op:'proof'});}catch{if(mine===run)text.textContent='Connected. Your first answer will come with your first question.';return;}}
    if(mine!==run)return;
    text.textContent=proof.text;$('cloud-proof-time').textContent=`Your first cloud answer, in ${proof.seconds} s`;
  }
  async function ask(value){
    const mine=run,error=$('cloud-error');if(error)error.textContent='';
    try{const state=await window.talby.cloudSetup(value);if(mine===run&&state)show(state);}catch(e){if(mine===run&&$('cloud-error'))$('cloud-error').textContent=plain(e);}
  }
  function stop(){run++;clearInterval(timer);timer=null;connected=false;if(window.talby.cloudSetup)window.talby.cloudSetup({op:'stop'}).catch(()=>{});}
  function start(){
    if(!$('cloud-setup')||!window.talby.cloudSetup)return;
    run++;connected=false;clearInterval(timer);
    ask({op:'start'});
    const mine=run;timer=setInterval(()=>{if(mine!==run||!$('cloud-setup'))return clearInterval(timer);ask({op:'status'});},1000);
    $('cloud-here').onclick=async()=>{try{await window.talby.ownAI({op:'page',id:'groq'});$('cloud-status').textContent='Copy your key on Groq. Talby picks it up by itself.';$('cloud-paste').open=true;}catch(e){$('cloud-error').textContent=plain(e);}};
    $('cloud-again').onclick=()=>ask({op:'start'});
    const send=async()=>{const key=$('cloud-key').value;if(!key)return;$('cloud-error').textContent='';try{await window.talby.ownAI({op:'connect',id:'groq',key});await ask({op:'status'});}catch(e){$('cloud-error').textContent=plain(e);}};
    $('cloud-connect').onclick=send;$('cloud-key').onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();send();}};
  }
  // Red on purpose: skipping costs something real, and it should feel that way. “Set it up” holds the focus.
  function warn(skip){
    const box=$('cloud-setup');if(!box||$('cloud-warn'))return;
    const layer=document.createElement('div');layer.className='cloud-warn-layer';
    layer.innerHTML=`<div class="cloud-warn" id="cloud-warn" role="alertdialog" aria-modal="true" aria-labelledby="cloud-warn-title" aria-describedby="cloud-warn-text">
      <span class="cloud-warn-sign" aria-hidden="true">!</span><h2 id="cloud-warn-title">Skip the cloud?</h2><p id="cloud-warn-text"><strong>You won’t get Talby’s best.</strong> New tasks may simply not work.</p>
      <p class="cloud-warn-ask">You say “Turn off notifications in this app”</p>
      <ul><li class="without"><b>Without it</b> Talby may answer “I don’t know how to do that yet.”</li><li class="with"><b>With it</b> Talby reads the buttons and works it out.</li></ul>
      <div class="cloud-warn-actions"><button type="button" class="onboard-primary" id="cloud-keep">Set it up</button><button type="button" class="cloud-skip" id="cloud-skip">Skip anyway</button></div></div>`;
    const form=box.closest('form'),rest=[...form.children];rest.forEach(el=>el.inert=true);form.append(layer);
    const close=()=>{layer.remove();rest.forEach(el=>el.inert=false);};
    $('cloud-keep').onclick=()=>{close();$('cloud-here')?.focus();};
    $('cloud-skip').onclick=()=>{close();skip();};
    layer.onkeydown=event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();}else if(event.key!=='Tab'&&event.key!=='Enter'&&event.key!==' ')event.stopPropagation();};
    $('cloud-keep').focus();
  }
  return {markup,start,stop,warn,connected:()=>connected};
})();
