'use strict';
(()=>{
  const $=id=>document.getElementById(id),esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));let epoch=0;
  const connections=[['microphone','Microphone'],['chrome','Chrome'],['files','Files and folders'],['windows','Windows'],['google','Google account']];
  function focusConnection(section){
    const windows=$('desktop-choose')?.hidden?'desktop-enable':'desktop-choose';
    const target=$(({chrome:!$('browser-legacy-setup')?.hidden?'browser-legacy-setup':$('chrome-guide-next')?'chrome-guide-next':'chrome-access',files:'access-name',windows,microphone:'access-microphone',google:'google-access-connect'})[section]);
    const fallback=section==='google'?$('access-google')?.querySelector('h3'):null;
    const focus=target&&!target.disabled&&target.getClientRects().length?target:fallback;
    if(focus){
      if(focus.tagName==='H3')focus.tabIndex=-1;
      focus.focus({preventScroll:true});focus.scrollIntoView({block:'center'});
      return true;
    }
    return false;
  }
  function summarize(state){
    if(!ownsModal($('access-setup-list')))return;
    const browser=state.browser||{},windows=state.desktop||{},account=state.account||{},folders=state.access?.folders||[];
    const count=(total,unit)=>total+' '+unit+(total===1?'':'s');
    setText($('access-scope-files'),count(folders.length,'folder'));
    setText($('access-scope-browser'),browser.workspace?count(browser.shared?.length||0,'tab')+' · Talby Chrome':count(browser.shared?.length||0,'shared tab'));
    setText($('access-scope-windows'),count(windows.windows?.length||0,'window'));
    const labels={
      microphone:({ready:'Ready',loading:'Starting',reconnecting:'Reconnecting',error:'Needs attention',off:'Off'})[state.mic?.state]||'Checking',
      chrome:browser.proof==='ready'?'Connected':browser.proof==='probe-failed'?'Needs attention':browser.extensionConnected>0?'Connected':browser.workspace?'On':browser.workspaceStarting?'Connecting':browser.enabled?'Tab sharing ready':browser.state==='error'?'Needs attention':'Off',
      files:folders.length?folders.length+(folders.length===1?' folder connected':' folders connected'):'No folders connected',
      windows:windows.windows?.length?windows.windows.length+(windows.windows.length===1?' window connected':' windows connected'):windows.enabled?'Choose windows':'Off',
      google:account.signedIn?'Signed in · identity':account.verificationPending?'Verify connection':account.signingIn?'Waiting for Google':account.configured?'Available':'Service unavailable'
    };
    for(const [id] of connections)setText($('access-summary-'+id),labels[id]);
  }
  function error(message){setText($('access-error'),message);}
  function status(message){setText($('access-status'),message);}
  const current=(panel,token)=>token===epoch&&ownsModal(panel);
  async function load(focus,{preserveDraft=false,success=''}={}){
    const token=++epoch,panel=$('access-panel');
    if(!ownsModal(panel))return;
    const name=preserveDraft?$('access-name')?.value:undefined,mode=preserveDraft?$('access-mode')?.value:undefined;
    error('');panel.setAttribute('aria-busy','true');status('Reading folder access…');
    try{
      const data=await window.talby.access({action:'view'});
      if(!current(panel,token))return;
      render(data);
      if(name!==undefined)$('access-name').value=name;
      if(mode!==undefined)$('access-mode').value=mode;
      if(focus)($(focus)||$('access-choose'))?.focus();
      status(success);
    }catch(failure){
      if(!current(panel,token))return;
      status('');error(failure.message);
      if(!panel.querySelector('button')) {
        const retry=document.createElement('button');retry.className='secondary-button';
        retry.textContent='Retry loading folder access';retry.onclick=()=>load(retry.id);
        retry.id='access-retry';panel.replaceChildren(retry);retry.focus();
      }
    }
    finally{if(current(panel,token))panel.removeAttribute('aria-busy');}
  }
  async function change(value,focus,success){
    const token=++epoch,panel=$('access-panel');
    error('');status(value.action==='revoke'?'Removing folder access…':'Updating folder access…');
    try{await window.talby.access(value);if(current(panel,token))await load(focus,{preserveDraft:true,success});return true;}
    catch(failure){if(current(panel,token)){status('');error(failure.message);}return false;}
  }
  function render(data){
    $('access-panel').innerHTML=`<div class="access-intro"><span class="personal-symbol" aria-hidden="true">${window.TalbyVisual.icon('file')}</span><p>Local files<br><span>Browse the folders you choose, read text and tables, and create new notes when allowed. These tools process file contents on this device.</span></p></div><div class="access-section-heading"><h3 id="access-folders-title">Connected folders</h3><small>${data.folders.length} of 12</small></div><ul class="access-folders" id="access-folders" aria-labelledby="access-folders-title"></ul><form id="access-connect" class="access-connect"><label class="field">Display name <small>Optional. Uses the folder name by default.</small><input id="access-name" maxlength="60" placeholder="e.g. Project notes" autocomplete="off"></label><label class="field">Access level<select id="access-mode" aria-describedby="access-folder-rule"><option value="read">Read only</option><option value="create">Read & create new files</option></select></label><button class="primary-button" type="submit" id="access-choose">Choose folder…</button><p class="access-note" id="access-folder-rule">Choose a folder in Windows. Connected folder tools keep existing files intact.</p></form><div class="access-system"><h3>Microphone</h3><p>Use Windows settings to grant device access. Use Talby’s voice toggle to pause or resume local listening.</p><button class="secondary-button" id="access-microphone">Open Windows microphone settings</button></div><div class="access-system" id="access-desktop"></div>`;
    window.TalbyDesktop?.mount($('access-desktop'));
    const list=$('access-folders');if(!data.folders.length){const empty=document.createElement('li');empty.className='access-empty';empty.textContent='No folders connected. Choose one to get started.';list.append(empty);}
    for(const folder of data.folders){
      const row=document.createElement('li');row.className='access-folder';row.innerHTML=`<div class="access-folder-copy"><b>${esc(folder.label)}</b><span>${esc(folder.root)}</span></div><label class="sr-only" for="access-mode-${folder.id}">Access for ${esc(folder.label)}</label><select id="access-mode-${folder.id}"><option value="read"${folder.mode==='read'?' selected':''}>Read only</option><option value="create"${folder.mode==='create'?' selected':''}>Read & create</option><option value="organize"${folder.mode==='organize'?' selected':''}>Read, create & organize</option></select><div class="access-row-actions"><button class="secondary-button" id="access-browse-${folder.id}" aria-label="Browse ${esc(folder.label)}">Browse</button><button class="text-button" id="access-revoke-${folder.id}" aria-label="Remove access to ${esc(folder.label)}">Remove access</button></div>`;
      list.append(row);const select=$('access-mode-'+folder.id);select.onchange=async()=>{select.disabled=true;const saved=await change({action:'mode',id:folder.id,mode:select.value},select.id,'Updated access for '+folder.label+'.');if(select.isConnected){if(!saved)select.value=folder.mode;select.disabled=false;select.focus({preventScroll:true});}};
      $('access-browse-'+folder.id).onclick=()=>browse(folder,'');$('access-revoke-'+folder.id).onclick=async e=>{const button=e.currentTarget;button.disabled=true;await change({action:'revoke',id:folder.id},'access-name','Removed access to '+folder.label+'.');if(button.isConnected){button.disabled=false;button.focus({preventScroll:true});}};
    }
    $('access-connect').onsubmit=async event=>{
      event.preventDefault();
      const button=$('access-choose'),form=event.currentTarget;
      if(button.disabled)return;
      const fieldState=[...form.querySelectorAll('input,select')];
      fieldState.forEach(field=>field.disabled=true);
      button.disabled=true;form.setAttribute('aria-busy','true');error('');status('Choose a folder in the Windows picker.');
      try{
        const result=await window.talby.access({action:'connect',name:$('access-name').value,mode:$('access-mode').value});
        if(!ownsModal(form))return;
        if(result.cancelled)status('No folder connected.');
        else await load('access-browse-'+result.id,{success:'Folder connected.'});
      }catch(failure){if(ownsModal(form)){status('');error(failure.message);}}
      finally{button.disabled=false;fieldState.forEach(field=>field.disabled=false);form.removeAttribute('aria-busy');if(ownsModal(form))button.focus({preventScroll:true});}
    };
    $('access-microphone').onclick=async event=>{
      const button=event.currentTarget;button.disabled=true;error('');status('');
      try{await window.talby.access({action:'microphone-settings'});if(ownsModal(button))status('Opened Windows microphone settings.');}
      catch(failure){if(ownsModal(button))error(failure.message);}
      finally{button.disabled=false;}
    };
  }
  async function browse(folder,relative){
    const panel=$('access-panel'),token=++epoch;
    error('');status('Opening folder…');panel.setAttribute('aria-busy','true');
    try{const data=await window.talby.access({action:'browse',id:folder.id,relative});if(!current(panel,token))return;
      const location=relative?folder.label+' / '+relative:folder.label;
      const count=data.entries.length;
      panel.innerHTML=`<button class="text-button" id="access-back"><span aria-hidden="true">←</span> Connected folders</button><div class="access-section-heading"><h3 id="access-location" tabindex="-1">${esc(location)}</h3><small>${count}${data.truncated?'+':''} ${count===1?'entry':'entries'}</small></div><ul class="access-files" id="access-file-list" aria-labelledby="access-location"></ul>${data.truncated?'<p class="access-note">Showing the first 200 entries. Open a subfolder for a smaller list.</p>':''}${folder.mode==='create'?'<button class="secondary-button" id="access-new-note">Create a note here</button>':'<p class="access-note">Read-only access. Change the folder’s access level to create a new note.</p>'}`;
      $('access-back').onclick=()=>load('access-browse-'+folder.id);const list=$('access-file-list');if(!count){const empty=document.createElement('li');empty.textContent='This folder is empty.';list.append(empty);}
      if(relative){const up=document.createElement('button');up.className='text-button';up.textContent='↑ Parent folder';up.onclick=()=>browse(folder,relative.split('/').slice(0,-1).join('/'));list.before(up);}
      for(const entry of data.entries){const row=document.createElement('li'),name=document.createElement('span'),button=document.createElement('button');name.textContent=entry.name;button.className='text-button';const file=relative?relative+'/'+entry.name:entry.name;
        if(entry.kind==='folder'){button.textContent='Open';button.setAttribute('aria-label','Open folder '+entry.name);button.onclick=()=>browse(folder,file);}
        else if(entry.kind==='file'&&/\.(txt|md|csv|tsv|json)$/i.test(entry.name)){button.textContent='Read';button.setAttribute('aria-label','Read '+entry.name);button.onclick=()=>run('Read '+JSON.stringify(file)+' from '+JSON.stringify(folder.label));}
        else{const format=document.createElement('small');format.textContent=entry.kind==='link'?'Linked location':'Unsupported format';row.append(name,format);list.append(row);continue;}
        row.append(name,button);list.append(row);
      }
      if($('access-new-note'))$('access-new-note').onclick=()=>note(folder,relative);
      $('access-location').focus({preventScroll:true});$('access-back').scrollIntoView({block:'nearest'});status('');
    }catch(failure){if(current(panel,token)){status('');error(failure.message);}}
    finally{if(current(panel,token))panel.removeAttribute('aria-busy');}
  }
  function note(folder,relative){
    ++epoch;$('access-panel').removeAttribute('aria-busy');error('');status('');
    const location=relative?folder.label+' / '+relative:folder.label;
    $('access-panel').innerHTML=`<button class="text-button" id="access-note-back"><span aria-hidden="true">←</span> Back to folder</button><p class="dialog-copy" id="access-note-destination">Create a new text file in <b>${esc(location)}</b>. Choose an unused name.</p><form id="access-note-form" aria-describedby="access-note-destination"><label class="field">Filename<input id="access-note-name" maxlength="100" value="Talby note.txt" required></label><label class="field">Note<textarea id="access-note-text" rows="6" maxlength="6000" required></textarea></label><div class="dialog-actions"><button class="primary-button" type="submit">Create note</button></div></form>`;
    $('access-note-back').onclick=()=>browse(folder,relative);$('access-note-form').onsubmit=e=>{e.preventDefault();const name=$('access-note-name').value;if(/[\\/]/.test(name)){error('Choose a filename without directory separators.');return;}const file=relative?relative+'/'+name:name;run('Save note '+JSON.stringify($('access-note-text').value)+' as '+JSON.stringify(file)+' in '+JSON.stringify(folder.label));};$('access-note-name').focus();
  }
  async function run(command){
    if(command.length>8000){error('Shorten the note to keep the complete request under 8,000 characters.');return;}
    const panel=$('access-panel'),token=++epoch;
    const controls=[...panel.querySelectorAll('button,input,textarea')].map(control=>[control,control.disabled]);
    const focused=document.activeElement;
    controls.forEach(([control])=>control.disabled=true);error('');status('Submitting to Talby…');
    try{await window.talby.command(command);if(current(panel,token))closeModal();}
    catch(failure){if(current(panel,token)){status('');error(failure.message);}}
    finally{for(const [control,disabled] of controls)if(control.isConnected)control.disabled=disabled;if(current(panel,token)&&panel.contains(focused))focused.focus({preventScroll:true});}
  }
  // "Enable recommended access": one button that runs each normal permission flow in turn.
  function recommendedCard(){
    const R=window.TalbyRecommendedAccess;if(!R)return '';
    return `<section class="recommended-access" aria-labelledby="recommended-title"><h3 id="recommended-title">Recommended access</h3><p class="access-note">So requests don’t fail later for a missing permission. Windows and Google still ask you to confirm. You can turn anything off here at any time.</p><ul class="recommended-steps">${R.STEPS.map(s=>`<li><label><input type="checkbox" data-recommended="${s.id}" ${s.recommended?'checked':''}><span><b>${esc(s.title)}</b><small>${esc(s.why)}</small></span></label><small class="recommended-result" id="recommended-${s.id}" role="status"></small></li>`).join('')}</ul><button class="primary-button" type="button" id="recommended-run">Enable recommended access</button><p class="access-note" id="recommended-summary" role="status"></p></section>`;
  }
  function wireRecommended(autostart){
    const button=$('recommended-run');if(!button)return;
    const words={working:'Waiting for you…',granted:'Ready',skipped:'Skipped',pending:'Starting',blocked:'Needs attention',unavailable:'Not available'};
    button.onclick=async()=>{
      const ids=[...document.querySelectorAll('[data-recommended]:checked')].map(box=>box.dataset.recommended);
      if(!ids.length){setText($('recommended-summary'),'Choose at least one item.');return;}
      button.disabled=true;button.textContent='Setting up…';setText($('recommended-summary'),'');
      const api={snapshot:()=>window.talby.snapshot(),audio:on=>window.talby.audio(on),desktop:v=>window.talby.desktop(v),access:v=>window.talby.access(v),browser:v=>window.talby.browser(v),account:a=>window.talby.account(a)};
      try{
        const out=await window.TalbyRecommendedAccess.run(api,ids,(id,r)=>{const cell=$('recommended-'+id);if(!cell)return;cell.dataset.state=r.state;cell.textContent=`${words[r.state]||''}${r.message&&r.state!=='working'?' · '+r.message:''}`;
          if(r.fix==='microphone-settings'){const fix=document.createElement('button');fix.type='button';fix.className='link-button';fix.textContent='Open Windows microphone settings';fix.onclick=()=>window.talby.access({action:'microphone-settings'}).catch(e=>error(e.message));cell.append(' ',fix);}});
        if(!ownsModal(button))return;setText($('recommended-summary'),out.summary);
        window.talby.snapshot().then(s=>{if(ownsModal(button))update(s);},()=>{});load();
      }finally{if(ownsModal(button)){button.disabled=false;button.textContent='Run again';}}
    };
    if(autostart)button.focus({preventScroll:true});
  }
  async function open(section){
    if(!window.talby.access){openModal('Access & extensions',`<p class="dialog-copy">Connected folders and device permissions are available in the Windows app. This browser preview has no access to your files.</p>`);return;}
    openModal('Access & extensions',`<section class="access-overview"><div><h3>What Talby can access</h3><p>Choose a connection to review or revoke its access.</p></div><button class="secondary-button" type="button" id="access-setup" aria-expanded="false" aria-controls="access-setup-list">Manage access</button></section>${recommendedCard()}<dl class="access-scope-summary" aria-label="Current access"><div><dt>Files</dt><dd id="access-scope-files">Checking</dd></div><div><dt>Chrome</dt><dd id="access-scope-browser">Checking</dd></div><div><dt>Windows</dt><dd id="access-scope-windows">Checking</dd></div></dl><ul id="access-setup-list" class="access-setup-list" hidden>${connections.map(([id,name])=>`<li><button type="button" class="secondary-button" data-access-setup="${id}"><span>${name}</span><small id="access-summary-${id}">Checking</small></button></li>`).join('')}</ul><section id="access-browser" aria-label="Chrome access"></section><section id="access-google" class="access-system" aria-label="Google integration"></section><div class="access-feedback"><p id="access-error" class="inline-error" role="alert"></p><p id="access-status" class="access-note" role="status"></p></div><section id="access-panel"></section>`);
    const panel=$('access-panel');
    wireRecommended(section==='recommended');
    const setup=$('access-setup'),list=$('access-setup-list');
    setup.onclick=()=>{
      list.hidden=!list.hidden;setup.setAttribute('aria-expanded',String(!list.hidden));
      if(!list.hidden)list.querySelector('button')?.focus({preventScroll:true});
    };
    let requested=section;
    for(const button of list.querySelectorAll('button'))button.onclick=()=>{
      requested=button.dataset.accessSetup;
      if(focusConnection(requested))requested=null;
    };
    window.TalbyBrowser?.mount($('access-browser'));
    await Promise.all([
      load(),
      window.talby.snapshot().then(snapshot=>{if(ownsModal(panel))update(snapshot);},failure=>{if(ownsModal(panel))error(failure.message);})
    ]);
    if(!ownsModal(panel))return;
    if(requested)focusConnection(requested);
  }
  function update(state){
    summarize(state);
    const host=$('access-google');if(!host)return;
    const account=state.account||{};
    const key=JSON.stringify([account.configured,account.signedIn,account.verificationPending,account.signingIn,account.email]);
    if(host.dataset.key===key)return;
    const restoreFocus=host.contains(document.activeElement);
    host.dataset.key=key;
    host.innerHTML=`<div class="access-section-heading"><h3>Google</h3><span class="access-badge">${account.signedIn?'Connected':account.verificationPending?'Verify connection':account.configured?'Available':'Unavailable'}</span></div><p class="access-note">${account.signedIn?esc(account.email||'Verified Google account')+' · Identity only.':account.configured?'Use Google to sign in to Talby.':'Google sign-in requires a configured Talby service.'} Analytics, Gmail, Drive and Calendar access are separate capabilities.</p><p id="google-access-error" role="alert"></p>`;
    if(!account.configured){if(restoreFocus)focusConnection('google');return;}
    const button=document.createElement('button');
    const action=account.signedIn?'signout':account.verificationPending?'refresh':'signin';
    button.className='secondary-button';
    button.id='google-access-connect';
    button.textContent=account.signingIn?'Waiting for Google…':action==='signout'?'Disconnect Google':action==='refresh'?'Verify connection':'Connect Google';
    button.disabled=!!account.signingIn;
    button.onclick=async()=>{
      button.disabled=true;setText($('google-access-error'),'');
      try{await window.talby.account(action);const state=await window.talby.snapshot();if(ownsModal(host))update(state);}
      catch(e){if(ownsModal(host))setText($('google-access-error'),e.message);}
      finally{if(ownsModal(button)){button.disabled=false;if(document.activeElement===document.body)button.focus({preventScroll:true});}}
    };
    host.append(button);
    if(restoreFocus)focusConnection('google');
  }
  window.TalbyAccess=Object.freeze({open,update});
})();
