'use strict';
(()=>{
  const $=id=>document.getElementById(id),esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));let latest={state:'off',enabled:false,shared:[],approval:null},switching=null;
  async function action(value){
    const error=$('browser-error');
    setText(error,'');
    try{return await window.talby.browser(value);}
    catch(failure){if(ownsModal(error))setText(error,failure.message);return null;}
  }
  function mount(host){
    if(!window.talby.browser){host.innerHTML='<h3>Chrome</h3><p>The browser connection runs in the Windows app.</p>';return;}
    host.innerHTML=`<div class="access-section-heading chrome-access-heading"><h3>Chrome access</h3><span id="browser-state" role="status" class="access-badge">Off</span></div>
      <p class="access-note" id="chrome-share-help">Choose which tabs to share. Setup opens Chrome and copies the extension folder path.</p>
      <div class="access-row-actions">
        <button type="button" class="primary-button" id="browser-legacy-setup" aria-describedby="chrome-share-help">Connect Chrome</button>
        <button type="button" class="text-button" id="browser-disconnect" hidden>Turn off all Chrome access</button>
      </div>
      <p id="browser-error" class="inline-error" role="alert"></p>
      <div id="browser-install" hidden></div>
      <div id="browser-shared"></div>
      <label class="chrome-access-label" for="chrome-access"><b>Separate Chrome window</b><input id="chrome-access" type="checkbox" role="switch" aria-describedby="chrome-access-help browser-status"><span class="chrome-access-track" aria-hidden="true"></span></label>
      <p id="chrome-access-help" class="access-note">Use Chrome without an extension. Talby can read pages in this window. Clicks and typing need your approval.</p>
      <p id="browser-status" class="access-note" aria-live="polite"></p>`;
    $('chrome-access').onchange=async event=>{
      if(switching!==null)return;
      const toggle=event.currentTarget,enabled=toggle.checked,focused=document.activeElement===toggle;
      switching=enabled;render();
      try{await action(enabled?{action:'workspace',enabled}:{action:'stop-workspace'});}
      finally{
        switching=null;render();
        if(focused&&ownsModal(toggle)&&document.activeElement===document.body)toggle.focus({preventScroll:true});
      }
    };
    $('browser-legacy-setup').onclick=async event=>{
      const button=event.currentTarget;button.disabled=true;
      button.textContent='Opening Chrome…';
      try{
        const result=await action({action:'setup'});
        if(!result||!button.isConnected)return;
        latest=result;render();
        if(result.extensionConnected||!await action({action:'copy-path'}))return;
        if(!button.isConnected||!latest.extensionEnabled)return;
        if(await action({action:'open-extensions'})&&button.isConnected)window.TalbyChromeGuide.opened();
      }finally{
        button.disabled=false;button.textContent='Connect Chrome';
        if(button.isConnected&&document.activeElement===document.body)($('chrome-guide-next')||button).focus();
      }
    };
    $('browser-disconnect').onclick=async event=>{
      const button=event.currentTarget;button.disabled=true;
      try{const state=await action({action:'disable'});if(state&&button.isConnected){latest=state;render();$('browser-legacy-setup').focus();}}
      finally{button.disabled=false;}
    };
    render();
  }
  function render(){
    if(!ownsModal($('browser-state')))return;
    const data=latest,toggle=$('chrome-access'),extensionEnabled=data.extensionEnabled??(data.enabled&&!data.workspace);
    const busy=switching!==null||!!data.workspaceStarting;
    toggle.checked=Boolean(data.workspace);toggle.disabled=busy;
    $('access-browser').setAttribute('aria-busy',String(busy));
    const linked=extensionEnabled && (data.extensionConnected??(data.workspace?0:data.connected))>0;
    const shared=linked && data.shared?.length>0;
    setText($('browser-state'),switching===false?'Turning off…':busy?'Opening…':data.proof==='probe-failed'||data.state==='error'?'Check connection':
      data.proof==='ready'&&(shared||data.workspace)?'Connected':shared?'Tab shared':linked?'Extension linked':extensionEnabled?'Setup incomplete':data.proof==='ready'?'Connected':data.workspace?'Separate window on':'Off');
    setText($('browser-status'),(['ready','probe-failed'].includes(data.proof)&&data.proofMessage)||data.message||(data.workspace?'Only pages in the separate window are available through this switch.':extensionEnabled?'Separate window off.':'Chrome access is off.'));
    $('browser-disconnect').hidden=!data.enabled;
    setText($('chrome-share-help'),shared?'Choose an authorized tab below. Read only allows viewing. Interactions still require approval.':
      linked?'Open the Talby extension on a regular web page and choose Share this tab. Choose Read only to start.':
      extensionEnabled?'Finish setup in the Chrome profile you want to use. No regular tabs are available yet.':
      'Choose which tabs to share. Setup opens Chrome and copies the extension folder path.');
    $('browser-legacy-setup').hidden=!!extensionEnabled;
    $('browser-install').hidden=!extensionEnabled||shared;
    window.TalbyChromeGuide?.update({...data,enabled:extensionEnabled,connected:data.extensionConnected??(data.workspace?0:data.connected)});
    const list=$('browser-shared'),key=JSON.stringify([data.selected,data.shared,!!data.connected,!!data.workspace,linked]);if(list.dataset.key===key)return;const focused=document.activeElement?.id;list.dataset.key=key;list.replaceChildren();if(!data.shared?.length||(!linked&&!data.workspace))return;
    const label=document.createElement('label');label.className='field';label.textContent='Current shared tab';const select=document.createElement('select');select.id='browser-selected-tab';select.setAttribute('aria-label','Current shared tab');for(const grant of data.shared){const option=document.createElement('option');option.value=grant.id;option.textContent=grant.title+' · '+(grant.mode==='interact'?'Interactions':'Read only');option.selected=grant.id===data.selected;select.append(option);}
    select.onchange=async()=>{
      select.disabled=true;
      if(!await action({action:'select',id:select.value})&&ownsModal(select))select.value=latest.selected||'';
      select.disabled=false;
    };
    label.append(select);
    const read=document.createElement('button');read.className='secondary-button';read.id='browser-read-page';read.textContent='Read shared page';
    read.onclick=async()=>{
      read.disabled=true;setText($('browser-error'),'');
      try{await window.talby.command('Read the shared page');if(ownsModal(list))closeModal();}
      catch(error){if(ownsModal(list))setText($('browser-error'),error.message);}
      finally{read.disabled=false;}
    };
    list.append(label,read);
    if(focused==='browser-selected-tab')select.focus();else if(focused==='browser-read-page')read.focus();
  }
  function review(){
    const approval=latest.approval;if(!approval)return;
    openModal('Review this browser action',`<div id="browser-approval" data-id="${esc(approval.id)}"><p class="dialog-copy">${approval.action==='type'?'Update a field':approval.action==='fill'?'Fill in the form':'Click an item'} on <b>${esc(approval.url)}</b></p><div class="browser-target"><span>${approval.action==='type'?'Field':approval.action==='fill'?'Fields':'Target'}</span><b>${esc(approval.label)}</b>${approval.action==='type'||approval.action==='fill'?`<pre dir="auto">${esc(approval.value)}</pre><small>${approval.action==='fill'?'Talby types these values and presses nothing. Some pages save field changes automatically.':'Some pages save field changes automatically.'}</small>`:''}</div><p class="dialog-copy">${approval.action==='fill'?'This approval applies once to these fields on this page.':'This approval applies once to this page item.'} Changed or protected targets are rejected.</p><p class="inline-error" id="browser-approval-error" role="alert"></p><div class="dialog-actions"><button class="secondary-button" id="browser-deny">Cancel action</button><button class="primary-button" id="browser-allow">Allow once</button></div></div>`);
    const card=$('browser-approval'),error=$('browser-approval-error'),deny=$('browser-deny'),allow=$('browser-allow');
    const expire=()=>{
      if(!ownsModal(card)||card.dataset.pending||card.dataset.expired)return;
      const focused=card.contains(document.activeElement);
      card.dataset.expired='true';
      card.innerHTML='<p class="dialog-copy" tabindex="-1" role="status">This approval expired. Read the page again to review a fresh target.</p>';
      if(focused)card.firstElementChild.focus();
    };
    const expires=approval.expiresAt;
    if(Number.isFinite(expires)){
      const until=document.createElement('p');until.className='dialog-copy';
      until.textContent='Review by '+new Date(expires).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})+'.';
      error.before(until);
      const timeout=setTimeout(expire,Math.max(0,expires-Date.now()));
      card.closest('dialog').addEventListener('close',()=>clearTimeout(timeout),{once:true});
    }
    async function decide(allowed){
      if(card.dataset.pending||card.dataset.expired||latest.approval?.id!==approval.id)return;
      if(Number.isFinite(expires)&&Date.now()>=expires){expire();return;}
      card.dataset.pending='true';deny.disabled=allow.disabled=true;setText(error,'');
      try{await window.talby.browser({action:'approve',id:approval.id,allowed});if(ownsModal(card))closeModal();}
      catch(failure){if(ownsModal(card))setText(error,failure.message);}
      finally{delete card.dataset.pending;deny.disabled=allow.disabled=false;if(Number.isFinite(expires)&&Date.now()>=expires)expire();}
    }
    deny.onclick=()=>decide(false);allow.onclick=()=>decide(true);deny.focus();
  }
  function update(state){
    latest=state.browser||{state:'off',enabled:false,shared:[],approval:null};render();
    const host=$('browser-approval');
    if(ownsModal(host)&&host.dataset.id!==latest.approval?.id&&!host.dataset.expired){
      const focused=host.contains(document.activeElement);host.dataset.expired='true';
      host.innerHTML='<p class="dialog-copy" tabindex="-1" role="status">This approval is no longer active. Read the page again to request a new action.</p>';
      if(focused)host.firstElementChild.focus();
    }
  }
  function refresh(data){
    if(!ownsModal($('browser-state'))||!data||typeof data!=='object')return;
    latest=data;render();
  }
  window.TalbyBrowser=Object.freeze({mount,update,review,refresh});
})();
