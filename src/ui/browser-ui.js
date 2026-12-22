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
    host.innerHTML=`<div class="access-section-heading chrome-access-heading"><label class="chrome-access-label" for="chrome-access"><b>Chrome access</b><input id="chrome-access" type="checkbox" role="switch" aria-describedby="chrome-access-help browser-status"><span class="chrome-access-track" aria-hidden="true"></span></label><span id="browser-state" class="access-badge">Off</span></div><p id="chrome-access-help" class="access-note">Open a dedicated Chrome window Talby can read. Clicks and text entry require your approval.</p><p id="browser-status" aria-live="polite"></p><div id="browser-shared"></div><details id="browser-optional" hidden><summary>Share a tab from your regular Chrome</summary><p>This requires the Talby extension and permission for the tab you choose.</p><button class="secondary-button" id="browser-legacy-setup">Set up tab sharing</button><div id="browser-install" hidden></div></details><p id="browser-error" class="inline-error" role="alert"></p>`;
    $('chrome-access').onchange=async event=>{
      if(switching!==null)return;
      const toggle=event.currentTarget,enabled=toggle.checked,focused=document.activeElement===toggle;
      switching=enabled;render();
      try{await action({action:'workspace',enabled});}
      finally{
        switching=null;render();
        if(focused&&ownsModal(toggle)&&document.activeElement===document.body)toggle.focus({preventScroll:true});
      }
    };
    $('browser-legacy-setup').onclick=async event=>{
      const button=event.currentTarget;button.disabled=true;
      try{await action({action:'setup'});}finally{button.disabled=false;}
    };
    render();
  }
  function render(){
    if(!ownsModal($('browser-state')))return;
    const data=latest,toggle=$('chrome-access'),extensionEnabled=data.extensionEnabled??(data.enabled&&!data.workspace);
    const busy=switching!==null||!!data.workspaceStarting;
    toggle.checked=Boolean(data.enabled);toggle.disabled=busy;
    $('access-browser').setAttribute('aria-busy',String(busy));
    setText($('browser-state'),switching===false?'Turning off…':busy?'Opening…':data.proof==='ready'?'Connected':data.proof==='probe-failed'?'Check connection':data.workspace?'On':data.state==='connected'?'Linked':extensionEnabled?'Bridge ready':data.state==='error'?'Check connection':'Off');
    setText($('browser-status'),(['ready','probe-failed'].includes(data.proof)&&data.proofMessage)||data.message||'Chrome access is off.');
    $('browser-optional').hidden=false;
    $('browser-legacy-setup').hidden=!!extensionEnabled;
    $('browser-install').hidden=!extensionEnabled;
    window.TalbyChromeGuide?.update({...data,enabled:extensionEnabled,connected:data.extensionConnected??(data.workspace?0:data.connected)});
    const list=$('browser-shared'),key=JSON.stringify([data.selected,data.shared,!!data.connected,!!data.workspace]);if(list.dataset.key===key)return;const focused=document.activeElement?.id;list.dataset.key=key;list.replaceChildren();if(!data.shared?.length){if(data.connected&&!data.workspace){const p=document.createElement('p');p.className='access-note';p.textContent='Connected. No tabs shared yet.';list.append(p);}return;}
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
    async function decide(allowed){
      if(card.dataset.pending)return;
      card.dataset.pending='true';deny.disabled=allow.disabled=true;setText(error,'');
      try{await window.talby.browser({action:'approve',id:approval.id,allowed});if(ownsModal(card))closeModal();}
      catch(failure){if(ownsModal(card))setText(error,failure.message);}
      finally{delete card.dataset.pending;deny.disabled=allow.disabled=false;}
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
  window.TalbyBrowser=Object.freeze({mount,update,review});
})();
