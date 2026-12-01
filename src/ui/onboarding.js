'use strict';
(()=>{
  const $=id=>document.getElementById(id);
  let latest=null,dialog=null,profile=null,draft=null,entry=true,playedIntro=false,busy=false,dismissed=null,pendingSave=null,signIn=null;
  const stages=[
    ['How should I respond?','Choose the style you want Talby to use by default.'],
    ['What brings you here?','Pick the kinds of work you want help with.'],
    ['How do we talk?','Choose an answer language and length, then decide how to start.'],
    ['When should I ask?','Choose which actions you want to review before Talby runs them.'],
    ['Where shall we start?','Pick tools to set up from the welcome screen. You can also connect them later.']
  ];
  function group(key,title,options,multiple=false){
    return `<fieldset><legend>${title}</legend><div class="onboard-options">${options.map(([value,label,detail])=>`<label class="onboard-option"><input type="${multiple?'checkbox':'radio'}" name="${key}" value="${value}" ${(multiple?draft[key].includes(value):draft[key]===value)?'checked':''}><span>${label}${detail?`<small>${detail}</small>`:''}</span><i aria-hidden="true"></i></label>`).join('')}</div></fieldset>`;
  }
  function fields(step){
    if(step===0)return group('style','What should working together feel like?',[['calm','Calm & concise'],['warm','Warm & conversational'],['direct','Direct & efficient'],['analytical','Detailed & analytical']]);
    if(step===1)return group('goals','What matters most? Choose any.',[['study','Study & learning'],['focus','Focus & productivity'],['writing','Writing & research'],['computer','Everyday computer tasks'],['planning','Planning & organization'],['projects','Personal projects']],true);
    if(step===2)return group('language','Answer language',[['auto','Follow my question'],['en','English'],['el','<span lang="el">Ελληνικά</span>']])+group('responseLength','Answer length',[['concise','Brief'],['balanced','Balanced'],['detailed','Detailed']])+group('voice','Preferred input',[['choose','Ask me later'],['voice','Voice'],['text','Text']]);
    if(step===3)return group('boundaries','Before acting, Talby should…',[['standard','Use existing safeguards','Run authorized local tasks; keep each tool’s permissions and confirmations.'],['ask','Ask before every supported tool action','Review the action and its target before Talby runs it.']]);
    return group('tools','Where would you like to begin? Optional.',[['browser','Chrome','Read and interact with tabs you explicitly share.'],['files','Files & documents','Choose individual folders and their access level.'],['productivity','Focus & productivity','Timers, local apps and personal shortcuts.']],true)+`<p class="onboard-note">Calendar sync and email sending are not available yet. Choosing Chrome or files does not connect them or grant access.</p>`;
  }
  function ensure(){
    if(dialog)return;
    dialog=document.createElement('dialog');dialog.id='talby-onboarding';dialog.setAttribute('aria-labelledby','onboard-title');document.body.append(dialog);
    dialog.addEventListener('cancel',event=>{event.preventDefault();if(!busy)leave();});
  }
  function leave(){dismissed=profile;dialog?.close();const mic=$('mic');const target=draft?.voice==='voice'&&mic&&!mic.disabled?mic:$('command');target?.focus();}
  function draw(){
    if(!dialog?.open)return;
    const previousStep=dialog.querySelector('.onboard-body')?.dataset.step;
    dialog.dataset.travel=previousStep!==undefined&&draft.step<Number(previousStep)?'back':'forward';
    if(entry){
      const signedIn=latest.account?.signedIn;
      const canSignIn=latest.account?.configured&&!signedIn;
      dialog.innerHTML=`<div class="onboard-entry"><button class="onboard-skip" id="onboard-skip">Skip intro</button><button class="onboard-later" id="onboard-later">Set up later</button>
        <talby-awakening aria-hidden="true"></talby-awakening>
        <div class="onboard-entry-copy"><img class="onboard-wordmark" src="assets/brand/talby-wordmark-black.png" alt="Talby" width="1772" height="886"><h1 id="onboard-title" tabindex="-1"></h1>
        <p>${signedIn?'Your Talby account is ready. Choose how you want to work together.':canSignIn?'Use Google to sign in, or set up a local profile on this device.':'Choose how Talby responds and when it asks before acting.'}</p>
        <div class="onboard-entry-actions">${canSignIn?'<button class="onboard-primary" id="onboard-google">Continue with Google</button>':''}
        <button class="${canSignIn?'onboard-secondary':'onboard-primary'}" id="onboard-local">${signedIn?'Begin personalization':canSignIn?'Continue on this device':'Get started'}</button></div>
        <button type="button" class="onboard-display" id="onboard-display">Display &amp; accessibility</button>
        <p id="onboard-status" class="onboard-status" role="status"></p><p id="onboard-error" role="alert"></p></div></div>`;
      $('onboard-display').onclick=event=>window.TalbyPresentation.open(latest.settings||{},event.currentTarget);
      const firstName=latest.account?.displayName?.trim().split(/\s+/u)[0];
      $('onboard-title').textContent=signedIn&&firstName?`Hey, ${firstName}.`:'Welcome to Talby.';
      const intro=dialog.querySelector('.onboard-entry'),skip=$('onboard-skip');
      const scene=intro.querySelector('talby-awakening');
      const stopIntro=()=>{if(!intro.isConnected)return;intro.classList.add('intro-skipped');skip.hidden=true;scene.finish?.();};
      if(playedIntro||latest.settings?.reduceMotion||matchMedia('(prefers-reduced-motion: reduce)').matches||!scene.play)stopIntro();
      else{
        scene.play(()=>{if(document.activeElement===skip&&!busy)$('onboard-local')?.focus();stopIntro();});
      }
      playedIntro=true;
      skip.onclick=()=>{stopIntro();$('onboard-local').focus();};
      $('onboard-later').onclick=leave;$('onboard-local').onclick=()=>{if(!busy){entry=false;draw();}};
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
      const nextSteps=`${draft.voice==='voice'&&latest.settings?.voiceEnabled===false?'<button class="onboard-secondary" id="onboard-voice">Set up voice</button>':''}${draft.tools.includes('browser')?'<button class="onboard-secondary" id="onboard-chrome">Set up Chrome access</button>':''}${draft.tools.includes('files')?'<button class="onboard-secondary" id="onboard-files">Connect a folder</button>':''}`;
      dialog.innerHTML=`<div class="onboard-finish"><img class="onboard-wordmark" src="assets/brand/talby-wordmark-black.png" alt="Talby" width="1772" height="886"><h1 id="onboard-title" tabindex="-1">Welcome to Talby.</h1><p>Your preferences are saved. You can change them in Personal memory.</p><button class="onboard-primary" id="onboard-open">Open Talby</button>${nextSteps?`<div class="onboard-next-steps" role="group" aria-label="Optional setup">${nextSteps}</div>`:''}</div>`;
      $('onboard-open').onclick=leave;
      if($('onboard-voice'))$('onboard-voice').onclick=()=>{leave();$('settings-button').click();};
      for(const [id,section] of [['onboard-chrome','chrome'],['onboard-files','files']])if($(id))$(id).onclick=()=>{leave();window.TalbyAccess.open(section);};
    }else{
      const step=Math.min(4,draft.step),[title,copy]=stages[step];
      const chapters=['Tone','Aims','Language','Boundaries','Your tools'],letters=['T','A','L','B','Y'];
      dialog.innerHTML=`<div class="onboard-shell"><header><img class="onboard-signature" src="assets/brand/talby-wordmark-black.png" alt="Talby" width="1772" height="886"><button class="onboard-later" id="onboard-later">Save & finish later</button></header>
        <div class="onboard-body" data-step="${step}"><section class="onboard-direction">
        <span class="onboard-letter" aria-hidden="true">${letters[step]}</span><p class="onboard-eyebrow">${chapters[step]}</p><h1 id="onboard-title" tabindex="-1">${title}</h1><p class="onboard-subtitle">${copy}</p>
        <ol class="onboard-rail" aria-label="Personalization progress">${chapters.map((label,i)=>`<li ${i===step?'aria-current="step"':''}><span class="${i<step?'done':i===step?'active':''}" aria-hidden="true">${letters[i]}</span><span class="sr-only">${label}${i<step?' complete':''}</span></li>`).join('')}</ol>
        <small>Step ${step+1} of ${chapters.length}</small></section>
        <div class="onboard-form-wrap"><form id="onboard-form">${fields(step)}<footer><button class="onboard-secondary" type="button" id="onboard-back">Back</button><button class="onboard-primary" type="submit">${step===4?'Finish setup':'Continue'}</button></footer></form><p id="onboard-status" class="onboard-status" role="status"></p><p id="onboard-error" role="alert"></p></div></div></div>`;
      $('onboard-form').addEventListener('change',event=>{const {name,value,type}=event.target;if(!name)return;if(type==='checkbox')draft[name]=[...dialog.querySelectorAll(`input[name="${name}"]:checked`)].map(input=>input.value);else draft[name]=value;});
      $('onboard-form').onsubmit=event=>{event.preventDefault();save(step+1,step===4);};
      $('onboard-back').onclick=()=>step?save(step-1,false):showEntry();
      $('onboard-later').onclick=()=>save(step,false,true);
    }
    dialog.scrollTop=0;
    $('onboard-title')?.focus({preventScroll:true});
  }
  function showEntry(){entry=true;draw();}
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
    entry=draft.step===0;playedIntro=false;
    if(!dialog.open)dialog.showModal();
    draw();
  }
  function update(state){
    latest=state;
    if(dialog?.open&&profile!==state.personal?.profileId&&!signIn){dialog.close();dialog.removeAttribute('aria-busy');profile=null;pendingSave=null;busy=false;}
    if(state.native&&!state.onboardingSuppressed&&state.personal?.ready&&!state.personal.onboarding?.complete&&dismissed!==state.personal.profileId&&!dialog?.open)open();
  }
  window.TalbyOnboarding={open,update};
})();
