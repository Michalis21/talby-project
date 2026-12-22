'use strict';
(()=>{
  const $=id=>document.getElementById(id),esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const policyNames={existing:'Default · keep current safeguards',allow:'Always allow this tool',ask:'Ask before acting',blocked:'Blocked'};
  const stateNames={available:'Available',connected:'Connected','awaiting-selection':'Choose resources','setup-required':'Setup required',unavailable:'Unavailable',error:'Check connection'};
  let latest={extensions:[],actions:[],extensionPolicy:{ready:false,policies:{},pending:null}},selected=null,filter='',category='all',effect='all',epoch=0,renderKey='';
  function error(message){setText($('extensions-error')||$('extension-approval-error'),message);}
  async function request(value){if(!window.talby.extensions)throw new Error('Extension controls are available in the Windows app.');return window.talby.extensions(value);}
  // Updates leave the fixed action list out; the first snapshot and the panel's own view carry it.
  function accept(data){if(!data||!Array.isArray(data.extensions)||!data.extensionPolicy)return;latest={extensions:data.extensions,actions:Array.isArray(data.actions)?data.actions:latest.actions,extensionPolicy:data.extensionPolicy};}
  let loading=false,loadFailed=false;
  async function refresh(){
    const token=++epoch,panel=$('extensions-panel');
    loading=true;loadFailed=false;
    try{const data=await request({action:'view'});if(token!==epoch||!ownsModal(panel))return;loading=false;accept(data);render(true);}
    catch(failure){if(token===epoch&&ownsModal(panel)){loading=false;loadFailed=true;error(failure.message);render(true);}}
  }
  function actionList(extension){return latest.actions.filter(action=>action.extension===extension.id);}
  function matching(extension){const actions=actionList(extension),text=[extension.name,extension.description,...actions.map(action=>action.title)].join(' ');return (!filter||searchKey(text).includes(filter))&&(category==='all'||extension.category===category)&&(effect==='all'||actions.some(action=>action.effect===effect));}
  function render(force=false){
    if(!ownsModal($('extensions-list')))return;
    const key=JSON.stringify([latest.extensions,latest.extensionPolicy.ready,latest.extensionPolicy.policies,selected,filter,category,effect]);
    if(!force&&key===renderKey)return;renderKey=key;
    const expanded=new Set([...document.querySelectorAll('.extension-tool[open]')].map(row=>row.dataset.tool));
    const focused=document.activeElement,focusedTool=focused?.closest('.extension-tool')?.dataset.tool,focusedExtension=focused?.dataset.extension;
    const list=$('extensions-list');list.replaceChildren();const matches=latest.extensions.filter(matching);
    if(!matches.some(item=>item.id===selected))selected=matches[0]?.id||null;
    setText($('extensions-count'),latest.extensions.length?matches.length+' of '+latest.extensions.length+' integrations':'');
    // Empty list: still loading, failed to load, or filtered out. Each says something different.
    if(!matches.length){
      const note=document.createElement('p');note.className='dialog-copy state-line';
      if(latest.extensions.length)note.textContent='No matching integrations. Try another filter.';
      else if(loadFailed){note.textContent='Integrations couldn’t be loaded.';const retry=document.createElement('button');retry.type='button';retry.className='text-button';retry.textContent='Try again';retry.onclick=()=>{error('');refresh();render(true);};note.append(' ',retry);}
      else if(loading){note.textContent='Loading integrations…';note.setAttribute('aria-busy','true');}
      else note.textContent='No integrations are available in this version.';
      list.append(note);
    }
    for(const extension of matches){const button=document.createElement('button');button.type='button';button.className='extension-item';button.dataset.extension=extension.id;button.setAttribute('aria-pressed',String(selected===extension.id));
      button.innerHTML=`<span><b>${esc(extension.name)}</b><small>${esc(extension.category)} · ${esc(extension.execution)}</small></span><span class="extension-state" data-status="${esc(extension.status)}">${esc(stateNames[extension.status]||'Unavailable')}</span>`;
      button.onclick=()=>{selected=extension.id;render(true);$('extension-detail-title')?.focus();};list.append(button);
    }
    const extension=latest.extensions.find(item=>item.id===selected);if(!extension){$('extension-detail').innerHTML='<p class="dialog-copy">Choose an integration to review its actions and permissions.</p>';return;}
    const tools=actionList(extension),host=$('extension-detail');host.innerHTML=`<div class="extension-heading"><div><h3 id="extension-detail-title" tabindex="-1">${esc(extension.name)}</h3><p>${esc(extension.description)}</p></div><span class="extension-state" data-status="${esc(extension.status)}">${esc(stateNames[extension.status]||'Unavailable')}</span></div><p class="extension-origin">${esc(extension.origin)} · ${esc(extension.execution)} execution · ${esc(extension.distribution)}</p><dl class="extension-capabilities"><div><dt>Can read</dt><dd>${extension.reads.map(esc).join('; ')||'None'}</dd></div><div><dt>Can change</dt><dd>${extension.writes.map(esc).join('; ')||'None'}</dd></div><div><dt>Requires</dt><dd>${extension.requires.map(esc).join('; ')}</dd></div></dl><p class="dialog-copy">${esc(extension.setup)}</p>${['chrome','windows','local-files'].includes(extension.id)?'<button class="secondary-button" id="extension-manage-access">Manage access…</button>':''}<p class="extension-safeguard">Tool preferences never grant access to a new folder, tab or window. Existing resource permissions and one-time browser approvals still apply.</p><h4>Actions <span>${tools.length}</span></h4><div id="extension-tool-list"></div>`;
    if($('extension-manage-access'))$('extension-manage-access').onclick=()=>window.TalbyAccess?.open(({'local-files':'files',chrome:'chrome',windows:'windows'})[extension.id]);
    const toolHost=$('extension-tool-list');for(const tool of tools){
      if(effect!=='all'&&tool.effect!==effect)continue;const row=document.createElement('details');row.className='extension-tool';row.dataset.tool=tool.id;row.open=expanded.has(tool.id);const current=latest.extensionPolicy.policies?.[tool.id]||'existing';
      row.innerHTML=`<summary><span>${esc(tool.title)}</span><small>${esc(tool.effect)} · ${esc(tool.risk)} risk</small></summary><p>${esc(tool.verification)}</p><label class="field">Permission<select aria-label="Permission for ${esc(tool.title)}"${latest.extensionPolicy.ready?'':' disabled'}>${Object.entries(policyNames).map(([value,title])=>`<option value="${value}"${current===value?' selected':''}>${esc(title)}</option>`).join('')}</select></label><p class="extension-scopes">Scopes: ${tool.scopes.map(esc).join(', ')}<br>No automatic replay after an uncertain action.</p>`;
      const select=row.querySelector('select');
      select.onchange=async()=>{
        const desired=select.value,panel=$('extensions-panel'),restoreFocus=document.activeElement===select;
        select.disabled=true;error('');
        try{
          await request({action:'policy',tool:tool.id,policy:desired});
          if(!ownsModal(panel))return;
          await refresh();
          if(restoreFocus&&ownsModal(panel)&&(document.activeElement===document.body||document.activeElement===select)){
            [...panel.querySelectorAll('.extension-tool')].find(item=>item.dataset.tool===tool.id)?.querySelector('select')?.focus();
          }
        }
        catch(failure){if(ownsModal(panel)){select.value=current;error(failure.message);}}
        finally{select.disabled=false;}
      };
      toolHost.append(row);
      if(focusedTool===tool.id)(focused.tagName==='SELECT'?select:row.querySelector('summary')).focus({preventScroll:true});
    }
    if(focusedExtension)[...list.children].find(button=>button.dataset.extension===focusedExtension)?.focus({preventScroll:true});
  }
  async function open(){
    filter='';category='all';effect='all';selected=latest.extensions[0]?.id||null;renderKey='';
    openModal('Extensions',`<p class="dialog-copy">Each extension lists exactly what it lets Talby read or change. Nothing is on until you turn it on.</p><p id="extensions-error" class="inline-error" role="alert"></p><section id="extensions-panel"><div class="extensions-filters"><label class="field">Search<input id="extensions-search" type="search" placeholder="Find an integration or action" maxlength="120"></label><label class="field">Category<select id="extensions-category"><option value="all">All categories</option></select></label><label class="field">Action<select id="extensions-effect"><option value="all">All actions</option><option value="read">Read</option><option value="create">Create</option><option value="write">Write</option><option value="execute">Control</option><option value="export">Export</option></select></label></div><p class="extension-count" id="extensions-count" role="status"></p><div class="extensions-layout"><div id="extensions-list" role="group" aria-label="Available integrations"></div><section id="extension-detail" aria-label="Integration details"></section></div></section>`);
    const categories=[...new Set(latest.extensions.map(item=>item.category))];for(const item of categories){const option=document.createElement('option');option.value=item;option.textContent=item;$('extensions-category').append(option);}
    const panel=$('extensions-panel');
    $('extensions-search').oninput=e=>{filter=searchKey(e.target.value);render(true);};$('extensions-category').onchange=e=>{category=e.target.value;render(true);};$('extensions-effect').onchange=e=>{effect=e.target.value;render(true);};loading=true;loadFailed=false;render(true);await refresh();
    if(!ownsModal(panel))return;
    if(!selected&&latest.extensions.length){selected=latest.extensions[0].id;render(true);}
    // View may be the first source of registry data in a fresh process.
    const select=$('extensions-category');if(select&&select.options.length===1)for(const item of new Set(latest.extensions.map(item=>item.category))){const option=document.createElement('option');option.value=item;option.textContent=item;select.append(option);}
    $('extensions-search')?.focus();
  }
  function update(state){
    accept(state);render();const card=$('extension-approval');if(ownsModal(card)&&!card.dataset.expired&&card.dataset.id!==latest.extensionPolicy.pending?.id){card.dataset.expired='true';const restoreFocus=card.contains(document.activeElement);card.replaceChildren();const p=document.createElement('p');p.className='dialog-copy';p.setAttribute('role','status');p.setAttribute('aria-live','polite');p.tabIndex=-1;p.textContent='This approval is no longer active. No action can be approved from this card.';card.append(p);if(restoreFocus)p.focus();}
  }
  function review(){
    const pending=latest.extensionPolicy.pending;if(!pending)return;
    const facts=pending.review?'<dl class="extension-review-facts">'+[['Target',pending.review.target],['Data',pending.review.data],['Who can receive or see it',pending.review.recipient],['Reversibility',pending.review.reversibility],['Scope',pending.review.scope]].map(([label,value])=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(value||'Review the exact action below.')+'</dd></div>').join('')+'</dl>':'';
    const tool=latest.actions.find(action=>action.id===pending.tool);openModal('Review this action',`<section id="extension-approval" data-id="${esc(pending.id)}"><p class="dialog-copy"><b>${esc(pending.title)}</b> using ${esc(pending.extension)}.</p><p class="extension-origin">${esc(pending.effect)} · ${esc(pending.risk)} risk · one action</p>${facts}<details class="extension-exact-details"${['note','folder-create','browser-type'].includes(pending.action?.type)?' open':''}><summary>Exact arguments</summary><pre class="extension-exact-action">${esc(JSON.stringify(pending.action,null,2))}</pre></details><p class="dialog-copy">${esc(tool?.verification||'The existing integration will check its resource permissions before execution.')}</p><p class="extension-safeguard">Allow once approves only these exact arguments for the current task. Always allow remembers this tool preference for this profile; folder, tab and window grants remain separate. Website actions can have external effects.</p><p id="extension-approval-error" class="inline-error" role="alert"></p><div class="dialog-actions extension-approval-actions"><button class="secondary-button" id="extension-deny">Deny</button><button class="text-button" id="extension-cancel-task">Cancel task</button><button class="secondary-button" id="extension-remember">Always allow this tool</button><button class="primary-button" id="extension-allow">Allow once</button></div></section>`);
    const card=$('extension-approval'),controls=[...card.querySelectorAll('button')],message=$('extension-approval-error');
    async function submit(operation){
      if(card.dataset.pending)return;
      card.dataset.pending='true';controls.forEach(button=>button.disabled=true);setText(message,'');
      try{await operation();if(ownsModal(card))closeModal();}
      catch(failure){if(ownsModal(card))setText(message,failure.message);}
      finally{delete card.dataset.pending;controls.forEach(button=>button.disabled=false);}
    }
    const decide=(allowed,remember=false)=>submit(()=>request({action:'approve',id:pending.id,allowed,remember}));
    $('extension-deny').onclick=()=>decide(false);$('extension-allow').onclick=()=>decide(true);$('extension-remember').onclick=()=>decide(true,true);
    $('extension-cancel-task').onclick=()=>submit(()=>window.talby.cancel());$('extension-deny').focus();
  }
  window.TalbyExtensions=Object.freeze({open,update,review});
})();
