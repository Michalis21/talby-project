'use strict';

(()=>{
  const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const $=id=>document.getElementById(id);
  const labels={chrome:'Chrome',spotify:'Spotify',calculator:'Calculator',notepad:'Notepad',calendar:'Calendar'};
  const panelNames=['noticed','preferences','shortcuts','learning'];
  const lengthChoices=['concise','balanced','detailed'];
  const feedbackChoices=[['tool','Tool result'],['speech','Speech recognition'],['intent','Interpretation'],['inference','AI answer'],['personalization','Personalization']];

  function timerDuration(total){
    const minutes=Math.floor(total/60),seconds=total%60;
    return [minutes&&`${minutes} min`,seconds&&`${seconds} sec`].filter(Boolean).join(' ');
  }

  const describe=steps=>steps.map(step=>step.type==='timer'
    ? `Timer · ${timerDuration(step.seconds)}`
    : `Open ${labels[step.target]||step.target}`).join(' → ');

  const commandText=steps=>steps.map(step=>step.type==='timer'
    ? `Set a timer for ${step.seconds} seconds`
    : `Open ${step.target}`).join(' and ');

  async function open(initialTab='noticed'){
    if(!window.talby.memory){
      openModal('What I know','<p class="dialog-copy">Open the Talby Windows app to manage your preferences and Quicker Actions.</p>');
      return;
    }
    let data;
    // Opening reads encrypted data and can take a moment: say so at once, and offer a retry on failure.
    openModal('What I know','<p class="dialog-copy state-line" id="personal-loading" aria-busy="true">Opening your personal memory…</p>');
    const loading=document.getElementById('personal-loading');
    try{data=await window.talby.memory({action:'view'});}
    catch(error){
      if(!ownsModal(loading))return; // Closed while it was opening.
      openModal('What I know',`<p class="dialog-copy state-line" role="alert">${escape(error.message||'Your personal memory couldn’t be opened.')} <button type="button" class="text-button" id="personal-retry">Try again</button></p>`);
      document.getElementById('personal-retry').onclick=()=>open(initialTab);
      return;
    }
    if(!ownsModal(loading))return;
    openModal('What I know',`<div class="personal-intro"><span class="personal-symbol" aria-hidden="true">${window.TalbyVisual.icon('memory')}</span><p>Your preferences and shortcuts live on this device. You can review or remove them anytime.</p></div>
      <div class="personal-tabs" role="tablist" aria-label="Personal memory">
        <button type="button" id="personal-tab-noticed" role="tab" aria-controls="personal-noticed-panel" data-personal-tab="noticed">Noticed</button>
        <button type="button" id="personal-tab-preferences" role="tab" aria-controls="personal-preferences-panel" data-personal-tab="preferences">Preferences</button>
        <button type="button" id="personal-tab-shortcuts" role="tab" aria-controls="personal-shortcuts-panel" data-personal-tab="shortcuts">Shortcuts <small id="personal-shortcut-count"></small></button>
        <button type="button" id="personal-tab-learning" role="tab" aria-controls="personal-learning-panel" data-personal-tab="learning">Learning</button>
      </div>
      <p id="personal-error" class="inline-error" role="alert"></p>
      <p class="dialog-copy personal-status" id="personal-status" role="status"></p>
      <div class="personal-panels">${panelNames.map(name=>`<section id="personal-${name}-panel" role="tabpanel" aria-labelledby="personal-tab-${name}" hidden></section>`).join('')}</div>`);

    const status=$('personal-status'), errorBox=$('personal-error'), tabs=[...document.querySelectorAll('[data-personal-tab]')];
    const panel=name=>$('personal-'+name+'-panel');
    let busy=false;

    function refreshCount(){
      $('personal-shortcut-count').textContent=data.shortcuts.length;
    }

    function activate(name,focus=false){
      if(!panelNames.includes(name))name='noticed';
      for(const tab of tabs){
        const selected=tab.dataset.personalTab===name;
        tab.classList.toggle('selected',selected);
        tab.setAttribute('aria-selected',String(selected));
        tab.tabIndex=selected?0:-1;
        panel(tab.dataset.personalTab).hidden=!selected;
        if(selected&&focus)tab.focus();
      }
      errorBox.textContent='';
      status.textContent='';
    }

    tabs.forEach((tab,index)=>{
      tab.onclick=()=>activate(tab.dataset.personalTab);
      tab.addEventListener('keydown',event=>{
        const moves={ArrowLeft:-1,ArrowRight:1};
        if(!(event.key in moves)&&!['Home','End'].includes(event.key))return;
        event.preventDefault();
        const position=event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+moves[event.key]+tabs.length)%tabs.length;
        activate(tabs[position].dataset.personalTab,true);
      });
    });

    async function change(control, operation, complete=()=>{}){
      if(busy||!ownsModal(status))return;
      busy=true;
      if(control)control.disabled=true;
      errorBox.textContent='';
      status.textContent='';
      try{
        await operation();
        if(!ownsModal(status))return;
        complete();
      }catch(error){
        if(ownsModal(status))errorBox.textContent=error.message;
      }finally{
        busy=false;
        if(control)control.disabled=false;
      }
    }

    async function mutate(control,request,complete){
      await change(control,async()=>{
        data=await window.talby.memory(request);
      },complete);
    }

    let refreshExample;
    function refreshPreferenceControls(){
      $('personal-length').value=data.preferences.responseLength;
      $('personal-language').value=data.preferences.language;
      refreshExample?.();
      $('personal-undo').hidden=!data.changes.length;
    }

    function renderPreferences(){
      panel('preferences').innerHTML=`<form id="personal-preferences" class="settings-form">
          <label class="field">Answer length<select id="personal-length">${lengthChoices.map(value=>`<option value="${value}">${value[0].toUpperCase()+value.slice(1)}</option>`).join('')}</select></label>
          <label class="field">Preferred language<select id="personal-language"><option value="auto">Follow my question</option><option value="el">Greek</option><option value="en">English</option></select></label>
          <div class="dialog-actions">
            <button type="button" class="text-button" id="personal-undo">Undo last preference change</button>
            <button class="primary-button" type="submit">Save preferences</button>
          </div>
        </form>`;
      refreshExample=window.TalbyPreferenceExample.mount($('personal-preferences'));
      mountMemoryTransfer(panel('preferences'),data,(item,snapshot)=>{
        if(!ownsModal(status))return;
        if(!snapshot){
          if(item.key)$((item.key==='language')?'personal-language':'personal-length').value=item.value;
          refreshExample();
          return;
        }
        data=snapshot;
        if(item.key){
          refreshPreferenceControls();
        }else{
          refreshCount();
          renderShortcuts();
        }
      });
      const setup=document.createElement('button');
      setup.className='text-button personal-replay';
      setup.type='button';
      setup.id='personalize-talby';
      setup.textContent='Replay personalization';
      setup.onclick=()=>{closeModal();window.TalbyOnboarding?.open();};
      panel('preferences').append(setup);
      refreshPreferenceControls();
      $('personal-preferences').onsubmit=event=>{
        event.preventDefault();
        const fields={responseLength:$('personal-length'),language:$('personal-language')};
        const updates=Object.entries(fields).filter(([key,input])=>input.value!==data.preferences[key]);
        if(!updates.length){status.textContent='Preferences are up to date.';return;}
        change(event.submitter||event.currentTarget.querySelector('button[type=submit]'),async()=>{
          const values=updates.map(([key,field])=>[key,field.value]);
          for(const field of Object.values(fields))field.disabled=true;
          try{
            for(const [key,value] of values){
              data=await window.talby.memory({action:'preference',key,value});
              if(!ownsModal(status))break;
            }
          }catch(error){
            if(ownsModal(status)&&values.some(([key,value])=>data.preferences[key]===value))
              throw new Error('One change was saved. Check your choices and save again to finish.');
            throw error;
          }finally{
            for(const field of Object.values(fields))field.disabled=false;
            if(ownsModal(status))$('personal-undo').hidden=!data.changes.length;
          }
        },()=>{refreshPreferenceControls();status.textContent='Preferences saved.';});
      };
      $('personal-undo').onclick=event=>mutate(event.currentTarget,{action:'undo'},()=>{
        refreshPreferenceControls();
        if($('personal-undo').hidden&& !panel('preferences').hidden)$('personal-length').focus();
        status.textContent='Last preference change undone.';
      });
    }

    function renderShortcuts(){
      panel('shortcuts').innerHTML=`<p class="dialog-copy">Say a saved phrase or press Run to start its actions.</p>
        <div class="personal-shortcuts">${data.shortcuts.map(shortcut=>{
          const name=escape(shortcut.name), id=escape(shortcut.id);
          return `<article class="personal-shortcut"><div>
            <b dir="auto">${name}</b><p>${escape(describe(shortcut.steps))}</p>
            <small>${shortcut.runs ? `${shortcut.successes} of ${shortcut.runs} recorded runs completed` : 'No recorded runs yet'}</small>
          </div><div class="personal-shortcut-actions">
            <button type="button" class="primary-button" data-run="${id}" aria-label="Run ${name}">Run</button>
            <button type="button" class="text-button" data-edit="${id}" aria-label="Edit ${name}">Edit</button>
            ${shortcut.history.length?`<button type="button" class="text-button" data-rollback="${id}" aria-label="Restore previous version of ${name}">Restore previous version</button>`:''}
            <button type="button" class="text-button" data-remove="${id}" aria-label="Remove ${name}">Remove</button>
          </div></article>`;
        }).join('')||'<div class="personal-empty">No Quicker Actions yet.<br><span>Save one below or import a routine from another assistant.</span></div>'}</div>
        <form id="shortcut-form" class="settings-form" aria-labelledby="shortcut-form-title">
          <h3 id="shortcut-form-title">Create a Quicker Action</h3>
          <input type="hidden" id="shortcut-id">
          <label class="field">When I say<input id="shortcut-name" placeholder="Start my workday" minlength="3" maxlength="60" required></label>
          <label class="field">Run these actions<input id="shortcut-commands" placeholder="Open Calendar and set a timer for 25 minutes" maxlength="1000" aria-describedby="shortcut-help" required></label>
          <p class="dialog-copy" id="shortcut-help">Join up to six app, website, or timer steps with “and”.</p>
          <div class="dialog-actions">
            <button type="button" class="text-button" id="shortcut-cancel" hidden>Cancel edit</button>
            <button type="submit" class="primary-button" id="shortcut-save">Save Quicker Action</button>
          </div>
        </form>`;

      function edit(shortcut){
        $('shortcut-form-title').textContent=shortcut?'Edit Quicker Action':'Create a Quicker Action';
        $('shortcut-id').value=shortcut?.id||'';
        $('shortcut-name').value=shortcut?.name||'';
        $('shortcut-commands').value=shortcut?commandText(shortcut.steps):'';
        $('shortcut-cancel').hidden=!shortcut;
        $('shortcut-save').textContent=shortcut?'Save changes':'Save Quicker Action';
        $('shortcut-name').focus();
      }
      function refreshShortcuts(message){
        refreshCount();
        renderShortcuts();
        status.textContent=message;
        if(!panel('shortcuts').hidden)$('personal-tab-shortcuts').focus({preventScroll:true});
      }

      $('shortcut-cancel').onclick=()=>edit(null);
      $('shortcut-form').onsubmit=event=>{
        event.preventDefault();
        const id=$('shortcut-id').value||undefined, name=$('shortcut-name').value, commands=$('shortcut-commands').value;
        mutate(event.submitter,{action:'save-shortcut',id,name,commands},()=>refreshShortcuts(id?'Quicker Action updated.':'Quicker Action saved.'));
      };
      for(const control of panel('shortcuts').querySelectorAll('[data-run], [data-edit], [data-remove], [data-rollback]')){
        const {run,edit:editId,remove,rollback}=control.dataset;
        const shortcut=data.shortcuts.find(entry=>entry.id===(run||editId||remove||rollback));
        if(run)control.onclick=()=>send(shortcut.name);
        if(editId)control.onclick=()=>edit(shortcut);
        if(rollback)control.onclick=()=>mutate(control,{action:'rollback-shortcut',id:rollback},()=>refreshShortcuts('Previous version restored.'));
        if(remove)control.onclick=()=>{
          const confirmation=document.createElement('div');
          confirmation.className='personal-remove-confirmation';
          confirmation.innerHTML=`<p>Remove <b dir="auto">${escape(shortcut.name)}</b>?</p><button type="button" class="text-button">Keep</button><button type="button" class="secondary-button">Remove</button>`;
          const [keep,confirm]=confirmation.querySelectorAll('button');
          control.hidden=true;
          control.closest('article').after(confirmation);
          keep.onclick=()=>{confirmation.remove();control.hidden=false;control.focus();};
          confirm.onclick=()=>mutate(confirm,{action:'remove-shortcut',id:remove},()=>refreshShortcuts('Quicker Action removed.'));
          keep.focus();
        };
      }
    }

    function renderLearning(){
      panel('learning').innerHTML=`<div class="personal-learning"><div><b>Learn from local actions</b>
          <p>Learning is ${data.enabled?'on':'off'}. Action types, timings, and your feedback stay on this device for 30 days.</p>
        </div><button type="button" class="secondary-button" id="personal-learning-toggle">${data.enabled?'Pause learning':'Enable learning'}</button></div>
        <div class="learning-counts" role="group" aria-label="Activity in the last 30 days"></div>
        <p class="dialog-copy">Talby suggests a shortcut after an action succeeds at least three times across two sessions. You choose which shortcuts to save.</p>
        ${data.candidates.map(candidate=>`<article class="personal-suggestion">
          <form data-candidate="${escape(candidate.id)}">
            <b>${escape(describe(candidate.steps))}</b><p>${escape(candidate.reason)}</p>
            <label class="field">Name your phrase<input name="phrase" placeholder="My focus time" minlength="3" maxlength="60" required></label>
            <div class="dialog-actions">
              <button type="button" class="text-button" data-reject="${escape(candidate.id)}">Dismiss suggestion</button>
              <button type="submit" class="primary-button">Save suggested shortcut</button>
            </div>
          </form></article>`).join('')}
        <details class="personal-log"><summary>Recent learning activity</summary>
          ${data.events.map(event=>`<div class="personal-log-row">
            <span>${escape(event.kind==='ai'?'AI answer':event.kind==='local'?'Local action':'Tool action')} · ${escape(event.outcome)} · ${event.durationMs.toLocaleString()} ms</span><small>${new Date(event.at).toLocaleString()}</small>
            <div><label class="sr-only" for="feedback-${escape(event.id)}">Feedback category</label>
              <select class="personal-feedback-category" id="feedback-${escape(event.id)}">
                ${feedbackChoices.map(([key,label])=>`<option value="${key}" ${key===(event.feedback?.category||(event.kind==='ai'?'inference':'tool'))?'selected':''}>${label}</option>`).join('')}
              </select>
              <button type="button" class="text-button" data-feedback="${escape(event.id)}" data-helpful="true">Useful</button>
              <button type="button" class="text-button" data-feedback="${escape(event.id)}" data-helpful="false">Needs work</button>
              ${event.feedback?`<span class="personal-feedback-saved">Saved as ${event.feedback.helpful?'useful':'needs work'}</span>`:''}
            </div></div>`).join('')||'<p class="dialog-copy">No learning activity yet.</p>'}</details>
        <details class="personal-delete"><summary>Reset personal memory</summary>
          <p class="dialog-copy">Removes preferences, Quicker Actions, suggestions, and learning activity for this profile. Chat history is stored separately.</p>
          <label class="field">Type RESET to continue<input id="personal-reset-word" autocomplete="off" spellcheck="false"></label>
          <button type="button" class="secondary-button" id="personal-reset" disabled>Reset this profile</button>
        </details>`;

      // Overlapping counts share one scale. They are not percentages of a total.
      const counts=panel('learning').querySelector('.learning-counts');
      const rows=[
        ['Recorded outcomes',data.metrics.recorded,'All recorded requests, including AI answers and actions that failed.'],
        ['Completed actions',data.metrics.verified,'Successful local and tool actions. AI answers are excluded.'],
        ['Feedback entries',data.metrics.explicitFeedback,'Requests you marked Useful or Needs work.']
      ];
      const max=Math.max(1,...rows.map(row=>row[1]));
      for(const [label,value,description] of rows){
        const detail=document.createElement('details');
        detail.innerHTML='<summary><span></span><strong></strong><i aria-hidden="true"></i></summary><p></p>';
        detail.querySelector('span').textContent=label;
        detail.querySelector('strong').textContent=value.toLocaleString();
        detail.querySelector('i').style.setProperty('--amount',value/max);
        detail.querySelector('p').textContent=description;
        counts.append(detail);
      }

      function refreshLearning(message,focus){
        const logOpen=panel('learning').querySelector('.personal-log').open;
        refreshCount();
        renderLearning();
        panel('learning').querySelector('.personal-log').open=logOpen;
        status.textContent=message;
        if(!panel('learning').hidden)focus()?.focus({preventScroll:true});
      }

      $('personal-learning-toggle').onclick=event=>mutate(event.currentTarget,{action:'learning',enabled:!data.enabled},()=>{
        refreshLearning(data.enabled?'Learning enabled.':'Learning paused.',()=>$('personal-learning-toggle'));
      });
      panel('learning').querySelectorAll('[data-candidate]').forEach(form=>{
        form.onsubmit=event=>{
          event.preventDefault();
          mutate(event.submitter,{action:'accept',id:form.dataset.candidate,name:form.elements.phrase.value},()=>{
            renderShortcuts();
            refreshLearning('Suggested Quicker Action saved.',()=>$('personal-tab-learning'));
          });
        };
      });
      panel('learning').querySelectorAll('[data-reject]').forEach(button=>{
        button.onclick=()=>mutate(button,{action:'reject',id:button.dataset.reject},()=>refreshLearning('Suggestion dismissed.',()=>$('personal-tab-learning')));
      });
      panel('learning').querySelectorAll('[data-feedback]').forEach(button=>{
        button.onclick=()=>{
          const {feedback,helpful}=button.dataset;
          const category=button.closest('.personal-log-row').querySelector('select').value;
          mutate(button,{action:'feedback',id:feedback,helpful:helpful==='true',category},()=>{
            refreshLearning('Feedback saved.',()=>$('feedback-'+feedback));
          });
        };
      });
      const resetWord=$('personal-reset-word'), resetButton=$('personal-reset');
      resetWord.oninput=()=>{resetButton.disabled=resetWord.value!=='RESET';};
      resetButton.onclick=()=>{
        if(resetWord.value!=='RESET')return;
        mutate(resetButton,{action:'reset'},()=>{
          renderPreferences();
          renderShortcuts();
          refreshLearning('Personal memory reset for this profile.',()=>$('personal-tab-learning'));
        });
      };
    }

    // "Noticed": everything personal Talby is using right now, each with where it came from and a way to forget it.
    function renderNoticed(){
      const m=(typeof state!=='undefined'&&state?.moments)||{},items=[
        ...(m.facts||[]).map(f=>({line:f.line,why:f.why})),
        ...(m.says||[]).map(x=>({line:`“${x.say}” is one of your usual requests.`,why:x.why,key:x.key})),
        ...(m.noticed||[]).map(n=>({line:n.line,why:n.why,key:n.key}))];
      panel('noticed').innerHTML=`<p class="dialog-copy">What Talby is using about you right now. All of it comes from this PC and never leaves it.</p>
        ${items.length?`<ul class="noticed-list">${items.map(i=>`<li><b>${escape(i.line)}</b><span>${escape(i.why||'')}</span>${i.key?`<button type="button" class="text-button" data-forget="${escape(i.key)}">Forget</button>`:''}</li>`).join('')}</ul>`:'<p class="dialog-copy">Nothing yet. As you use Talby, what it notices shows up here, with the reason.</p>'}
        <p class="dialog-copy">Ask “How did you know?” any time to hear this list.</p>`;
      for(const button of panel('noticed').querySelectorAll('[data-forget]'))button.onclick=async()=>{
        button.disabled=true;try{const next=await window.talby.notice({forget:button.dataset.forget});if(next&&typeof state!=='undefined')state.moments=next.moments;renderNoticed();status.textContent='Forgotten. Talby won’t use that again.';}catch(error){errorBox.textContent=error.message;button.disabled=false;}
      };
    }
    refreshCount();
    renderNoticed();
    renderPreferences();
    renderShortcuts();
    renderLearning();
    activate(initialTab);
    window.mountSectionLens?.(tabs[0].parentElement,tabs[0].closest('dialog'));
  }
  window.TalbyPersonal={open,describe};
})();
