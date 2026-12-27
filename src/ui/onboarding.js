'use strict';
(()=>{
  const $=id=>document.getElementById(id);
  let resuming=false,stage=null,latest=null,dialog=null,profile=null,draft=null,entry=true,playedIntro=false,busy=false,dismissed=null,pendingSave=null,signIn=null,editing=false;
  const stages=[
    ['How should I sound?','Pick a tone and see how the same answer changes.'],
    ['Scan to set up','Your phone does the sign-up. Talby can then work out tasks it has never seen.'],
    ['How do we talk?','Choose how to ask and how I reply.'],
    ['When should I ask?','Choose which actions you want to review before Talby runs them.'],
    ['Where shall we start?','Pick tools to set up from the welcome screen. You can also connect them later.']
  ];
  // One source for every choice, so the questions and the finish card always use the same words.
  const OPTIONS={
    style:[['calm','Calm & concise','',true],['warm','Warm & conversational'],['direct','Direct & efficient'],['analytical','Detailed & analytical']],
    goals:[['study','Study & learning'],['focus','Focus & productivity'],['writing','Writing & research'],['computer','Everyday computer tasks'],['planning','Planning & organization'],['projects','Personal projects']],
    language:[['auto','Match my question','',true],['en','English']],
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
    return `<fieldset><legend class="${key==='style'?'sr-only':''}">${title}</legend><div class="onboard-options">${options.map(([v,text,detail,recommended])=>`<label class="onboard-option"><input type="${multiple?'checkbox':'radio'}" name="${key}" value="${v}" ${(multiple?value.includes(v):value===v)?'checked':''}><span>${text}${recommended?'<em class="onboard-rec">Recommended</em>':''}${detail?`<small>${detail}</small>`:''}</span><i aria-hidden="true"></i></label>`).join('')}</div></fieldset>`;
  }
  function preview(style){
    return `<figure class="onboard-preview" aria-label="Preview of Talby’s replies"><figcaption>Preview</figcaption><p class="onboard-preview-ask">${SAMPLE.question}</p><p class="onboard-preview-reply" id="onboard-preview-reply" aria-live="polite" data-style="${style}">${SAMPLE.answers[style]||SAMPLE.answers.calm}</p></figure>`;
  }
  function fields(step){
    if(step===0)return group('style','Reply style',OPTIONS.style)+preview(draft.style);
    if(step===1)return window.TalbyCloudSetup.markup();
    if(step===2)return group('language','Answer language',OPTIONS.language)+group('responseLength','Answer length',OPTIONS.responseLength)+group('voice','Preferred input',OPTIONS.voice);
    if(step===3)return group('boundaries','Before acting, Talby should…',OPTIONS.boundaries);
    const access=window.TalbyAccess?`<div class="onboard-access"><p><strong>Optional access</strong> · Review voice, windows, folders and Chrome before connecting.</p><button type="button" class="onboard-secondary" id="onboard-access-now">Review access</button></div>`:'';
    return access+group('tools','Where would you like to begin? Optional.',OPTIONS.tools,true)+`<p class="onboard-note">Choosing a tool here doesn’t grant access. You can connect it later.</p>`;
  }
  // Appearance is a device setting, not part of the profile: it saves at once so the whole screen previews it.
  async function setAppearance(value){
    const presentation=Object.fromEntries(['textSize','contrast','surfaces','mascot','lineSpacing','reduceMotion'].filter(k=>latest.settings&&k in latest.settings).map(k=>[k,latest.settings[k]]));
    try{const next=await window.talby.settings({presentation:{...presentation,appearance:value}});if(next?.settings)latest={...latest,settings:next.settings};}
    catch(error){setText($('onboard-error'),error.message);}
  }
  // Keys 1–9 pick the matching option in the question that has focus (or the first one); Enter continues.
  function shortcut(event){


    if(event.isComposing||event.altKey||event.ctrlKey||event.metaKey)return;
    if(!entry&&!draft?.complete&&!busy&&event.key==='Enter'&&event.target.id==='onboard-title'){
      event.preventDefault();$('onboard-form')?.requestSubmit();return;
    }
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
  function leave(){window.TalbyCloudSetup.stop();dismissed=profile;dialog?.close();const mic=$('mic');const target=draft?.voice==='voice'&&mic&&!mic.disabled?mic:$('command');target?.focus();}
  const cloudOn=()=>Boolean(latest?.freeCloud?.connected||latest?.intelligence?.freeCloud?.connected);
  function draw(){
    window.TalbyCloudSetup.stop();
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
      stage.innerHTML=`<div class="onboard-entry"><button class="onboard-later" id="onboard-later">Set up later</button>
        <div class="onboard-entry-copy">
        <div class="first-light" aria-hidden="true"><div class="first-turtle">${window.TalbyVisual.turtle()}</div><i></i><i></i></div><h1 id="onboard-title" tabindex="-1"></h1>
        <p>${signedIn?'Your account is ready. Tell me what you need.':'Tell me what you need and I’ll do it on this PC. No account.'}</p>
        <label class="onboard-name"><span>What should I call you?</span><input id="onboard-name" type="text" maxlength="40" autocomplete="given-name" spellcheck="false" placeholder="Your first name (optional)"></label>
        <div class="onboard-entry-actions"><button class="onboard-primary" id="onboard-talk"><i class="onboard-mic" aria-hidden="true"></i>Start talking</button>
        <button class="onboard-secondary" id="onboard-type">I’ll type</button></div>
        <p class="onboard-promise">Turns on your microphone. What you say becomes text on this PC and is never uploaded.</p>
        <p class="onboard-more"><button type="button" class="onboard-link" id="onboard-local">Make it yours first</button>${canSignIn?'<button type="button" class="onboard-link" id="onboard-google">Continue with Google</button>':''}</p>
        <button type="button" class="onboard-display" id="onboard-display">Display &amp; accessibility</button>
        <p id="onboard-status" class="onboard-status" role="status"></p><p id="onboard-error" role="alert"></p></div></div>`;
      $('onboard-display').onclick=event=>window.TalbyPresentation.open(latest.settings||{},event.currentTarget);
      const firstName=latest.account?.displayName?.trim().split(/\s+/u)[0];
      $('onboard-title').textContent=signedIn&&firstName?`Hey, ${firstName}.`:'Hi, I’m Talby.';
      const intro=dialog.querySelector('.onboard-entry');
      if(!playedIntro)intro.classList.add('first-visit');
      playedIntro=true;
      const nameInput=$('onboard-name');nameInput.value=draft.name||latest.account?.displayName?.trim().split(/\s+/u)[0]||'';
      const welcome=$('onboard-title'),original=welcome.textContent;
      const greet=()=>{
        const first=nameInput.value.trim().split(/\s+/u)[0];
        const safe=first&&/^[\p{L}\p{M}’'-]{1,14}$/u.test(first);
        welcome.textContent=safe?'Hi, '+first+'.':original;
        intro.classList.toggle('has-name',Boolean(safe));
      };
      nameInput.addEventListener('input',greet);
      greet();
      const takeName=()=>{const name=nameInput.value.trim().replace(/\s+/gu,' ');if(name&&!/^[\p{L}\p{M} .'’-]{1,40}$/u.test(name)){setText($('onboard-error'),'Use letters only for your name, or leave it empty.');nameInput.focus();return false;}draft.name=name;return true;};
      const begin=()=>{if(busy||!takeName())return;entry=false;draw();};
      // One tap from hello to working: recommended choices now, the five chapters stay one tap away afterwards.
      const quick=async voice=>{if(busy||!takeName())return;draft.voice=voice?'voice':'text';if(!await save(5,true,false,true))return;if(voice)void startVoice();};
      // Enter moves to the button instead of pressing it, so a name alone never turns the microphone on.
      nameInput.onkeydown=event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();$('onboard-talk').focus();}};
      $('onboard-later').onclick=leave;$('onboard-local').onclick=begin;$('onboard-talk').onclick=()=>quick(true);$('onboard-type').onclick=()=>quick(false);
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
      stage.innerHTML=`<div class="onboard-finish"><h1 id="onboard-title" tabindex="-1">Ready.</h1><p id="onboard-finish-line">Try one now. It runs for real.</p>
        <section class="onboard-voice" id="onboard-voice" aria-label="Voice" data-voice="off"><div><strong id="onboard-voice-title" role="status"></strong><small id="onboard-voice-detail"></small></div><button type="button" class="onboard-secondary" id="onboard-voice-action"></button><progress id="onboard-voice-progress" max="100" aria-label="Voice download" hidden></progress></section>
        <form class="onboard-try" id="onboard-try" aria-label="Try Talby">
        <div class="onboard-try-row"><input id="onboard-try-input" type="text" autocomplete="off" aria-label="Ask Talby something" placeholder="${TRY[0]}"><button class="onboard-secondary" type="submit">Run</button></div>
        <div class="onboard-try-chips">${TRY.map(text=>`<button type="button" class="onboard-chip" data-try="${text}">${text}</button>`).join('')}</div>
        <p class="onboard-try-result" id="onboard-try-result" role="status" aria-live="polite"></p></form>
        <div class="onboard-finish-actions"><button class="onboard-primary" id="onboard-open">Open Talby</button>${cloudOn()?'':'<button type="button" class="onboard-secondary" id="onboard-scan" data-edit-step="1">Scan to set up cloud tasks</button>'}${nextSteps}</div>
        <details class="onboard-yours" id="onboard-yours"${editing?' open':''}><summary>Make it yours</summary>
        ${profileCard()}
        <fieldset class="onboard-look"><legend>Look</legend><div class="onboard-look-options">${OPTIONS.appearance.map(([v,text])=>`<label><input type="radio" name="appearance" value="${v}" ${(latest.settings?.appearance||'system')===v?'checked':''}><span>${text}</span></label>`).join('')}</div></fieldset>
        <details id="guide-rehearsal"><summary>Try a screen guide</summary><p class="guide-example">Practice here. This example only uses the buttons below.</p>
          <div class="lesson-stage">
            <svg viewBox="0 0 300 94" preserveAspectRatio="none" aria-hidden="true">
              <path class="lesson-ink" pathLength="1" stroke-dasharray="1" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
            </svg>
            <button type="button"><span>File</span></button>
          </div>
          <p role="status" aria-live="polite"></p>
        </details></details>
        </div>`;
      editing=false;
      if(draft.name)setText($('onboard-title'),`Ready, ${draft.name}.`);
      $('onboard-open').onclick=leave;$('onboard-voice-action').onclick=voiceAction;showVoice();
      rehearse();
      if($('onboard-access'))$('onboard-access').onclick=()=>{leave();window.TalbyAccess.open('recommended');};
      dialog.querySelectorAll('[data-edit-step]').forEach(button=>button.onclick=()=>{editing=true;save(Number(button.dataset.editStep),false);});
      dialog.querySelectorAll('[data-try]').forEach(button=>button.onclick=()=>{$('onboard-try-input').value=button.dataset.try;tryIt();});
      $('onboard-try').onsubmit=event=>{event.preventDefault();tryIt();};
      dialog.querySelector('.onboard-look').onchange=event=>setAppearance(event.target.value);
    }else{
      const step=Math.min(4,draft.step),[title,copy]=stages[step];const resumed=resuming&&!editing;resuming=false;
      const chapters=['Tone','Abilities','Language','Boundaries','Your tools'],letters=['T','A','L','B','Y'];
      stage.innerHTML=`<div class="onboard-shell"><header><img class="onboard-signature" src="assets/brand/talby-wordmark-black.png" alt="Talby" width="1772" height="886"><button class="onboard-later" id="onboard-later">Save & finish later</button></header>
        <div class="onboard-body" data-step="${step}"><section class="onboard-direction">
        <span class="onboard-letter" aria-hidden="true" data-letter="${letters[step]}">${letters[step]}</span><p class="onboard-eyebrow">${chapters[step]}</p><h1 id="onboard-title" tabindex="-1">${title}</h1><p class="onboard-subtitle">${copy}</p>
        <ol class="onboard-rail" aria-label="Personalization progress">${chapters.map((label,i)=>`<li ${i===step?'aria-current="step"':''}><span class="${i<step?'done':i===step?'active':''}" aria-hidden="true">${letters[i]}</span><span class="sr-only">${label}${i<step?' complete':''}</span></li>`).join('')}</ol>
        <small>Step ${step+1} of ${chapters.length}</small>${resumed?`<p class="onboard-resume" role="status">Welcome back. ${chapters.length-step===1?'One choice':`${chapters.length-step} choices`} left.</p>`:''}</section>
        <div class="onboard-form-wrap"><form id="onboard-form">${fields(step)}<footer><button class="onboard-secondary" type="button" id="onboard-back">Back</button><span class="onboard-keys" aria-hidden="true"${step===1?' hidden':''}><kbd>1</kbd>–<kbd>${fieldCount(step)}</kbd> to choose · <kbd>Enter</kbd> to continue</span><button class="onboard-primary" type="submit">${editing?'Save':step===4?'Finish setup':'Continue'}</button></footer></form><p id="onboard-status" class="onboard-status" role="status"></p><p id="onboard-error" role="alert"></p></div></div></div>`;
      $('onboard-form').addEventListener('change',event=>{const {name,value,type}=event.target;if(!name)return;if(name==='appearance'){setAppearance(value);return;}if(name==='style')restyle(value);if(type==='checkbox')draft[name]=[...dialog.querySelectorAll(`input[name="${name}"]:checked`)].map(input=>input.value);else draft[name]=value;});
      const go=()=>{if(editing)save(5,true,false,true);else save(step+1,step===4);};
      $('onboard-form').onsubmit=event=>{event.preventDefault();if(step===1&&!window.TalbyCloudSetup.connected()&&!cloudOn())window.TalbyCloudSetup.warn(go);else go();};
      if(step===1)window.TalbyCloudSetup.start();
      $('onboard-back').onclick=()=>editing?save(5,true,false,true):step?save(step-1,false):showEntry();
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
    reply.dataset.style=style;
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches&&document.documentElement.dataset.motion!=='reduce'){
      reply.getAnimations().forEach(a=>a.cancel());
      reply.animate([{transform:'translateY(3px)'},{transform:'none'}],{duration:180,easing:'ease-out'});
    }
    setText(reply,SAMPLE.answers[style]||SAMPLE.answers.calm);
  }
  // The finish card spells T·A·L·B·Y with what each chapter now means for this person.
  function profileCard(){
    const tools=(draft.tools||[]).map(v=>label('tools',v)).filter(Boolean);
    const rows=[
      ['T','Tone',label('style',draft.style)||'Calm & concise'],
      ['A','Abilities',cloudOn()?'Cloud tasks on':'Cloud not set up'],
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
    // The first answer a person ever sees says where it was worked out (the Talby mark, CAT-A463).
    if(reply.route==='pc'||reply.route==='local'){badge.dataset.place='local';badge.textContent+=' on this PC';}
    result.append(text,badge);
  }
  // Voice arrives while the first request already works: the line shows what is really happening with the microphone.
  let voiceError='',hearing=false;
  async function startVoice(){
    voiceError='';
    try{await window.talby.audio(true);}catch(error){voiceError=error.message;}
    showVoice();
  }
  async function voiceAction(){
    if(!latest.settings?.voiceEnabled||voiceError||latest.mic?.state==='error')return startVoice();
    try{await(latest.voice?.phase==='capturing'?window.talby.voiceStop():window.talby.activate());}catch(error){voiceError=error.message;showVoice();}
  }
  function voiceView(){
    const mic=latest.mic||{},on=latest.settings?.voiceEnabled===true,keys=latest.shortcut||'Ctrl + Shift + Space',phase=latest.voice?.phase;
    if(voiceError)return {state:'error',title:'Voice isn’t on yet',detail:voiceError,action:'Try again'};
    if(!on)return {state:'off',title:'Prefer to talk?',detail:'Your voice becomes text on this PC and is never uploaded.',action:'Turn on voice'};
    if(mic.state==='error')return {state:'error',title:'Voice isn’t on yet',detail:mic.message||'The microphone could not start.',action:'Try again'};
    if(mic.state!=='ready')return {state:'starting',title:'Getting your voice ready',detail:(mic.message||'Starting your microphone…').replace(/ You can keep using Talby by typing\.$/,''),progress:Number.isFinite(mic.progress)&&/%/.test(mic.message||'')?mic.progress:null};
    if(phase==='capturing')return {state:'listening',title:'Listening…',detail:'Say it the way you’d say it to a friend.',action:'Done'};
    if(phase==='transcribing')return {state:'working',title:'Got it',detail:'Working on it…'};
    return {state:'ready',title:'I can hear you',detail:`Press ${keys} in any app and speak.`,action:'Speak now'};
  }
  function showVoice(){
    const row=$('onboard-voice');if(!row)return;
    const view=voiceView(),action=$('onboard-voice-action'),bar=$('onboard-voice-progress');
    row.dataset.voice=view.state;
    if($('onboard-voice-title').textContent!==view.title)setText($('onboard-voice-title'),view.title);
    if($('onboard-voice-detail').textContent!==view.detail)setText($('onboard-voice-detail'),view.detail);
    action.hidden=!view.action||!window.talby.audio;if(view.action&&action.textContent!==view.action)setText(action,view.action);
    bar.hidden=view.progress==null;if(view.progress!=null)bar.value=view.progress;
    // A spoken first request shows its answer and measured time in the same place as a typed one.
    if(view.state==='listening'&&!hearing&&!trial?.pending){trial={pending:true,text:'',seen:new Set((latest.messages||[]).map(m=>m.id)),started:performance.now()};const result=$('onboard-try-result');result.dataset.state='working';setText(result,'');}
    hearing=view.state==='listening';
  }
  async function save(step,complete,close=false,express=false){
    if(busy)return false;
    const request={profile};
    pendingSave=request;busy=true;
    const form=$('onboard-form');
    form?.setAttribute('aria-busy','true');setText($('onboard-error'),'');
    const notice=setTimeout(()=>{if(pendingSave===request)setText($('onboard-status'),'Saving your preferences…');},180);
    const focused=document.activeElement;
    dialog.querySelectorAll('button,input').forEach(node=>node.disabled=true);
    try{
      const result=await window.talby.memory({...draft,action:'onboarding',profileId:request.profile,step,complete,...(express?{express:true}:{})});
      clearTimeout(notice);
      if(pendingSave!==request)return false;
      if(result.profileId!==request.profile)throw new Error('Your profile changed. Reopen personalization.');
      draft=structuredClone(result.onboarding);
      if(complete)entry=false;
      if(close)leave();else draw();
      return true;
    }catch(error){
      clearTimeout(notice);
      if(pendingSave!==request)return false;
      setText($('onboard-status'),'');
      if($('onboard-error'))$('onboard-error').textContent=error.message;
      dialog.querySelectorAll('button,input').forEach(node=>node.disabled=false);
      if(focused?.isConnected)focused.focus({preventScroll:true});
      return false;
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
    entry=draft.step===0;playedIntro=false;resuming=!entry;editing=false;voiceError='';
    if(!dialog.open)dialog.showModal();
    draw();
  }
  function update(state){
    latest=state;showTrial();showVoice();
    if(dialog?.open&&profile!==state.personal?.profileId&&!signIn){dialog.close();dialog.removeAttribute('aria-busy');profile=null;pendingSave=null;busy=false;}
    if(state.native&&!state.onboardingSuppressed&&state.personal?.ready&&!state.personal.onboarding?.complete&&dismissed!==state.personal.profileId&&!dialog?.open)open();
  }
  window.TalbyOnboarding={open,update};
})();
