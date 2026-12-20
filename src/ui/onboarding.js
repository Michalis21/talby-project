'use strict';
(()=>{
  const $=id=>document.getElementById(id);
  let resuming=false,stage=null,latest=null,dialog=null,profile=null,draft=null,entry=true,playedIntro=false,busy=false,dismissed=null,pendingSave=null,signIn=null;
  const stages=[
    ['How should I respond?','Choose the style you want Talby to use by default.'],
    ['What brings you here?','Pick the kinds of work you want help with.'],
    ['How do we talk?','Choose an answer language and length, then decide how to start.'],
    ['When should I ask?','Choose which actions you want to review before Talby runs them.'],
    ['Where shall we start?','Pick tools to set up from the welcome screen. You can also connect them later.']
  ];
  // One source for every choice, so the questions and the finish card always use the same words.
  const OPTIONS={
    style:[['calm','Calm & concise','',true],['warm','Warm & conversational'],['direct','Direct & efficient'],['analytical','Detailed & analytical']],
    goals:[['study','Study & learning'],['focus','Focus & productivity'],['writing','Writing & research'],['computer','Everyday computer tasks'],['planning','Planning & organization'],['projects','Personal projects']],
    language:[['auto','Follow my question','',true],['en','English']],
    responseLength:[['concise','Brief'],['balanced','Balanced','',true],['detailed','Detailed']],
    voice:[['choose','Ask me later'],['voice','Voice'],['text','Text']],
    boundaries:[['standard','Use existing safeguards','Run authorized local tasks; keep each tool’s permissions and confirmations.',true],['ask','Ask before every supported tool action','Review the action and its target before Talby runs it.']],
    tools:[['browser','Chrome','Read and interact with tabs you explicitly share.'],['files','Files & documents','Choose individual folders and their access level.'],['productivity','Focus & productivity','Timers, local apps and personal shortcuts.']],
    appearance:[['system','Follow Windows'],['light','Light'],['night','Night']]
  };
  // The tone preview: one everyday question answered in each style, so the choice is felt, not described.
  const SAMPLE={question:'How long should I boil an egg?',answers:{
    calm:'About 6 minutes for a jammy yolk, 9 for firm. Want a timer?',
    warm:'Good call! About 6 minutes gives you a soft, jammy yolk, or 9 if you like it firm. Shall I start a timer for you?',
    direct:'6 minutes jammy, 9 firm. Timer?',
    analytical:'From the boil: 6 min jammy, 7 min custardy, 9 min firm, 11 min fully set. Large eggs straight from the fridge need about 30 s more. I can start a timer.'
  }};
  const TRY=['Set a timer for 2 minutes','What’s 15% of 80?','What time is it in Tokyo?'];
  const label=(key,value)=>OPTIONS[key].find(([v])=>v===value)?.[1]||'';
  function group(key,title,options,multiple=false,value=draft[key]){
    return `<fieldset><legend>${title}</legend><div class="onboard-options">${options.map(([v,text,detail,recommended])=>`<label class="onboard-option"><input type="${multiple?'checkbox':'radio'}" name="${key}" value="${v}" ${(multiple?value.includes(v):value===v)?'checked':''}><span>${text}${recommended?'<em class="onboard-rec">Recommended</em>':''}${detail?`<small>${detail}</small>`:''}</span><i aria-hidden="true"></i></label>`).join('')}</div></fieldset>`;
  }
  function preview(style){
    return `<figure class="onboard-preview" aria-label="Preview of Talby’s replies"><figcaption>Preview</figcaption><p class="onboard-preview-ask">${SAMPLE.question}</p><p class="onboard-preview-reply" id="onboard-preview-reply" aria-live="polite" data-style="${style}">${SAMPLE.answers[style]||SAMPLE.answers.calm}</p></figure>`;
  }
  function fields(step){
    if(step===0)return group('style','What should working together feel like?',OPTIONS.style)+preview(draft.style);
    if(step===1)return group('goals','What matters most? Choose any.',OPTIONS.goals,true);
    if(step===2)return group('language','Answer language',OPTIONS.language)+group('responseLength','Answer length',OPTIONS.responseLength)+group('voice','Preferred input',OPTIONS.voice);
    if(step===3)return group('boundaries','Before acting, Talby should…',OPTIONS.boundaries);
    const access=window.TalbyAccess?`<div class="onboard-access"><p><strong>Recommended access</strong> sets up voice, window control, a folder and Chrome in one go. Windows asks you to confirm each one.</p><button type="button" class="onboard-secondary" id="onboard-access-now">Enable recommended access</button></div>`:'';
    return access+group('tools','Where would you like to begin? Optional.',OPTIONS.tools,true)+`<p class="onboard-note">Choosing a tool here doesn’t connect it or grant access: Talby asks you first. To see your calendar, paste your private calendar link into Talby any time.</p>`;
  }
  // Appearance is a device setting, not part of the profile: it saves at once so the whole screen previews it.
  async function setAppearance(value){
    const presentation=Object.fromEntries(['textSize','contrast','surfaces','mascot','lineSpacing','reduceMotion'].filter(k=>latest.settings&&k in latest.settings).map(k=>[k,latest.settings[k]]));
    try{const next=await window.talby.settings({presentation:{...presentation,appearance:value}});if(next?.settings)latest={...latest,settings:next.settings};}
    catch(error){setText($('onboard-error'),error.message);}
  }
  // Keys 1–9 pick the matching option in the question that has focus (or the first one); Enter continues.
  function shortcut(event){
    const cold=dialog.querySelector('.onboard-entry.cold-open:not(.intro-skipped)');
    if(cold&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&event.key!=='Tab'&&event.target.id!=='onboard-name'){$('onboard-skip')?.click();if(event.key===' '||event.key==='Enter')event.preventDefault();return;}
    if(!entry&&!draft?.complete&&!busy&&event.key==='Backspace'&&!event.target.matches?.('input[type=text],input:not([type]),textarea')){event.preventDefault();$('onboard-back')?.click();return;}
    if(entry||draft?.complete||busy||event.altKey||event.ctrlKey||event.metaKey||!/^[1-9]$/.test(event.key))return;
    if(event.target.matches?.('input[type=text],input:not([type]),textarea'))return;
    const set=document.activeElement?.closest?.('#onboard-form fieldset')||dialog.querySelector('#onboard-form fieldset');
    const input=set?.querySelectorAll('input')[Number(event.key)-1];
    if(!input)return;
    event.preventDefault();input.click();input.focus({preventScroll:true});
  }
  function rehearse(){
    const root=$('guide-rehearsal'),button=root.querySelector('button');
    const status=root.querySelector('[role=status]');
    const scenes=[
      ['File','Try “Guide me from File to Print.” Start by choosing File.'],
      ['Print','Choose Print. On your desktop, say “Next guide step” to move the arrow.'],
      ['Replay','You found Print. This practice run left your printer alone.']
    ];
    let index=0;
    function show(){
      root.dataset.step=String(index);
      button.querySelector('span').textContent=scenes[index][0];
      status.textContent=scenes[index][1];
      const path=root.querySelector('.lesson-ink');
      path.setAttribute('d',index===0?'M 198 47 Q 161 17 111 42 M 117 32 L 110 42 L 123 44':
        index===1?'M 102 46 Q 143 15 189 42 M 181 31 L 190 42 L 177 44':'M 133 27 L 146 40 Q 159 21 171 14');
      const still=matchMedia('(prefers-reduced-motion: reduce)').matches||latest?.settings?.reduceMotion;
      if(root.open&&!still&&path.animate){
        path.getAnimations().forEach(a=>a.cancel());
        path.animate([{strokeDashoffset:1},{strokeDashoffset:0}],{duration:380,easing:'cubic-bezier(.22,.62,.35,1)'});
      }
    }
    button.onclick=()=>{index=(index+1)%scenes.length;show();};
    root.ontoggle=()=>{index=0;show();};
    show();
  }
  function ensure(){
    if(dialog)return;
    dialog=document.createElement('dialog');dialog.id='talby-onboarding';dialog.setAttribute('aria-labelledby','onboard-title');
    // The glow stays mounted across scenes so its slow motion never restarts; scenes render into the stage.
    dialog.innerHTML='<div class="talby-glow" aria-hidden="true"><i></i><i></i><i></i></div><div class="onboard-stage"></div>';stage=dialog.lastElementChild;document.body.append(dialog);
    dialog.addEventListener('cancel',event=>{event.preventDefault();if(!busy)leave();});
    dialog.addEventListener('keydown',shortcut);
  }
  function leave(){dismissed=profile;dialog?.close();const mic=$('mic');const target=draft?.voice==='voice'&&mic&&!mic.disabled?mic:$('command');target?.focus();}
  function draw(){
    if(!dialog?.open)return;
    // The colour arc: one value from 0 (black and silver) to 1 (the full Talby palette at the finish).
    // CSS registers --act so every colour that reads it eases over 1.6 s between scenes.
    const scene=entry?'intro':draft.complete?'finish':'step';
    dialog.dataset.scene=scene;
    dialog.style.setProperty('--act',scene==='intro'?'0':scene==='finish'?'1':String([.12,.28,.46,.64,.82][Math.min(4,draft.step)]));
    const previousStep=dialog.querySelector('.onboard-body')?.dataset.step;
    dialog.dataset.travel=previousStep!==undefined&&draft.step<Number(previousStep)?'back':'forward';
    if(entry){
      const signedIn=latest.account?.signedIn;
      const canSignIn=latest.account?.configured&&!signedIn;
      stage.innerHTML=`<div class="onboard-entry"><button class="onboard-skip" id="onboard-skip">Skip intro</button><button class="onboard-later" id="onboard-later">Set up later</button>
        <div class="onboard-entry-copy"><img class="onboard-wordmark" src="assets/brand/talby-wordmark-black.png" alt="Talby" width="1772" height="886"><h1 id="onboard-title" tabindex="-1"></h1>
        <p>${signedIn?'Your Talby account is ready. Choose how you want to work together.':canSignIn?'Use Google to sign in, or set up a local profile on this device.':'Choose how Talby responds and when it asks before acting.'}</p>
        <label class="onboard-name"><span>What should I call you?</span><input id="onboard-name" type="text" maxlength="40" autocomplete="given-name" spellcheck="false" placeholder="Your first name (optional)"></label>
        <div class="onboard-entry-actions">${canSignIn?'<button class="onboard-primary" id="onboard-google">Continue with Google</button>':''}
        <button class="${canSignIn?'onboard-secondary':'onboard-primary'}" id="onboard-local">${signedIn?'Begin personalization':canSignIn?'Continue on this device':'Get started'}</button></div>
        <p class="onboard-promise">Five quick choices · about a minute · change anything later</p>
        <button type="button" class="onboard-display" id="onboard-display">Display &amp; accessibility</button>
        <p id="onboard-status" class="onboard-status" role="status"></p><p id="onboard-error" role="alert"></p></div></div>`;
      $('onboard-display').onclick=event=>window.TalbyPresentation.open(latest.settings||{},event.currentTarget);
      const firstName=latest.account?.displayName?.trim().split(/\s+/u)[0];
      $('onboard-title').textContent=signedIn&&firstName?`Hey, ${firstName}.`:'Welcome to Talby.';
      const intro=dialog.querySelector('.onboard-entry'),skip=$('onboard-skip');
      // Cold open: black, then the glow rises and the words fade in (CSS, 2.6 s). Any key or Skip ends it.
      let coldOpen=0;
      const stopIntro=()=>{clearTimeout(coldOpen);if(!intro.isConnected)return;intro.classList.add('intro-skipped');skip.hidden=true;};
      if(playedIntro||latest.settings?.reduceMotion||matchMedia('(prefers-reduced-motion: reduce)').matches)stopIntro();
      else{
        intro.classList.add('cold-open');
        coldOpen=setTimeout(()=>{if(document.activeElement===skip&&!busy)$('onboard-local')?.focus();stopIntro();},2600);
      }
      playedIntro=true;
      skip.onclick=()=>{stopIntro();$('onboard-local').focus();};
      const nameInput=$('onboard-name');nameInput.value=draft.name||latest.account?.displayName?.trim().split(/\s+/u)[0]||'';
      const begin=()=>{if(busy)return;const name=nameInput.value.trim().replace(/\s+/gu,' ');if(name&&!/^[\p{L}\p{M} .'’-]{1,40}$/u.test(name)){setText($('onboard-error'),'Use letters only for your name, or leave it empty.');nameInput.focus();return;}draft.name=name;entry=false;draw();};
      nameInput.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();begin();}};
      $('onboard-later').onclick=leave;$('onboard-local').onclick=begin;
      const google=$('onboard-google');
      if(google)google.onclick=async()=>{
        if(busy)return;
        const token={};signIn=token;busy=true;
        const buttons=[...intro.querySelectorAll('button')];buttons.forEach(button=>button.disabled=true);
        setText($('onboard-status'),'Finish signing in in your browser. Talby will resume here.');
        setText($('onboard-error'),'');setText(google,'Waiting for Google…');
        try{
          await window.talby.account('signin');
          const next=await window.talby.snapshot();
          if(signIn!==token||!dialog.open)return;
          if(!next.account?.signedIn||!next.personal?.ready)throw new Error('Google sign-in has not completed. Continue on this device or try again.');
          entry=true;playedIntro=true;latest=next;profile=next.personal.profileId;draft=structuredClone(next.personal.onboarding);draw();
          dialog.querySelector('.onboard-entry-copy')?.classList.add('onboard-greeting');
        }catch(error){if(signIn===token&&dialog.open)setText($('onboard-error'),error.message);}
        finally{
          if(signIn===token){signIn=null;busy=false;setText($('onboard-status'),'');}
          buttons.forEach(button=>button.disabled=false);setText(google,'Continue with Google');
          if(google.isConnected)google.focus({preventScroll:true});
        }
      };
    }else if(draft.complete){
      // One step instead of three: the recommended-access card covers voice, windows, a folder and Chrome.
      const nextSteps=window.TalbyAccess?'<button class="onboard-secondary" id="onboard-access">Review optional access</button>':'';
      stage.innerHTML=`<div class="onboard-finish"><h1 id="onboard-title" tabindex="-1">You’re all set.</h1><p>Try a typed request below. You can set up your microphone, Chrome and folders later.</p>
        <details id="guide-rehearsal"><summary>Try a screen guide</summary><p class="guide-example">Practice here. This example only uses the buttons below.</p>
          <div class="lesson-stage">
            <svg viewBox="0 0 300 94" preserveAspectRatio="none" aria-hidden="true">
              <path class="lesson-ink" pathLength="1" stroke-dasharray="1" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
            </svg>
            <button type="button"><span>File</span></button>
          </div>
          <p role="status" aria-live="polite"></p>
        </details>
        ${profileCard()}
        <fieldset class="onboard-look"><legend>Look</legend><div class="onboard-look-options">${OPTIONS.appearance.map(([v,text])=>`<label><input type="radio" name="appearance" value="${v}" ${(latest.settings?.appearance||'system')===v?'checked':''}><span>${text}</span></label>`).join('')}</div></fieldset>
        <form class="onboard-try" id="onboard-try" aria-labelledby="onboard-try-title"><p class="onboard-eyebrow" id="onboard-try-title">Try it now</p>
        <div class="onboard-try-row"><input id="onboard-try-input" type="text" autocomplete="off" aria-label="Ask Talby something" placeholder="${TRY[0]}"><button class="onboard-primary" type="submit">Run</button></div>
        <div class="onboard-try-chips">${TRY.map(text=>`<button type="button" class="onboard-chip" data-try="${text}">${text}</button>`).join('')}</div>
        <p class="onboard-try-result" id="onboard-try-result" role="status" aria-live="polite"></p></form>
        <div class="onboard-finish-actions"><button class="onboard-primary" id="onboard-open">Open Talby</button>${nextSteps}</div></div>`;
      if(draft.name)setText($('onboard-title'),`You’re all set, ${draft.name}.`);
      $('onboard-open').onclick=leave;
      rehearse();
      if($('onboard-access'))$('onboard-access').onclick=()=>{leave();window.TalbyAccess.open('recommended');};
      dialog.querySelectorAll('[data-edit-step]').forEach(button=>button.onclick=()=>save(Number(button.dataset.editStep),false));
      dialog.querySelectorAll('[data-try]').forEach(button=>button.onclick=()=>{$('onboard-try-input').value=button.dataset.try;tryIt();});
      $('onboard-try').onsubmit=event=>{event.preventDefault();tryIt();};
      dialog.querySelector('.onboard-look').onchange=event=>setAppearance(event.target.value);
    }else{
      const step=Math.min(4,draft.step),[title,copy]=stages[step];const resumed=resuming;resuming=false;
      const chapters=['Tone','Aims','Language','Boundaries','Your tools'],letters=['T','A','L','B','Y'];
      stage.innerHTML=`<div class="onboard-shell"><header><img class="onboard-signature" src="assets/brand/talby-wordmark-black.png" alt="Talby" width="1772" height="886"><button class="onboard-later" id="onboard-later">Save & finish later</button></header>
        <div class="onboard-body" data-step="${step}"><section class="onboard-direction">
        <span class="onboard-letter" aria-hidden="true" data-letter="${letters[step]}">${letters[step]}</span><p class="onboard-eyebrow">${chapters[step]}</p><h1 id="onboard-title" tabindex="-1">${title}</h1><p class="onboard-subtitle">${copy}</p>
        <ol class="onboard-rail" aria-label="Personalization progress">${chapters.map((label,i)=>`<li ${i===step?'aria-current="step"':''}><span class="${i<step?'done':i===step?'active':''}" aria-hidden="true">${letters[i]}</span><span class="sr-only">${label}${i<step?' complete':''}</span></li>`).join('')}</ol>
        <small>Step ${step+1} of ${chapters.length} · about ${(chapters.length-step)*10} seconds left</small>${resumed?`<p class="onboard-resume" role="status">Welcome back. ${chapters.length-step===1?'One choice':`${chapters.length-step} choices`} left.</p>`:''}</section>
        <div class="onboard-form-wrap"><form id="onboard-form">${fields(step)}<footer><button class="onboard-secondary" type="button" id="onboard-back">Back</button><span class="onboard-keys" aria-hidden="true"><kbd>1</kbd>–<kbd>${fieldCount(step)}</kbd> to choose · <kbd>Enter</kbd> to continue</span><button class="onboard-primary" type="submit">${step===4?'Finish setup':'Continue'}</button></footer></form><p id="onboard-status" class="onboard-status" role="status"></p><p id="onboard-error" role="alert"></p></div></div></div>`;
      $('onboard-form').addEventListener('change',event=>{const {name,value,type}=event.target;if(!name)return;if(name==='appearance'){setAppearance(value);return;}if(name==='style')restyle(value);if(type==='checkbox')draft[name]=[...dialog.querySelectorAll(`input[name="${name}"]:checked`)].map(input=>input.value);else draft[name]=value;});
      $('onboard-form').onsubmit=event=>{event.preventDefault();save(step+1,step===4);};
      $('onboard-back').onclick=()=>step?save(step-1,false):showEntry();
      $('onboard-later').onclick=()=>save(step,false,true);
      if($('onboard-access-now'))$('onboard-access-now').onclick=()=>window.TalbyAccess.open('recommended');
    }
    dialog.scrollTop=0;
    $('onboard-title')?.focus({preventScroll:true});
  }
  function showEntry(){entry=true;draw();}
  function fieldCount(step){return [4,6,3,2,3][step]||4;}
  function restyle(style){
    const reply=$('onboard-preview-reply');if(!reply)return;
    reply.dataset.style=style;reply.classList.remove('restyled');void reply.offsetWidth;reply.classList.add('restyled');
    setText(reply,SAMPLE.answers[style]||SAMPLE.answers.calm);
  }
  // The finish card spells T·A·L·B·Y with what each chapter now means for this person.
  function profileCard(){
    const goals=(draft.goals||[]).map(v=>label('goals',v)).filter(Boolean),tools=(draft.tools||[]).map(v=>label('tools',v)).filter(Boolean);
    const rows=[
      ['T','Tone',label('style',draft.style)||'Calm & concise'],
      ['A','Aims',goals.length?goals.join(', '):'Anything you ask'],
      ['L','Language',`${label('language',draft.language)||'Follow my question'} · ${label('responseLength',draft.responseLength)||'Balanced'} answers`],
      ['B','Boundaries',label('boundaries',draft.boundaries)||'Use existing safeguards'],
      ['Y','Your tools',tools.length?tools.join(', '):'Decide later']
    ];
    return `<dl class="onboard-card" aria-label="Your Talby">${rows.map(([letter,name,value],i)=>`<div class="onboard-card-row"><span class="onboard-card-letter" aria-hidden="true">${letter}</span><dt>${name}</dt><dd>${value}</dd><dd class="onboard-card-edit"><button type="button" class="onboard-link" data-edit-step="${i}" aria-label="Change ${name}">Change</button></dd></div>`).join('')}</dl>`;
  }
  // "Try it now" runs a real first command through the normal pipeline and shows Talby's measured time.
  let trial=null;
  function ms(value){return value<1000?`${Math.max(0.01,value/1000).toFixed(2)} s`:`${(value/1000).toFixed(1)} s`;}
  async function tryIt(){
    const input=$('onboard-try-input'),result=$('onboard-try-result');
    const text=(input?.value.trim()||TRY[0]);if(!result||trial?.pending)return;
    const seen=new Set((latest.messages||[]).map(m=>m.id));
    trial={pending:true,text,seen,started:performance.now()};
    result.dataset.state='working';setText(result,'Working…');
    try{
      const run=window.talby.submitCommand?await window.talby.submitCommand(text):(await window.talby.command(text),{ok:true});
      if(run&&run.ok===false)throw new Error(run.error||'Talby couldn’t run that. Try another example.');
      clearTimeout(trial.timer);const current=trial;
      trial.timer=setTimeout(()=>{if(trial===current&&trial.pending){trial.pending=false;result.dataset.state='slow';setText(result,'Still working. The answer will be waiting in your chat.');}},8000);
      showTrial();
    }catch(error){trial.pending=false;result.dataset.state='error';setText(result,error.message);}
  }
  function showTrial(){
    if(!trial?.pending)return;const result=$('onboard-try-result');if(!result)return;
    const reply=(latest.messages||[]).find(m=>!trial.seen.has(m.id)&&m.role==='assistant');
    if(!reply)return;
    trial.pending=false;clearTimeout(trial.timer);
    const took=Number.isFinite(reply.doneMs)?reply.doneMs:performance.now()-trial.started;
    result.dataset.state='done';result.replaceChildren();
    const text=document.createElement('span');text.textContent=String(reply.text||'').split('\n')[0].slice(0,180);
    const badge=document.createElement('b');badge.className='onboard-speed';badge.textContent=`Done in ${ms(took)}`;
    result.append(text,badge);
  }
  async function save(step,complete,close=false){
    if(busy)return;
    const request={profile};
    pendingSave=request;busy=true;
    const form=$('onboard-form');
    form?.setAttribute('aria-busy','true');setText($('onboard-error'),'');
    setText($('onboard-status'),'Saving your preferences…');
    const focused=document.activeElement;
    dialog.querySelectorAll('button,input').forEach(node=>node.disabled=true);
    try{
      const result=await window.talby.memory({...draft,action:'onboarding',profileId:request.profile,step,complete});
      if(pendingSave!==request)return;
      if(result.profileId!==request.profile)throw new Error('Your profile changed. Reopen personalization.');
      draft=structuredClone(result.onboarding);
      if(close)leave();else draw();
    }catch(error){
      if(pendingSave!==request)return;
      if($('onboard-error'))$('onboard-error').textContent=error.message;
      dialog.querySelectorAll('button,input').forEach(node=>node.disabled=false);
      if(focused?.isConnected)focused.focus({preventScroll:true});
    }finally{
      if(pendingSave===request){pendingSave=null;busy=false;form?.removeAttribute('aria-busy');setText($('onboard-status'),'');}
    }
  }
  function open(fromStart=false){
    if(!latest?.personal?.ready||!window.talby.memory||busy||dialog?.open)return;
    ensure();
    profile=latest.personal.profileId;
    draft=structuredClone(latest.personal.onboarding);
    draft.language=latest.personal.preferences.language;
    draft.responseLength=latest.personal.preferences.responseLength;
    if(fromStart||draft.complete){draft.complete=false;draft.step=0;}
    // Sensible defaults: pressing Enter through every step gives a good setup (each is marked Recommended).
    for(const [key,options] of Object.entries(OPTIONS)){const rec=options.find(o=>o[3]);if(rec&&key in draft&&!draft[key])draft[key]=rec[0];}
    if(draft.language==='el')draft.language='auto';
    entry=draft.step===0;playedIntro=false;resuming=!entry;
    if(!dialog.open)dialog.showModal();
    draw();
  }
  function update(state){
    latest=state;showTrial();
    if(dialog?.open&&profile!==state.personal?.profileId&&!signIn){dialog.close();dialog.removeAttribute('aria-busy');profile=null;pendingSave=null;busy=false;}
    if(state.native&&!state.onboardingSuppressed&&state.personal?.ready&&!state.personal.onboarding?.complete&&dismissed!==state.personal.profileId&&!dialog?.open)open();
  }
  window.TalbyOnboarding={open,update};
})();
