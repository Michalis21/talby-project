'use strict';
const $=id=>document.getElementById(id);
let state,lastCommand='',lastHistory='',renderedChat,sending=false,navigatingChat=false,toastTimer,modalReturnFocus,backdropPressed=false;
const modal=$('modal'),thread=$('thread'),messageList=$('messages'),commandInput=$('command'),submitCommand=$('command-form').querySelector('[type=submit]');
let microphoneTestForm=null;
const messageRows=new Map(),historyRows=new Map(),drafts=new Map();
const calendarMonth=new Intl.DateTimeFormat(undefined,{month:'short'});
const jumpLatest=$('jump-latest');
const escapeHTML=value=>String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
function setText(node,value){const text=String(value??'');if(node&&node.textContent!==text)node.textContent=text;}
const routinesByGoal={
  study:['Start a study timer','Set a timer for 25 minutes'],
  focus:['Start a focus timer','Set a timer for 25 minutes'],
  writing:['Draft in Notepad','Open Notepad'],
  computer:['Open Calculator','Open Calculator'],
  planning:['Check today’s calendar','Open calendar'],
  projects:['Write a project note','Open Notepad']
};
function updateWelcomePreferences(onboarding){
  const host=$('welcome-routines');
  const goals=onboarding?.complete?onboarding.goals||[]:[];
  const routines=goals.map(goal=>routinesByGoal[goal]).filter(Boolean).filter((routine,index,array)=>
    array.findIndex(item=>item[1]===routine[1])===index).slice(0,2);
  const key=JSON.stringify(routines);
  if(host.dataset.routines!==key){
    host.dataset.routines=key;
    host.replaceChildren(...routines.map(([label,command])=>{
      const button=document.createElement('button');button.type='button';button.className='text-button';
      button.textContent=label;button.onclick=()=>stageCommand(command);
      return button;
    }));
    host.hidden=routines.length===0;
  }
  const buttons=$('voice-invitation').parentElement;
  const textFirst=onboarding?.complete&&onboarding.voice==='text';
  let type=$('type-invitation');
  if(textFirst&&!type){
    type=document.createElement('button');type.type='button';type.id='type-invitation';type.className='primary-button';
    type.textContent='Type a request';type.onclick=()=>commandInput.focus();
    buttons.prepend(type);
  }else if(!textFirst)type?.remove();
  $('voice-invitation').classList.toggle('secondary-button',Boolean(textFirst));
  $('voice-invitation').classList.toggle('primary-button',!textFirst);
}
// Every line on the opening screen comes from next.moments (src/core/personal-context.cjs): what is
// true about this person on this PC right now, or nothing. No stock openers, no "Type your message".
const DISCOVER=[
  {say:'What’s the latest on OpenAI?',result:'Headlines from several outlets, with a ✓ when they agree.'},
  {say:'Read my screen',result:'The words in the window in front, read on this PC.'},
  {say:'What files changed today?',result:'Your connected folders, newest first.'},
  {say:'Remind me tomorrow to call mom',result:'Rings at 9 AM unless you say another time.'},
  {say:'Open the Start menu',result:'One Windows key press, no mouse.'},
  {say:'Clean up my downloads',result:'A preview first. Nothing moves until you say go ahead.'},
  {say:'Split my screen between Chrome and Notepad',result:'Both windows move, and Windows confirms where.'}];
function renderOwnSays(says,starters){
  const list=document.querySelector('.welcome-says'),title=$('welcome-say-title');if(!list)return;
  const mine=Array.isArray(says)&&says.length>=2,own=mine?says:Array.isArray(starters)&&starters.length>=2?starters:null,key=own?JSON.stringify(own.map(x=>[x.say,x.result])):'defaults';
  if(list.dataset.says===key)return;
  if(!list.dataset.defaults)list.dataset.defaults=list.innerHTML;
  list.dataset.says=key;setText(title,mine?'Your usual':'Try saying');
  if(!own){list.innerHTML=list.dataset.defaults;
    // The third line rotates daily through things people rarely find on their own, so the opening screen keeps teaching.
    const third=list.querySelectorAll('.welcome-say')[2];
    if(third){const day=Math.floor(Date.now()/864e5),pick=DISCOVER[day%DISCOVER.length];
      third.dataset.say=pick.say;third.querySelector('.welcome-say-words').textContent=`“${pick.say}”`;third.querySelector('.welcome-say-result').textContent=pick.result;}}
  else list.replaceChildren(...own.map(item=>{
    const li=document.createElement('li'),button=document.createElement('button'),words=document.createElement('span'),result=document.createElement('span');
    button.type='button';button.className='welcome-say';button.dataset.say=item.say;button.title=item.why||'';
    words.className='welcome-say-words';words.dir='auto';words.textContent=`“${item.say}”`;
    result.className='welcome-say-result';result.textContent=item.result;
    button.append(words,result);li.append(button);return li;
  }));
  for(const say of list.querySelectorAll('.welcome-say'))say.onclick=()=>stageCommand(say.dataset.say);
}
function updateChatOpening(next){
  const line=$('welcome-line'),opening=$('thread-opening'),moments=next.moments||{};
  const onboarding=next.personal?.onboarding;
  updateWelcomePreferences(onboarding);
  const name=(onboarding?.name||'').trim()||(next.account?.signedIn&&next.account.displayName?.trim().split(/\s+/u)[0])||'';
  const greeting=next.moments?moments.greeting:(name?`Hi ${name}.`:'');
  setText($('chat-welcome-title'),greeting||'');$('chat-welcome-title').hidden=!greeting;
  window.TalbyProfile?.name(name);window.TalbyProfile?.today(next.doneToday);window.TalbyProfile?.cloud(next.freeCloud);window.TalbyProfile?.google(next.account?.signedIn?next.account.photo:null);
  const talk=shortcutKeys()?`Press ${shortcutKeys()} to talk, or type below.`:next.native?'Use the microphone button to talk, or type below.':'Type below. Talking needs the Windows app.';
  setText(line,talk);
  const fact=$('welcome-fact');setText(fact,(moments.morning&&moments.facts?.length>1?moments.facts.map(f=>f.line).join(' '):moments.opening)||'');fact.title=moments.facts?.[0]?.why||'';fact.hidden=!moments.opening;
  // Inside a conversation the opening line is only shown when there is something real to say.
  setText(opening,moments.opening||'');opening.title=moments.facts?.[0]?.why||'';opening.hidden=!next.messages.length||!moments.opening;
  const hint=moments.composerHint||(shortcutKeys()?`Ask Talby, or press ${shortcutKeys()} and talk`:'Ask Talby');
  if(commandInput.placeholder!==hint)commandInput.placeholder=hint;
  renderOwnSays(moments.says,moments.starters);
}
function toast(message){
  setText($('toast'),message);setText($('toast-announcement'),message);$('toast').hidden=false;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>{$('toast').hidden=true;setText($('toast-announcement'),'');},6500);
}
async function act(fn){try{return await fn();}catch(e){toast(e.message);return null;}}
function icon(name){return window.TalbyVisual.icon(name);}
function closeModal(){if(modal.open)modal.close();}
function ownsModal(node){return Boolean(modal.open&&node&&$('modal-content').contains(node));}
function openModal(title,content){
  cancelMicrophoneTest();delete modal.dataset.view;
  if(!modal.open)modalReturnFocus=document.activeElement;
  setText($('modal-title'),title);$('modal-content').innerHTML=content;
  window.TalbyVisual.mount(modal);
  if(!modal.open)modal.showModal();
  const initial=$('modal-content').querySelector('[autofocus]')||$('modal-title');
  initial.focus({preventScroll:true});
  modal.scrollTop=0;
}
// Links in answers open in the person's browser, never inside Talby.
thread.addEventListener('click',event=>{const link=event.target.closest?.('a[data-external]');if(!link)return;event.preventDefault();const href=window.TalbyRich?.safeLink(link.href);if(!href)return;if(window.talby?.openLink)window.talby.openLink(href).catch(()=>{});else window.open(href,'_blank','noopener,noreferrer');});
function followsConversation(){return thread.scrollHeight-thread.scrollTop-thread.clientHeight<48;}
function updateLatest(){jumpLatest.hidden=messageRows.size===0||followsConversation();}
function createMessageRow(message){
  const article=document.createElement('article');
  article.dataset.messageId=message.id;
  article.className='message '+message.role;
  // Spoken just now: the words glide down from the pill into the conversation (old messages stay still).
  if(message.role==='user'&&message.source==='voice'&&Date.now()-Number(message.time)<6000)article.classList.add('from-voice');
  if(message.role==='assistant'){
    const badge=document.createElement('span');
    badge.className='mini-brand';badge.setAttribute('aria-hidden','true');badge.textContent='t.';article.append(badge);
  }
  const body=document.createElement('div'),text=document.createElement('div'),time=document.createElement('time');
  body.className='message-body';text.className='message-text';time.className='message-time';
  text.dir='auto';
  const author=document.createElement('span');author.className='sr-only';author.textContent=message.role==='user'?'You: ':'Talby: ';
  body.append(author);
  let route=null;
  if(message.role==='assistant'){route=document.createElement('p');route.className='message-route';route.hidden=true;}
  body.append(...[text,route,time].filter(Boolean));article.append(body);
  // Every chat app lets you copy a reply; it shows when you point at the reply or tab to it.
  if(message.role==='assistant'){
    const copy=document.createElement('button');copy.type='button';copy.className='message-copy';copy.textContent='Copy';copy.setAttribute('aria-label','Copy this reply');
    copy.onclick=async()=>{try{await navigator.clipboard.writeText(text.innerText.trim());copy.textContent='Copied';}catch{copy.textContent='Couldn’t copy';}setTimeout(()=>{copy.textContent='Copy';},1400);};
    body.append(copy);
  }
  return {article,text,time,route};
}
function answerProvenance(message){
  if(message.route==='cloud'){
    const label=typeof message.model?.label==='string'&&message.model.label?message.model.label:'';
    if(!label)return 'Answered with cloud AI';
    return `Answered by ${label} in the cloud`+(message.model.escalated===true?' · moved to a stronger model to finish':'');
  }
  if(message.route==='pc')return 'Done on this PC';
  if(message.route==='web')return message.kind==='weather'?'Live weather':'Live results from the web';
  if(message.route!=='local')return '';
  return message.lowAccuracy===true?'Answered on this PC without cloud AI. Double-check important details.':'Answered on this PC';
}
// "Done in 0.4 s": measured by Talby for this request (see stampSpeed in main).
const seconds=ms=>ms<10000?(Math.max(ms,100)/1000).toFixed(1)+' s':Math.round(ms/1000)+' s';
function speedLabel(message,provenance=''){
  const timed=Number.isFinite(message.doneMs)&&message.doneMs<=60000;
  if(!timed)return provenance;
  if(Number.isFinite(message.firstWordMs))return [provenance,`first words in ${seconds(message.firstWordMs)}`].filter(Boolean).join(' · ');
  if(!provenance)return `Done in ${seconds(message.doneMs)}`;
  return /[.!?]$/.test(provenance)?`${provenance} Took ${seconds(message.doneMs)}.`:`${provenance} in ${seconds(message.doneMs)}`;
}
function updateMessageRow(row,message){
  let changed=false;
  if(row.value!==message.text||row.status!==message.status){
    const previous=row.value;
    row.value=message.text;row.status=message.status;
    const shown=message.text+(message.status==='interrupted'?' [Response interrupted]':'');if(message.role==='assistant'&&message.status!=='streaming'&&window.TalbyShoreLog?.isLog(message.text)&&window.TalbyShoreLog.render(row.text,message.text,state?.tolby?.tone))row.text.dataset.shoreLog='1';else if(message.role==='assistant'&&message.status!=='streaming'&&window.TalbyShoreLog?.isRules(message.text)&&window.TalbyShoreLog.renderRules(row.text,message.text,state?.tolby?.tone,send))row.text.dataset.shoreLog='1';else if(window.TalbyRich&&message.role==='assistant'){
      // Reuse the text node for append-only speech and chat deltas. Corrections,
      // formatting and completed answers still go through the full renderer.
      const node=row.text.firstChild;
      if(message.status==='streaming'&&previous&&shown.startsWith(previous)&&
        node?.nodeType===Node.TEXT_NODE&&!node.nextSibling&&node.data===previous&&window.TalbyRich.isPlain(shown)){
        node.appendData(shown.slice(previous.length));
      }else window.TalbyRich.render(row.text,shown);
    }else setText(row.text,shown);
    const generating=message.role==='assistant'&&message.status==='streaming';
    row.text.toggleAttribute('data-generating',generating);
    row.text.setAttribute('aria-busy',String(generating));
    row.text.setAttribute('aria-live',generating?'off':'polite');
    changed=true;
  }
  // Tolby brief: Pip and one-tap chips below the words (they only send what you could have said).
  if(message.role==='assistant'&&message.status!=='streaming'&&window.TalbyBriefCard?.isBrief(message.text)&&!row.briefCard){
    const card=document.createElement('div');card.className='brief-card';card.dataset.tone=state?.tolby?.tone||'sand';card.setAttribute('role','group');card.setAttribute('aria-label',window.TalbyBriefCard.cardLabel?window.TalbyBriefCard.cardLabel(message.text):'Quick replies');
    if(window.TalbyPip){const span=document.createElement('span');span.setAttribute('aria-hidden','true');span.innerHTML=window.TalbyPip.svg(window.TalbyBriefCard.isDone(message.text)?'done':window.TalbyBriefCard.isQuietOffer(message.text)?'sleep':window.TalbyBriefCard.isHeld(message.text)?'sleep':window.TalbyBriefCard.isList(message.text)||window.TalbyBriefCard.isTopicStart(message.text)?'scan':window.TalbyBriefCard.isRecap(message.text)?'found':window.TalbyBriefCard.isEvening(message.text)?'sleep':'found',state?.tolby?.tone||'sand');card.append(span);}
    for(const chip of window.TalbyBriefCard.chipsFor(message.text)){const b=document.createElement('button');b.type='button';b.className='brief-chip';b.dataset.say=chip.say;b.textContent=chip.label;if(chip.icon)b.dataset.icon=chip.icon;if(chip.quiet)b.dataset.quiet='1';b.onclick=()=>{
        if(state.messages.at(-1)?.id!==message.id||card.dataset.sent)return;
        if(commandInput.value.trim()){commandInput.focus();toast('Send or clear your draft first.');return;}
        if(/^(forget|undo|stop|remove|do them|delete)\b/i.test(chip.label)){
          commandInput.value=chip.say;commandInput.dispatchEvent(new Event('input',{bubbles:true}));
          commandInput.focus();toast('Review the request before sending.');return;
        }
        card.dataset.sent='true';card.classList.remove('pip-hop');void card.offsetWidth;card.classList.add('pip-hop');
        Promise.resolve(send(chip.say)).finally(()=>{delete card.dataset.sent;});
      };card.append(b);}
    row.text.after(card);row.briefCard=card;changed=true;
  }
  // No AI yet: the way to fix it sits on the message itself.
  if(message.role==='assistant'&&message.fix==='setup-ai'&&!row.fixButton){
    const b=document.createElement('button');b.type='button';b.className='brief-chip message-fix';b.textContent='Set up AI';b.onclick=openIntelligence;
    row.text.after(b);row.fixButton=b;changed=true;
  }
  // Receipts: the same words, shown as a timeline with a proof chip per action.
  if(message.role==='assistant'&&message.status!=='streaming'&&!row.receiptsCard&&window.TalbyReceipts?.isReceipts(message.text)){
    const list=window.TalbyReceipts.rows(message.text);
    if(list.length){
      const card=document.createElement('div');card.className='outcome-card receipts-card lg-glass lg-frosted';card.dataset.proof=list.every(r=>r.good)?'all':'some';card.setAttribute('aria-hidden','true');const body=document.createElement('div');body.className='oc-body';card.append(body);
      list.forEach((r,i)=>{const line=document.createElement('div');line.className='rc-row';line.style.setProperty('--i',i);
        const t=document.createElement('span');t.className='rc-time';t.textContent=r.time;
        const n=document.createElement('span');n.className='rc-name';n.textContent=r.name;if(r.took){const s=document.createElement('small');s.textContent='took '+r.took;n.append(s);}
        const c=document.createElement('span');c.className='rc-chip';c.dataset.ok=r.good?'1':'0';c.textContent=r.proof?r.outcome+' · '+r.proof:r.outcome;
        line.append(t,n,c);body.append(line);});
      const foot=document.createElement('div');foot.className='oc-foot';foot.textContent='Kept on this PC, without names or paths. Say “Undo that” to reverse.';card.append(foot);
      row.text.after(card);row.text.classList.add('sr-only');row.receiptsCard=card;changed=true;
    }
  }
  // Screen X-ray: everything useful on the window as tap-to-copy chips.
  if(message.role==='assistant'&&message.status!=='streaming'&&!row.xrayCard&&window.TalbyReceipts?.isXray(message.text)){
    const x=window.TalbyReceipts.xray(message.text);
    if(x.groups.length||x.empty){
      const card=document.createElement('div');card.className='outcome-card xray-card lg-glass lg-frosted';card.setAttribute('role','group');card.setAttribute('aria-label','Copy from your screen');const body=document.createElement('div');body.className='oc-body';
      const tag=document.createElement('div');tag.className='oc-tag';tag.textContent=(x.app?'From your '+x.app+' window':'Screen X-ray')+'. Read on this PC, no AI, picture deleted.';card.append(tag,body);
      if(x.empty){const e=document.createElement('div');e.className='xr-empty';e.textContent='Nothing to pull out of this window.';body.append(e);}
      x.groups.forEach((g,gi)=>{const sec=document.createElement('div');sec.className='xr-group';sec.style.setProperty('--i',gi);
        const h=document.createElement('span');h.className='xr-label';h.textContent=g.label+' · '+g.count;sec.append(h);
        if(g.total!==undefined){const t=document.createElement('button');t.type='button';t.className='xr-chip xr-total';t.textContent='Total '+g.total;t.title='Copy the total';t.onclick=()=>xrayCopy(t,g.total);sec.append(t);}
        g.items.forEach(item=>{const b=document.createElement('button');b.type='button';b.className='xr-chip';b.textContent=item;b.title='Copy';b.onclick=()=>xrayCopy(b,item);sec.append(b);});
        if(g.items.length>1){const all=document.createElement('button');all.type='button';all.className='xr-chip xr-all';all.textContent='Copy all';all.onclick=()=>xrayCopy(all,g.items.join('\n'));sec.append(all);}
        body.append(sec);});
      row.text.after(card);if(x.complete)row.text.classList.add('sr-only');row.xrayCard=card;changed=true;
    }
  }
  // Rehearse: the plan as numbered steps with a Go ahead button; nothing has run.
  if(message.role==='assistant'&&message.status!=='streaming'&&!row.rehearseCard&&window.TalbyReceipts?.isRehearsal(message.text)){
    const steps=window.TalbyReceipts.rehearsalSteps(message.text);
    if(steps.length){
      const card=document.createElement('div');card.className='outcome-card rehearse-card lg-glass lg-frosted';card.dataset.proof='none';card.setAttribute('role','group');card.setAttribute('aria-label','Rehearsal');const body=document.createElement('div');body.className='oc-body';
      const tag=document.createElement('div');tag.className='oc-tag';tag.textContent='Rehearsal. Nothing has run yet.';card.append(tag,body);
      steps.forEach((st,i)=>{const line=document.createElement('div');line.className='rh-step';line.style.setProperty('--i',i);
        const n=document.createElement('span');n.className='rh-n';n.textContent=st.n;n.setAttribute('aria-hidden','true');
        const w=document.createElement('span');w.className='rh-what';w.textContent=st.op+': '+st.what;const sm=document.createElement('small');sm.textContent='Touches '+st.touches+' · '+st.undo;w.append(sm);
        line.append(n,w);body.append(line);});
      const go=document.createElement('div');go.className='rh-go';const how=document.createElement('span');how.textContent='Say “Go ahead” or press it.';go.append(how);const b=document.createElement('button');b.type='button';b.textContent='Go ahead';b.onclick=()=>{b.disabled=true;setTimeout(()=>{b.disabled=false;},1500);send('Go ahead');};go.append(b);card.append(go);
      row.text.after(card);if(window.TalbyReceipts.rehearsalComplete(message.text))row.text.classList.add('sr-only');row.rehearseCard=card;changed=true;
    }
  }
  // Ask the screen: say plainly what was read and that the picture is gone.
  if(message.role==='assistant'&&message.status!=='streaming'&&!row.readChip&&window.TalbyReceipts?.readChip(message.text)){
    const info=window.TalbyReceipts.readChip(message.text),chip=document.createElement('div');chip.className='read-chip';
    chip.innerHTML='<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 2.5 16 5v4.5c0 3.7-2.4 6.3-6 8-3.6-1.7-6-4.3-6-8V5z"/><path d="m7.2 10 2 2 3.6-4"/></svg>';
    chip.append(document.createTextNode('Read '+info.words+' words from '+info.app+' on this PC · picture deleted'));
    row.text.after(chip);row.readChip=chip;changed=true;
  }
  // A refusal that names the closest working commands gets them as one-tap chips.
  if(message.role==='assistant'&&message.status!=='streaming'&&!row.tryCard&&window.TalbyBriefCard?.tryChips(message.text).length){
    const card=document.createElement('div');card.className='brief-card try-card';card.setAttribute('role','group');card.setAttribute('aria-label','Try instead');
    const lead=document.createElement('span');lead.className='try-lead';lead.textContent='Try instead';card.append(lead);
    for(const chip of window.TalbyBriefCard.tryChips(message.text)){const b=document.createElement('button');b.type='button';b.className='brief-chip';b.dataset.say=chip.say;b.textContent=chip.label;b.onclick=()=>{send(chip.say);};card.append(b);}
    row.text.after(card);row.tryCard=card;changed=true;
  }
  // Unread-email answer: one-tap “Reply to X later” reminders.
  if(message.role==='assistant'&&message.status!=='streaming'&&!row.mailCard&&window.TalbyBriefCard?.mailChips(message.text).length){
    const card=document.createElement('div');card.className='brief-card try-card';card.dataset.tone=state?.tolby?.tone||'sand';card.setAttribute('role','group');card.setAttribute('aria-label','Reply later');
    const lead=document.createElement('span');lead.className='try-lead';lead.textContent='Reply later';card.append(lead);
    for(const chip of window.TalbyBriefCard.mailChips(message.text)){const b=document.createElement('button');b.type='button';b.className='brief-chip';b.dataset.say=chip.say;b.dataset.icon='mail';b.textContent=chip.label;b.onclick=()=>send(chip.say);card.append(b);}
    row.text.after(card);row.mailCard=card;changed=true;
  }
  // A saved workspace shows its apps as small tags and starts with one tap.
  if(message.role==='assistant'&&message.status!=='streaming'&&!row.wsCard&&window.TalbyBriefCard?.workspace?.(message.text)){
    const ws=window.TalbyBriefCard.workspace(message.text);
    const card=document.createElement('div');card.className='brief-card workspace-card';card.setAttribute('role','group');card.setAttribute('aria-label','Workspace '+ws.name);
    const tags=document.createElement('span');tags.className='ws-apps';for(const name of ws.apps){const t=document.createElement('span');t.className='ws-app';t.textContent=name;tags.append(t);}
    const go=document.createElement('button');go.type='button';go.className='brief-chip';go.textContent='Start '+ws.name;go.onclick=()=>{send('Start '+ws.name);};
    card.append(tags,go);row.text.after(card);row.wsCard=card;changed=true;
  }
  if(row.kind!==message.kind){row.kind=message.kind;row.article.classList.toggle('error',message.kind==='error');}
  // Answer-first: a quick answer's figure, large, above its sentence (decorative; the sentence is read out).
  const hero=message.role==='assistant'&&message.kind==='calculation'&&message.status!=='streaming'?(window.TalbyHero?.heroOf(message.text)||''):'';
  if(row.hero!==hero){
    row.hero=hero;let node=row.article.querySelector('.answer-hero');
    if(hero){if(!node){node=document.createElement('p');node.className='answer-hero';node.setAttribute('aria-hidden','true');node.dir='auto';row.text.before(node);}setText(node,hero);}
    else node?.remove();
    row.article.classList.toggle('has-hero',Boolean(hero));changed=true;
  }
  const provenance=row.route?speedLabel(message,answerProvenance(message)):'';
  if(row.route&&row.provenance!==provenance){
    row.provenance=provenance;setText(row.route,provenance);row.route.hidden=!provenance;
    row.route.toggleAttribute('data-low-accuracy',message.lowAccuracy===true&&message.route==='local');
    // The Talby mark (CAT-A463): solid stayed on this PC, ring went online.
    if(message.route==='pc'||message.route==='local')row.route.dataset.place='local';else if(message.route==='cloud'||message.route==='web')row.route.dataset.place='cloud';else delete row.route.dataset.place;
    row.route.toggleAttribute('data-instant',Number.isFinite(message.doneMs)&&message.doneMs<=500);row.route.title=message.doneMs?'Measured on this PC, from your request reaching Talby to the checked result.':'';
    changed=true;
  }
  if(row.timestamp!==message.time){
    row.timestamp=message.time;
    const date=new Date(message.time);
    if(Number.isFinite(date.getTime())){
      row.time.dateTime=date.toISOString();row.time.textContent=TalbyClock.text(date);
    }else{row.time.removeAttribute('datetime');row.time.textContent='';}
  }
  return changed;
}
function renderConversation(chatId,messages){
  const switched=renderedChat!==chatId;
  const follow=switched||messageRows.size===0||followsConversation();
  if(switched){renderedChat=chatId;messageRows.clear();messageList.replaceChildren();}
  const ids=new Set();
  const keys=messages.map((message,index)=>{
    const key=typeof message.id==='string'&&message.id&&!ids.has(message.id)?message.id:index;
    ids.add(key);
    return key;
  });
  let changed=switched;
  for(const [id,row] of messageRows){
    if(!ids.has(id)){row.article.remove();messageRows.delete(id);changed=true;}
  }
  let cursor=messageList.firstElementChild;
  for(let index=0;index<messages.length;index++){
    const message=messages[index],key=keys[index];
    let row=messageRows.get(key);
    if(!row){
      row=createMessageRow(message);
      if(!switched&&index===messages.length-1)row.article.classList.add('message-arrived');
      messageRows.set(key,row);
    }
    if(updateMessageRow(row,message))changed=true;
    if(row.briefCard){
      const stale=message.id!==messages.at(-1)?.id;
      if(stale&&row.briefCard.contains(document.activeElement))commandInput.focus({preventScroll:true});
      row.briefCard.hidden=stale;
    }
    if(row.article===cursor)cursor=cursor.nextElementSibling;
    else{messageList.insertBefore(row.article,cursor);changed=true;}
  }
  if(changed&&follow)thread.scrollTop=messages.length?thread.scrollHeight:0;
  updateLatest();
}
function taskBusy(){return Boolean(sending||state?.requestPending||['thinking','executing'].includes(state?.state));}
function updateComposer(){
  const busy=taskBusy();
  submitCommand.disabled=busy||!state||!commandInput.value.trim();
  $('cancel-task').hidden=!busy;
  $('retry').hidden=busy||state?.state!=='error'||!lastCommand;
}
// A long wait explains itself (patience.js): what Talby is waiting for, never a spinner with no reason.
let waitReason=null;
const patience=window.TalbyPatience.create({
  latency:()=>window.talby.latency(),
  show:value=>{waitReason=value;if(state)renderStatus(state);},
  read:()=>{
    if(!state)return null;
    const answer=state.messages?.at(-1),transcribing=state.voice?.phase==='transcribing';
    if(answer?.status==='streaming')return null; // words are arriving: nothing to explain
    return {state:transcribing?'thinking':state.state,message:transcribing?'Turning your voice into words…':state.message||'',online:navigator.onLine!==false,
      target:state.interaction?.task?.actions?.find(action=>action.execution==='running')?.target||'',progress:state.interaction?.task?.sequence,
      localReady:Boolean(state.onDevice?.installed),freeConnected:state.freeCloud?.connected===true};
  }
});
function renderStatus(next){
  patience.update();
  const capture={capturing:'Listening…',transcribing:'Turning your voice into words…'};
  let status=waitReason?.text||next.voice?.notice||capture[next.voice?.phase]||next.message||'Ready when you are';
  if(status.length>140)status=next.state==='success'?'Done. See the conversation for the result.':status.slice(0,139).trimEnd()+'…';
  setText($('status-text'),status);
  const host=$('status-line');
  // The answer is already in the conversation: say it once on screen, and keep it for screen readers.
  const said=[...(next.messages||[])].reverse().find(m=>m.role==='assistant');
  host.toggleAttribute('data-repeat',!waitReason&&!next.voice?.notice&&!capture[next.voice?.phase]&&Boolean(next.message)&&(said?.content??said?.text)===next.message);
  const focus=next.desktop?.focusRequest,queued=next.voice?.queue?.length||0;
  const actions=[
    ['desktop-focus-request','Bring window forward',focus,()=>act(()=>window.talby.desktop({action:'focus-request',id:state.desktop.focusRequest.id}))],
    ['extension-review-action',next.interaction?.task?.actions?.length?'More approval options':'Review action',next.extensionPolicy?.pending,()=>window.TalbyExtensions.review()],
    ['browser-review-action','Review browser action',next.browser?.approval,()=>window.TalbyBrowser.review()],
    ['faster-answers','Make answers faster',waitReason?.action==='faster',openIntelligence],
    ['voice-queue-action',queued+' waiting',queued,showVoiceQueue],
    ['workflow-pause-action',next.workflow?.pausing?'Pausing after this step…':'Pause after this step',next.workflow?.canPause,()=>act(()=>window.talby.workflows('pause'))],
    ['voice-review-action','Review captured words',next.voice?.preview,showVoiceReview]
  ];
  for(const [id,label,visible,onClick] of actions){
    let button=$(id);
    if(!visible){
      if(button===document.activeElement)commandInput.focus();
      button?.remove();
      continue;
    }
    if(!button){
      button=document.createElement('button');button.type='button';button.id=id;button.className='text-button';button.onclick=onClick;
      if(id==='voice-review-action')button.dataset.voiceReview='true';
      host.append(button);
    }
    setText(button,label);
    if(id==='desktop-focus-request')button.disabled=Boolean(next.requestPending||next.desktop.busy);
  }
  // Calm: the status line only shows when it says something new or offers an action.
  const meta=host.closest('.composer-meta');if(meta)meta.dataset.quiet=String((next.state==='idle'||!next.state)&&!next.voice?.notice&&!['capturing','transcribing','starting'].includes(next.voice?.phase)&&!host.querySelector('button')&&$('cancel-task').hidden&&$('retry').hidden);
}
function render(next){
  if(document.body.classList.contains('booting')||bootFailed){document.body.classList.remove('booting');bootFailed=false;queueMicrotask(renderNotice);}
  try{renderUpdates(next?.updates);}catch{}
  if(!pinAsked&&next?.install==='installed')offerPin(next);
  if(next?.profile?.offer&&!profileOffered&&!document.querySelector('dialog[open]')){profileOffered=true;setTimeout(()=>openProfile(true),0);}
  const followAction=renderedChat!==next.active||followsConversation();
  if(state&&state.active!==next.active){
    if(state.active&&commandInput.value)drafts.set(state.active,commandInput.value);
    else drafts.delete(state.active);
    commandInput.value=drafts.get(next.active)||'';
    const activeChats=new Set(next.chats.map(chat=>chat.id));
    for(const id of drafts.keys())if(!activeChats.has(id))drafts.delete(id);
    lastCommand='';
  }
  state=next;TalbyClock.follow(next.clock);renderNotice();
  window.TalbyPresentation.apply(next.settings);
  document.documentElement.dataset.motion=next.settings.reduceMotion?'reduce':'system';
  window.TalbyMotion?.setReduced(next.settings.reduceMotion===true||next.settings.mascot==='still');
  window.TalbyAccess?.update(next);window.TalbyOnboarding?.update(next);window.TalbySpeech?.update(next);window.TalbyExtensions?.update(next);window.TalbyBrowser?.update(next);window.TalbyDesktop?.update(next);window.TalbySetup?.update(next);renderAccountDownload(next);renderSettingsVoice(next);window.TalbyMoments?.update(next);window.TalbyGuide?.update(next);if(modal.open&&$('timer-list'))renderTimers();document.body.dataset.state=next.state;$('preview-badge').hidden=next.native;
  $('welcome').hidden=next.messages.length>0;fitWelcome();
  updateChatOpening(next);
  renderConversation(next.active,next.messages);
  window.TalbyActionPanel?.update(next,followAction);window.TalbyPlanReview?.update(next,followAction);
  updateLatest();
  renderStatus(next);
  if(ownsModal($('voice-queue-list')))renderVoiceQueue(next.voice?.queue||[]);
  const micLabel=next.voice?.phase==='capturing'?'Finish recording':next.voice?.phase==='transcribing'?'Transcribing voice':next.settings.voiceEnabled===false?'Set up voice':'Activate Talby';
  $('mic').setAttribute('aria-label',micLabel);$('mic').title=micLabel;
  const invitation=$('voice-invitation').lastChild;
  if(invitation?.nodeType===Node.TEXT_NODE)invitation.nodeValue=next.settings.voiceEnabled===false?' Set up voice':' Speak to Talby';
  $('mic').setAttribute('aria-pressed',String(next.voice?.phase==='capturing'));
  for(const id of ['mic','voice-invitation'])$(id).disabled=['starting','transcribing'].includes(next.voice?.phase);
  updateComposer();
  const visualState=next.voice?.phase==='capturing'&&next.mic.state==='ready'?'listening':next.voice?.phase==='transcribing'||next.voice?.phase==='starting'?'thinking':next.state==='listening'?'idle':next.state;
  document.body.dataset.assistantState=visualState;
  const mascot=$('hero-mascot'),activity=next.activity||'idle';
  if(mascot.dataset.state!==visualState)mascot.dataset.state=visualState;
  if(mascot.dataset.action!==activity)mascot.dataset.action=activity;
  for(const mini of document.querySelectorAll('.mic-turtle'))if(mini.dataset.state!==visualState)mini.dataset.state=visualState;
  $('mic').dataset.state=visualState;
  window.TalbyMotion?.input(next.mic.level);window.TalbyMotion?.observe?.(next,visualState);
  const mascotCopy={idle:'Ready when you are.',listening:'Listening…',waiting:'Waiting for your reply.',thinking:'Thinking…',executing:'Working on it…',success:'Done.',error:'Needs your attention.'};
  setText($('mascot-bubble'),mascotCopy[visualState]||mascotCopy.idle);
  mascot.setAttribute('aria-label','Talby turtle. '+(mascotCopy[visualState]||mascotCopy.idle));
  $('mic-status').dataset.active=next.mic.state==='ready';
  setText($('mic-status-text'),next.voice?.phase==='capturing'?'Recording on this device':next.mic.state==='ready'?(next.settings?.wakeWordEnabled===true?'Listening for “Hey Talby”':'Voice ready'):(next.mic.message||(next.mic.state==='off'?'Voice is off':'Voice settings')));
  setText($('file-count'),next.files.length||'');setText($('timer-count'),next.timers.length||'');
  $('export').disabled=exporting||next.messages.length===0;
  setText($('shortcut-label'),next.native?next.shortcut:'Desktop app');
  renderIntelligenceLine(next);
  setText($('provider-button').querySelector('span'),next.account?.usage?.name||(next.account?.configured?'Talby Free':'Talby Local'));
  renderHistory(next);
  updateCalendar();
}
function showVoiceQueue(){
  openModal('Voice queue',`<p class="dialog-copy">Recognized voice requests wait in order. You can remove one before it starts. The current task keeps running.</p><p class="sr-only" id="voice-queue-count" role="status"></p><ol class="dialog-list" id="voice-queue-list"></ol><div class="dialog-actions"><button type="button" class="secondary-button" id="voice-queue-clear">Clear waiting requests</button></div>`);
  renderVoiceQueue(state.voice?.queue||[]);
  $('voice-queue-clear').onclick=event=>mutateQueue(event.currentTarget,{action:'clear'});
}
async function mutateQueue(button,value){
  if(button.disabled)return;
  button.disabled=true;
  const list=$('voice-queue-list');
  try{
    const result=await window.talby.voiceQueue(value);
    if(!result.removed&&value.action==='remove')toast('That request has already started or was removed.');
    if(ownsModal(list))renderVoiceQueue(result.queue);
  }catch(error){toast(error.message);}
  finally{if(button.isConnected)button.disabled=value.action==='clear'&&!list.querySelector('[data-voice-remove]');}
}
function renderVoiceQueue(queue){
  const list=$('voice-queue-list'),clear=$('voice-queue-clear'),key=JSON.stringify(queue.map(({id,text})=>[id,text]));
  if(!list||list.dataset.queue===key)return;
  const active=document.activeElement,buttons=[...list.querySelectorAll('button')],previousIndex=buttons.indexOf(active);
  list.dataset.queue=key;list.replaceChildren();
  setText($('voice-queue-count'),queue.length===1?'One waiting request':queue.length+' waiting requests');
  clear.disabled=queue.length===0;
  if(!queue.length){const row=document.createElement('li');row.textContent='No voice requests are waiting.';list.append(row);}
  for(const request of queue){
    const row=document.createElement('li'),text=document.createElement('p'),button=document.createElement('button');
    text.className='dialog-copy';text.dir='auto';text.textContent=request.text;
    button.type='button';button.className='text-button';button.textContent='Remove';button.dataset.voiceRemove=request.id;
    button.setAttribute('aria-label','Remove request: '+request.text.slice(0,120));
    button.onclick=()=>mutateQueue(button,{action:'remove',id:request.id});
    row.append(text,button);list.append(row);
  }
  if(previousIndex>=0||active===clear&&clear.disabled){
    const remaining=[...list.querySelectorAll('button')];
    (remaining.find(button=>button.dataset.voiceRemove===active.dataset.voiceRemove)||remaining[Math.min(previousIndex,remaining.length-1)]||$('modal-title')).focus({preventScroll:true});
  }
}
function showVoiceReview(){
  const captured=state.voice?.preview;
  if(!captured)return;
  openModal('Check what Talby heard',`<p class="dialog-copy" id="voice-review-help">Correct the captured words before sending. Your recording has not been submitted.</p><form id="voice-review-form"><label class="field">Captured words<textarea id="voice-review-text" dir="auto" rows="5" maxlength="8000" required autofocus aria-describedby="voice-review-help"></textarea></label><p id="voice-review-error" class="inline-error" role="alert"></p><div class="dialog-actions"><button type="button" class="text-button" id="voice-review-discard">Discard recording</button><button type="button" class="secondary-button" id="voice-review-copy">Use in composer</button><button type="submit" class="primary-button" id="voice-review-send">Send corrected text</button></div></form>`);
  const input=$('voice-review-text'),form=$('voice-review-form'),error=$('voice-review-error'),controls=[...form.querySelectorAll('button')];
  input.value=captured.text;
  async function commit(action){
    if(form.dataset.pending)return;
    setText(error,'');
    const text=input.value;
    if(action==='copy'&&commandInput.value.trim()&&commandInput.value!==text){
      setText(error,'The composer already has a draft. Close this review to finish that draft first.');return;
    }
    if(action!=='discard'&&!text.trim()){setText(error,'Enter the words you want to use.');input.focus();return;}
    form.dataset.pending='true';form.setAttribute('aria-busy','true');input.readOnly=true;
    for(const button of controls)button.disabled=true;
    try{
      if(action==='send')await send(text,false,captured.id);
      else await window.talby.voiceReview({action:'discard',id:captured.id});
      if(!ownsModal(form))return;
      closeModal();
      if(action==='copy')stageCommand(text);
    }catch(failure){if(ownsModal(form))setText(error,failure.message);}
    finally{
      delete form.dataset.pending;form.removeAttribute('aria-busy');input.readOnly=false;
      for(const button of controls)button.disabled=false;
    }
  }
  form.onsubmit=event=>{event.preventDefault();commit('send');};
  $('voice-review-copy').onclick=()=>commit('copy');
  $('voice-review-discard').onclick=()=>commit('discard');
}
async function send(text,fromComposer=false,reviewId=null){
  if(!text.trim())return false;
  if(taskBusy()){
    const error=new Error('A task is running. Wait for it to finish or cancel it first.');
    if(reviewId)throw error;
    if(!fromComposer)toast(error.message);
    return false;
  }
  const chatId=state?.active;
  sending=true;
  let admitted=false;
  lastCommand='';
  if(fromComposer)commandInput.value='';
  if(!reviewId)closeModalIfOpen();
  updateComposer();
  try{
    if(window.talby.submitCommand){
      const result=await window.talby.submitCommand(reviewId?{text,reviewId}:text);
      if(!result.ok){admitted=result.commandAdmitted===true;throw new Error(result.error);}
    }else await window.talby.command(text);
    admitted=true;
  }
  catch(error){
    if(admitted&&state?.active===chatId)lastCommand=text;
    if(!admitted&&reviewId)throw error;
    if(!admitted&&fromComposer){
      if(state?.active===chatId&&!commandInput.value)commandInput.value=text;
      else if(state?.active!==chatId&&chatId&&!drafts.has(chatId))drafts.set(chatId,text);
    }
    toast(error.message);
  }finally{sending=false;updateComposer();}
  return admitted;
}
function stageCommand(text){
  if(!commandInput.value.trim()||commandInput.value===text)commandInput.value=text;
  else toast('Your existing draft is still in the composer.');
  updateComposer();commandInput.focus();getReady(commandInput.value);
}
function closeModalIfOpen(){if(modal.open)closeModal();}
function renderSettingsVoice(next){
  const button=$('voice-toggle');
  if(!ownsModal(button))return;
  const enabled=next.settings?.voiceEnabled??!['off','error'].includes(next.mic.state);
  const retry=enabled&&next.mic.state==='error';
  setText($('settings-mic-status'),microphoneTestForm?'Voice is paused for the microphone test.':next.mic.message);
  setText(button,button.dataset.pending?'Updating…':retry?'Retry voice':enabled?'Pause voice':'Enable voice');
  button.disabled=!next.native||!!button.dataset.pending||!!microphoneTestForm;
}
function cancelMicrophoneTest(){
  if(!microphoneTestForm)return;
  microphoneTestForm=null;
  window.talby.voiceInputTest({action:'cancel'}).catch(()=>{});
}
function mountMicrophoneTest(select,form){
  if(!state.native||!window.talby.voiceInputTest)return;
  const section=document.createElement('div');
  section.className='microphone-test';
  section.innerHTML='<button type="button" class="secondary-button" id="microphone-test-button" aria-describedby="microphone-test-result">Test microphone</button><p id="microphone-test-result" class="dialog-copy" role="status">Check whether Talby can hear your selected input. The test stays on this device.</p>';
  select.closest('.field').after(section);
  const button=$('microphone-test-button'),result=$('microphone-test-result');
  button.onclick=async()=>{
    if(microphoneTestForm||form.dataset.saving)return;
    const submit=$('settings-save');
    microphoneTestForm=form;
    select.disabled=submit.disabled=true;
    button.setAttribute('aria-disabled','true');
    setText(button,'Testing…');setText(result,'Speak normally for three seconds.');
    renderSettingsVoice(state);
    try{
      const {quality}=await window.talby.voiceInputTest({action:'start',device:select.value});
      if(!ownsModal(form))return;
      setText(result,({
        signal:'Input detected. Try “Hey Talby, set a timer for five minutes.”',
        quiet:'Very little sound. Move closer, check mute or change microphone.',
        clipping:'The input is too loud. Lower the microphone level or move back, then try again.',
        interrupted:'The input was interrupted. Reconnect the microphone or choose another input.'
      })[quality]||'The microphone test could not finish. Try again.');
    }catch(error){if(ownsModal(form))setText(result,error.message);}
    finally{
      if(microphoneTestForm===form)microphoneTestForm=null;
      if(ownsModal(form)){
        select.disabled=select.dataset.ready!=='true';submit.disabled=false;
        button.removeAttribute('aria-disabled');
        setText(button,'Test microphone');renderSettingsVoice(state);
      }
    }
  };
}
function dictionaryText(entries){return (entries||[]).map(entry=>entry.heard?.length?`${entry.write} = ${entry.heard.join(', ')}`:entry.write).join('\n');}
function parseDictionary(text){
  return text.split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map(line=>{
    const at=line.indexOf('=');if(at<0)return line;
    return {write:line.slice(0,at).trim(),heard:line.slice(at+1).split(',').map(word=>word.trim()).filter(Boolean)};
  });
}
function dictationSection(){
  const d=state.dictation;
  return `<section class="dictation-settings" aria-labelledby="dictation-title">
    <div class="dictation-head"><h3 id="dictation-title">Dictation</h3><label class="dictation-switch"><input type="checkbox" id="dictation-enabled"${d.enabled?' checked':''}${d.available?'':' disabled'}> <span>On</span></label></div>
    <p class="dialog-copy" id="dictation-help">${d.shortcut?`Press <kbd>${escapeHTML(d.shortcut)}</kbd> in any app and speak. Talby types clean text where your cursor is. Press it again to stop, or hold it while you talk and let go to finish. To fix what Talby just typed, press it again and say “scratch that”, “delete the last sentence” or “replace the last word with …”.`:'Another app is using the dictation shortcut.'}${d.writeShortcut?` To have Talby write for you, press <kbd>${escapeHTML(d.writeShortcut)}</kbd> and say what you want, for example “a short reply saying I’ll be late”. Talby writes it with AI and types it in. Add “let me review it first” and Talby shows the draft and waits until you choose Type it in. To change text you wrote, select it first and say how, for example “make this more polite” or “fix the typos”: Talby rewrites it in place, and Ctrl+Z in that app undoes it.`:''}${d.available?'':' Dictation needs the Talby Windows helper, which isn’t running.'}</p>
    <label class="field">Your words<textarea id="dictation-words" rows="4" spellcheck="false" aria-describedby="dictation-words-help">${escapeHTML(dictionaryText(d.dictionary))}</textarea><small id="dictation-words-help">One per line. Talby listens for these names and terms and types them exactly as written. To fix something Talby mishears, add what it hears after an equals sign, for example: Alevizos = alevisos, alevizo. Talby also learns a name when you correct it by voice (“replace alevisos with Alevizos”).</small></label>
    <label class="check-row"><input type="checkbox" id="dictation-context"${d.context!==false?' checked':''} aria-describedby="dictation-context-help"> <span>Spell names the way they appear on screen</span></label><p class="dialog-copy" id="dictation-context-help">While you dictate, Talby looks at the app you’re typing into (names in a To: line, a chat, a document) so it spells them right, and learns a name you fixed by hand in what Talby typed. It all stays on this PC and is forgotten when you finish.</p>
    <div class="dictation-actions"><button type="button" class="secondary-button" id="dictation-save-words">Save words</button>${d.last?`<button type="button" class="text-button" id="dictation-copy-last">Copy last dictation (${d.last.words} ${d.last.words===1?'word':'words'})</button>`:''}</div>
    ${d.writeShortcut?(d.style?`<figure class="writing-style" aria-labelledby="writing-style-title"><figcaption id="writing-style-title">Your writing style <span>learned from ${d.style.words} words</span></figcaption><blockquote>${escapeHTML(d.style.text)}</blockquote><button type="button" class="text-button" id="dictation-forget-style">Forget my style</button></figure>`:`<p class="dialog-copy writing-style-hint">Teach Talby how you write: select an email or paragraph you wrote, press <kbd>${escapeHTML(d.writeShortcut)}</kbd> and say “save this as my writing style”. Only a short description is kept, never your text.</p>`):''}
    <p id="dictation-status" class="dialog-copy" role="status"></p><p id="dictation-error" class="inline-error" role="alert"></p>
  </section>`;
}
function bindDictationSettings(){
  const toggle=$('dictation-enabled');if(!toggle)return;
  const status=$('dictation-status'),error=$('dictation-error'),save=$('dictation-save-words'),copyLast=$('dictation-copy-last');
  const call=async(button,value,done)=>{
    if(button.disabled)return;button.disabled=true;setText(error,'');setText(status,'');
    try{await window.talby.dictation(value);if(ownsModal(button))setText(status,done);}
    catch(failure){if(ownsModal(button))setText(error,failure.message);return false;}
    finally{if(ownsModal(button))button.disabled=button===toggle&&!state.dictation?.available;}
    return true;
  };
  toggle.onchange=async()=>{const enabled=toggle.checked;if(await call(toggle,{action:'enabled',enabled},enabled?'Dictation is on.':'Dictation is off.')===false&&ownsModal(toggle))toggle.checked=!enabled;};
  const context=$('dictation-context');if(context)context.onchange=async()=>{const enabled=context.checked;if(await call(context,{action:'context',enabled},enabled?'Talby will spell names from your screen.':'Talby won’t look at your screen while you dictate.')===false&&ownsModal(context))context.checked=!enabled;};
  save.onclick=()=>call(save,{action:'dictionary',words:parseDictionary($('dictation-words').value)},'Words saved.');
  if(copyLast)copyLast.onclick=()=>call(copyLast,{action:'copy-last'},'Copied to the clipboard.');
  const forget=$('dictation-forget-style');if(forget)forget.onclick=()=>call(forget,{action:'forget-style'},'Your writing style is forgotten.');
}
// Settings reads as a few named sections with a sticky index, instead of one long form.
function organizeSettings(){
  const form=$('settings-form');if(!form||form.dataset.organized)return;form.dataset.organized='true';
  const field=id=>$(id)?.closest('.field');
  const sections=[
    ['Voice',$('voice-toggle')?.closest('.voice-control'),true],
    ['Dictation',form.parentElement.querySelector('.dictation-settings'),false],
    ['Microphone and language',field('microphone'),true],
    ['Motion',field('motion-mode'),true],
    ['Spoken answers',$('speech-settings'),true],
    ['More settings',form.querySelector('.dialog-actions'),true]
  ].filter(([,node])=>node);
  const chips=new Map();let held=null;
  const nav=document.createElement('nav');nav.className='settings-map';nav.setAttribute('aria-label','Settings sections');
  sections.forEach(([title,node,needsHeading],index)=>{
    let heading=node.querySelector?.('h3');
    if(needsHeading||!heading){heading=document.createElement('h3');heading.className='settings-section-title';heading.textContent=title;node.before(heading);}
    else heading.classList.add('settings-section-title');
    heading.id=heading.id||'settings-section-'+index;heading.tabIndex=-1;
    const link=document.createElement('button');link.type='button';link.textContent=({'Microphone and language':'Input','Spoken answers':'Playback','More settings':'More'})[title]||title;link.title=title;
    link.onclick=()=>{held=link;for(const other of nav.children)other.removeAttribute('aria-current');link.setAttribute('aria-current','true');heading.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.dataset.motion==='reduce'?'auto':'smooth'});heading.focus({preventScroll:true});};
    nav.append(link);chips.set(heading,link);
  });
  nav.firstElementChild?.setAttribute('aria-current','true');
  // Scroll-spy: the chip for the section you are reading lights up on its own.
  const scroller=form.closest('dialog,#modal')||form.parentElement,headings=[...chips.keys()];let frame=0;
  const follow=()=>{
    frame=0;if(!nav.isConnected||held)return;
    // The section being read is the last one whose heading has passed under the index; at the very end, the last one.
    const line=nav.getBoundingClientRect().bottom+48,end=scroller.scrollTop+scroller.clientHeight>=scroller.scrollHeight-2&&scroller.scrollTop>0;
    const heading=end?headings.at(-1):headings.filter(item=>item.getBoundingClientRect().top<=line).at(-1)||headings[0],chip=chips.get(heading);
    if(chip.getAttribute('aria-current')==='true')return;
    for(const other of nav.children)other.removeAttribute('aria-current');
    chip.setAttribute('aria-current','true');nav.scrollTo?.({left:chip.offsetLeft-nav.clientWidth/2+chip.offsetWidth/2});
  };
  const onScroll=()=>{frame||=requestAnimationFrame(follow);};
  // A chosen section stays lit until the person scrolls on their own, even when it can’t reach the top.
  const release=event=>{if(!event.target.closest?.('.settings-map'))held=null;};
  scroller.addEventListener('scroll',onScroll,{passive:true});
  for(const kind of ['wheel','touchmove','keydown','pointerdown'])scroller.addEventListener(kind,release,{passive:true});
  // The tabs sit at the top, above the first section they name.
  [...chips.keys()][0]?.before(nav);
  const cleanup=window.mountSectionLens?.(nav,scroller);
  const watch=new MutationObserver(()=>{
    if(nav.isConnected&&scroller.open)return;
    scroller.removeEventListener('scroll',onScroll);for(const kind of ['wheel','touchmove','keydown','pointerdown'])scroller.removeEventListener(kind,release);cancelAnimationFrame(frame);cleanup?.();watch.disconnect();
  });
  watch.observe(scroller,{attributes:true,attributeFilter:['open'],childList:true,subtree:true});
}
// Steps the welcome down until it fits the conversation area, measured, not guessed:
// Windows frames, the taskbar, the AI offer and text size all change the space.
function fitWelcome(){
  const thread=$('thread'),welcome=$('welcome');if(!thread||!welcome)return;
  if(welcome.hidden){delete thread.dataset.fit;return;}
  delete thread.dataset.fit;
  for(let level=1;level<=7&&thread.scrollHeight>thread.clientHeight+1;level++)thread.dataset.fit=String(level);
}
if(typeof ResizeObserver==='function'){let fitFrame=0;new ResizeObserver(()=>{cancelAnimationFrame(fitFrame);fitFrame=requestAnimationFrame(fitWelcome);}).observe(document.getElementById('thread'));}
// A timer or action card slides in under the conversation and shrinks it: if you were reading the latest message, keep it in view.
if(typeof ResizeObserver==='function'){let lastHeight=0;new ResizeObserver(()=>{const el=document.getElementById('thread');if(!el)return;const height=el.clientHeight,shrank=lastHeight-height;lastHeight=height;
  if(shrank>0&&el.scrollHeight-el.scrollTop-height-shrank<=80)el.scrollTop=el.scrollHeight;}).observe(document.getElementById('thread'));}
if(typeof ResizeObserver==='function'&&document.getElementById('welcome')){let fitFrame=0;new ResizeObserver(()=>{cancelAnimationFrame(fitFrame);fitFrame=requestAnimationFrame(fitWelcome);}).observe(document.getElementById('welcome'));}
function shortcutKeys(){return state.native&&/^Ctrl \+ /.test(state.shortcut||'')?state.shortcut:'';}
function settingsModal(){
  const s=state.settings;openModal('Settings',`<div class="voice-control"><div><p><span id="settings-mic-status" role="status">${escapeHTML(state.mic.message)}</span>${state.mic.message?'<br>':''}${shortcutKeys()?`Press ${escapeHTML(shortcutKeys())} to talk anytime.`:state.native?'Use the microphone button to talk.':'In the desktop app, check your voice shortcut here.'} The “Hey Talby” wake word${typeof s.wakeWordEnabled==='boolean'?' below':''} is in beta and works best in a quiet room.</p></div><button type="button" class="secondary-button" id="voice-toggle">Enable voice</button></div>${state.dictation?dictationSection():''}<form class="settings-form" id="settings-form"><label class="field">Microphone<select id="microphone" disabled aria-describedby="microphone-detail"><option value="">System default</option></select><small id="microphone-detail">Checking connected inputs…</small></label><label class="field">Speech language<select id="language"><option value="auto"${s.language==='auto'?' selected':''}>Detect automatically</option><option value="el"${s.language==='el'?' selected':''}>Greek</option><option value="en"${s.language==='en'?' selected':''}>English</option></select></label><fieldset class="field speech-languages" id="speech-languages"><legend>Languages you speak</legend><div class="language-chips">${[['en','English'],['el','Greek'],['de','German'],['fr','French'],['es','Spanish'],['it','Italian'],['pt','Portuguese'],['ar','Arabic']].map(([code,title])=>`<label><input type="checkbox" value="${code}"${(s.speechLanguages||['en']).includes(code)?' checked':''}><span>${title}</span></label>`).join('')}</div><small>If Talby hears another language, it asks you before acting on it.</small></fieldset><label class="field">Follow-up listening<select id="followup-listening"><option value="on"${s.followUpEnabled!==false?' selected':''}>On · after voice requests, up to 2 follow-ups</option><option value="off"${s.followUpEnabled===false?' selected':''}>Off · use Speak or Hey Talby</option></select><small>Talby keeps listening for about 3 seconds after it answers, longer when it asks you something. Typing never opens the microphone.</small></label>${typeof s.wakeWordEnabled==='boolean'?`<label class="field">“Hey Talby” wake word<select id="wake-word" aria-describedby="wake-word-help"><option value="off"${s.wakeWordEnabled!==true?' selected':''}>Off · press the shortcut or the microphone button to talk</option><option value="on"${s.wakeWordEnabled===true?' selected':''}>On (beta) · listen for “Hey Talby” while voice is on</option></select><small id="wake-word-help">Beta. It works best in a quiet room with the microphone close. Background noise can cause missed or accidental activations.</small></label>`:''}<label class="field">Wake sensitivity<select id="wake-sensitivity"><option value="low"${s.wakeSensitivity==='low'?' selected':''}>Low — fewer accidental activations</option><option value="balanced"${!s.wakeSensitivity||s.wakeSensitivity==='balanced'?' selected':''}>Balanced</option><option value="high"${s.wakeSensitivity==='high'?' selected':''}>High — quieter or distant speech</option></select><small>Raise it if Talby misses “Hey Talby”. Lower it if it wakes by itself.</small></label><label class="field">Motion<select id="motion-mode" aria-describedby="motion-mode-help"><option value="system">Follow Windows</option><option value="reduce"${s.reduceMotion?' selected':''}>Reduce motion</option></select><small id="motion-mode-help">Fewer animations. If Windows already reduces motion, Talby follows.</small></label><label class="field">Talby island (new)<select id="island-mode" aria-describedby="island-help"><option value="off"${s.island!==true?' selected':''}>Off</option><option value="on"${s.island===true?' selected':''}>On · a small bar at the top of your screen</option></select><small id="island-help">Point at it for the time, your timers and quick actions. It shows what just happened, with Undo.</small></label><section id="speech-settings"></section><p id="settings-error" class="inline-error" role="alert"></p><p id="settings-saved" class="sr-only" role="status"></p><div class="dialog-actions access-settings-actions"><button class="secondary-button" type="button" id="settings-presentation">Display & accessibility</button><button class="secondary-button" type="button" id="settings-access">Access & extensions</button><button class="secondary-button" type="button" id="settings-intelligence">Intelligence</button><button class="secondary-button" type="button" id="settings-account">Account & plan</button><button class="primary-button" type="submit" id="settings-save">Done</button></div></form>${state.native?`<div class="access-row-actions access-settings-actions"><button type="button" class="secondary-button" id="settings-intro" ${state.personal?.ready?'':'disabled'}>Replay intro</button><button type="button" class="text-button" id="settings-quit">Quit Talby</button></div><p id="settings-local-error" class="inline-error" role="alert"></p>`:''}`);
  window.TalbySpeech?.mount($('speech-settings'));
  const microphoneSelect=$('microphone'),deviceDetail=$('microphone-detail');
  microphoneSelect.value='';
  if(s.microphone)microphoneSelect.add(new Option('Saved microphone',s.microphone,true,true));
  if(state.native)window.talby.voiceDevices().then(devices=>{
    if(!ownsModal(microphoneSelect))return;
    while(microphoneSelect.options.length>1)microphoneSelect.remove(1);
    for(const device of devices)microphoneSelect.add(new Option(device.name+' · input '+device.index,String(device.index)));
    if(s.microphone&&!devices.some(device=>String(device.index)===s.microphone)){
      const unavailable=new Option('Previous microphone disconnected',s.microphone);
      unavailable.disabled=true;microphoneSelect.add(unavailable);
    }
    microphoneSelect.value=s.microphone||'';microphoneSelect.dataset.ready='true';microphoneSelect.disabled=!!microphoneTestForm;
    setText(deviceDetail,devices.length?'Choose your microphone. Changes restart local voice.':'No microphone inputs detected. Check your Windows microphone settings.');
  }).catch(()=>{if(ownsModal(microphoneSelect))setText(deviceDetail,'Inputs could not be listed. Check Windows microphone settings.');});
  else setText(deviceDetail,'Microphone input requires the Windows app.');
  const voiceToggle=$('voice-toggle'),form=$('settings-form'),errorMessage=$('settings-error');
  mountMicrophoneTest(microphoneSelect,form);
  renderSettingsVoice(state);bindDictationSettings();organizeSettings();
  voiceToggle.onclick=async()=>{
    if(voiceToggle.dataset.pending)return;
    const enabled=state.settings?.voiceEnabled??!['off','error'].includes(state.mic.state);
    voiceToggle.dataset.pending='true';renderSettingsVoice(state);setText(errorMessage,'');
    try{await window.talby.audio(!enabled||state.mic.state==='error');}
    catch(error){if(ownsModal(form))setText(errorMessage,error.message);}
    finally{delete voiceToggle.dataset.pending;if(ownsModal(form))renderSettingsVoice(state);}
  };
  $('settings-presentation').onclick=()=>window.TalbyPresentation.open(state.settings);
  $('settings-account').onclick=account;if($('settings-intelligence'))$('settings-intelligence').onclick=openIntelligence;$('settings-access').onclick=()=>window.TalbyAccess.open();
  const introButton=$('settings-intro'),quitButton=$('settings-quit');
  if(introButton)introButton.onclick=()=>{closeModal();window.TalbyOnboarding.open(true);};
  if(quitButton)quitButton.onclick=async()=>{
    const error=$('settings-local-error');
    error.textContent='';
    if($('command').value.trim()){error.textContent='Send or clear your draft before quitting Talby.';return;}
    quitButton.disabled=true;
    try{await window.talby.window('quit');}catch(err){error.textContent=err.message;quitButton.disabled=false;}
  };
  // Every change is saved as it is made, so there is nothing to forget. Done only closes.
  let wakeWordOn=s.wakeWordEnabled===true,again=false,closing=false;
  const save=async()=>{
    if(microphoneTestForm)return;
    if(form.dataset.saving){again=true;return;}
    const value={language:$('language').value,reduceMotion:$('motion-mode').value==='reduce',speechLanguages:[...$('speech-languages').querySelectorAll('input:checked')].map(box=>box.value),followUpEnabled:$('followup-listening').value==='on',wakeSensitivity:$('wake-sensitivity').value,microphone:microphoneSelect.disabled?(state.settings.microphone||''):microphoneSelect.value};
    setText(errorMessage,'');
    if(!value.speechLanguages.length){setText(errorMessage,'Choose at least one language you speak.');$('speech-languages').querySelector('input').focus();closing=false;return;}
    form.dataset.saving='true';form.setAttribute('aria-busy','true');
    try{
      await window.talby.settings(value);
      const wakeWord=$('wake-word'),wanted=wakeWord?.value==='on';
      if(wakeWord&&wanted!==wakeWordOn){
        if(typeof window.talby.wakeWord!=='function')throw new Error('Update Talby to change the wake word.');
        await window.talby.wakeWord(wanted);wakeWordOn=wanted;
      }
      if(ownsModal(form)&&!closing){setText($('settings-saved'),'');setText($('settings-saved'),'Saved.');}
    }catch(error){again=false;if(ownsModal(form)){setText(errorMessage,error.message);errorMessage.scrollIntoView({block:'nearest'});closing=false;}else toast(error.message);}
    finally{
      delete form.dataset.saving;form.removeAttribute('aria-busy');
      if(again){again=false;save();}else if(closing&&ownsModal(form))closeModal();
    }
  };
  form.onchange=event=>{
    if(event.target.closest('#speech-settings')||!event.target.matches('select,input[type=checkbox]'))return;
    if(event.target.id==='island-mode'){window.talby.settings({island:event.target.value==='on'}).catch(error=>{errorMessage.textContent=error.message;});return;}
    const field=event.target.closest('.field');save().then(()=>{if(!field||errorMessage.textContent)return;field.classList.remove('just-saved');void field.offsetWidth;field.classList.add('just-saved');});
  };
  form.onsubmit=event=>{event.preventDefault();if(microphoneTestForm)return;closing=true;save();};
}
function renderAccountDownload(next){
  const status=$('local-ai-status');
  if(!status)return;
  const {state:phase,message,installed,download}=next.onDevice||{};
  const progress=$('local-ai-progress'),details=$('local-ai-download-detail');
  const install=$('install-local'),pause=$('pause-local');
  const downloading=phase==='downloading';
  const canInstall=!installed&&next.native&&!downloading;
  const focused=document.activeElement;
  setText(status,message||'Available after a one-time download.');
  progress.hidden=!downloading||!(download?.total>0);
  details.hidden=progress.hidden;
  if(!progress.hidden){
    const percent=Math.min(100,Math.max(0,Math.floor(100*download.received/download.total)));
    progress.value=percent;
    setText(details,percent+'% downloaded');
  }
  install.hidden=!canInstall;
  install.disabled=phase==='loading';
  setText(install,phase==='paused'?'Resume download':'Enable on-device AI');
  pause.hidden=!downloading;
  if(focused===install&&!canInstall)(downloading?pause:status).focus({preventScroll:true});
  if(focused===pause&&!downloading)(canInstall?install:status).focus({preventScroll:true});
}
const ROUTE_MODES=[
  ['auto','Automatic','Recommended. Talby picks the right AI for each request.'],
  ['quality','Quality priority','Stronger AI for anything beyond a quick question.'],
  ['local','Local only','Everything stays on this PC. Cloud AI is never used.'],
  ['fast','Fast','The quickest reply that still does the job.'],
  ['cost','Cost efficient','The lowest cost that still does the job well.'],
  ['manual','Manual','You choose the AI model.']
];
// Most people need one of the first three. The rest wait behind "More choices", open when one of them is in use.
const MAIN_ROUTE_MODES=3;
const LEGACY_ROUTE_MODES={free:'local',best:'quality'};
function currentRouteMode(){const raw=state.settings?.routeMode,mode=LEGACY_ROUTE_MODES[raw]||raw;return ROUTE_MODES.some(([value])=>value===mode)?mode:'auto';}
function routeModeLabel(mode){return (ROUTE_MODES.find(([key])=>key===mode)||ROUTE_MODES[0])[1];}
function routeModeNote(a,mode){
  if(mode==='local')return state.onDevice?.installed?'':'Local only needs on-device AI. Actions work without it.';
  if(mode==='manual'&&state.settings?.manualRoute==='on-device')return state.onDevice?.installed?'':'On this PC needs on-device AI to answer questions.';
  if(['ready','used-up','offline','connecting'].includes(state.intelligence?.freeCloud?.state))return '';
  if(!a.configured)return 'Right now every answer comes from this PC.';
  if(!a.signedIn)return 'Sign in to let Talby use cloud AI. Until then, answers come from this PC.';
  return '';
}
function manualOptions(a){
  const chosen=state.settings?.manualRoute||'on-device',models=Array.isArray(a.models)?a.models:[];
  const option=m=>`<option value="${escapeHTML(m.id)}"${m.id===chosen?' selected':''}>${escapeHTML(m.label)}${m.privacy==='provider-may-train'?' · free tier':''}</option>`;
  const group=(label,tier)=>{const list=models.filter(m=>m.tier===tier);return list.length?`<optgroup label="${label}">${list.map(option).join('')}</optgroup>`:'';};
  const missing=chosen!=='on-device'&&!models.some(m=>m.id===chosen)?`<option value="${escapeHTML(chosen)}" selected>${escapeHTML(chosen.split(':').pop())} · not available now</option>`:'';
  return `<option value="on-device"${chosen==='on-device'?' selected':''}>On this PC</option>${group('Everyday','efficient')}${group('Advanced','advanced')}${missing}`;
}
function routeModePanel(a){
  const mode=currentRouteMode(),note=routeModeNote(a,mode);
  const option=([value,label,detail])=>`<label class="route-option"><input type="radio" name="route-mode" value="${value}"${value===mode?' checked':''}><span><b>${label}</b><small>${detail}</small></span></label>`;
  return `<fieldset class="route-modes" id="route-modes"><legend>How Talby answers</legend><div class="route-options">${ROUTE_MODES.slice(0,MAIN_ROUTE_MODES).map(option).join('')}</div><details class="route-more"${ROUTE_MODES.findIndex(([value])=>value===mode)<MAIN_ROUTE_MODES?'':' open'}><summary>More choices</summary><div class="route-options">${ROUTE_MODES.slice(MAIN_ROUTE_MODES).map(option).join('')}</div></details><label class="field route-manual" id="route-manual"${mode==='manual'?'':' hidden'}>Model<select id="manual-route">${manualOptions(a)}</select><small>Talby uses only this model. If it can’t answer, Talby tells you instead of switching.</small></label><p class="route-note" id="route-note"${note?'':' hidden'}>${escapeHTML(note)}</p><p class="route-fineprint">Actions like timers, windows and files always run on this PC. Private-looking requests never go to free cloud tiers.</p></fieldset>`;
}
function bindRouteMode(errorMessage){
  const group=$('route-modes');if(!group)return;
  const radios=[...group.querySelectorAll('input[name="route-mode"]')],select=$('manual-route'),manualField=$('route-manual');
  let saved={mode:currentRouteMode(),route:state.settings?.manualRoute||null},wanted={...saved};
  const same=(a,b)=>a.mode===b.mode&&(a.mode!=='manual'||a.route===b.route);
  const save=async()=>{
    group.dataset.saving='true';group.setAttribute('aria-busy','true');setText(errorMessage,'');
    try{
      while(!same(wanted,saved)){
        const value={...wanted};
        if(typeof window.talby.routeMode!=='function')throw new Error('Update Talby to choose how it answers.');
        const next=await window.talby.routeMode(value.mode==='manual'?{mode:'manual',route:value.route}:value.mode);
        saved=value;
        if(next&&typeof next==='object'&&next.settings)render(next);
      }
      if(!ownsModal(group))return;
      const note=$('route-note'),text=routeModeNote(state.account||{},saved.mode);
      setText(note,text);note.hidden=!text;
      toast(`Answers set to ${routeModeLabel(saved.mode)}.`);
    }catch(error){
      wanted={...saved};
      if(!ownsModal(group))return;
      for(const item of radios)item.checked=item.value===saved.mode;
      if(manualField)manualField.hidden=saved.mode!=='manual';
      if(select&&saved.route)select.value=saved.route;
      setText(errorMessage,error.message);
    }finally{delete group.dataset.saving;group.removeAttribute('aria-busy');}
  };
  for(const radio of radios)radio.onchange=()=>{
    if(!radio.checked)return;
    wanted={mode:radio.value,route:select?.value||saved.route};
    if(manualField)manualField.hidden=radio.value!=='manual';
    if(!group.dataset.saving)save();
  };
  if(select)select.onchange=()=>{wanted={mode:'manual',route:select.value};if(!group.dataset.saving)save();};
}
// The quiet line under the composer: active mode and where the last answer ran.
// How many free cloud answers are left today, when the person connected free AI.
function freeAllowanceNote(next,mode){
  const f=next.intelligence?.freeCloud;
  if(!f?.connected||mode==='local')return '';
  if(f.state==='used-up')return ' · free cloud used up today';
  if(f.state==='ready'&&Number.isFinite(f.remaining))return ` · ${f.exact?'':'about '}${f.remaining} free cloud answers left today`;
  return '';
}
function intelligenceLine(next){
  const line=baseIntelligenceLine(next),mode=LEGACY_ROUTE_MODES[next.settings?.routeMode]||next.settings?.routeMode||'auto';
  return {place:line.place,text:line.text+freeAllowanceNote(next,mode)};
}
function baseIntelligenceLine(next){
  const mode=LEGACY_ROUTE_MODES[next.settings?.routeMode]||next.settings?.routeMode||'auto',label=routeModeLabel(mode),last=next.intelligence?.last;
  if(last?.route==='cloud')return {place:'cloud',text:`${label} · ${last.label} in the cloud`};
  if(last?.route==='local')return {place:'local',text:`${label} · on this PC`};
  if(mode==='local')return {place:'local',text:'Local only · everything stays on this PC'};
  if(next.account?.signedIn)return {place:'idle',text:`${label} · cloud AI when it helps`};
  if(next.onDevice?.installed)return {place:'local',text:`${label} · on-device AI`};
  // After the first request of the day, a real number replaces the privacy slogan.
  const today=next.moments?.today;
  if(today?.done)return {place:'idle',text:`${mode==='auto'?'Today':label}: ${today.done} ${today.done===1?'request':'requests'} done, typically in ${today.typicalMs<1000?today.typicalMs+' ms':(today.typicalMs/1000).toFixed(1)+' s'}`};
  return {place:'idle',text:mode==='auto'?'Quick actions stay on your device.':`${label} · quick actions stay on your device`};
}
function renderIntelligenceLine(next){
  if(!next)return;
  const line=foreseen&&commandInput.value.trim()===foreseen.words?foreseen.line:intelligenceLine(next),chip=$('intelligence-chip'),text=$('privacy-line');
  if(!chip||!text){if(text)setText(text,line.text);return;}
  if(text.textContent===line.text&&chip.dataset.place===line.place)return;
  // A short crossfade instead of an abrupt label swap; reduced motion skips it in CSS.
  chip.classList.remove('is-switching');void chip.offsetWidth;chip.classList.add('is-switching');
  chip.dataset.place=line.place;setText(text,line.text);chip.title=line.place==='answer'?'Copy this answer':'Intelligence and usage';
}
const formatTokens=n=>n>=1e6?(n/1e6).toFixed(1)+'M':n>=1e4?Math.round(n/1e3)+'k':n.toLocaleString();
function formatMicro(micro){if(!micro)return '$0.00';const usd=micro/1e6;return usd<0.01?'under $0.01':new Intl.NumberFormat(undefined,{style:'currency',currency:'USD',maximumFractionDigits:usd<1?3:2}).format(usd);}
function modelName(row){
  if(row.provider==='on-device')return 'On this PC';
  const known=(state.account?.models||[]).find(m=>m.id===row.provider+':'+row.model);
  if(known?.label)return known.label;
  const claude=String(row.model).match(/^claude-([a-z]+)-(\d+)(?:-(\d+))?$/);
  return claude?`Claude ${claude[1][0].toUpperCase()+claude[1].slice(1)} ${claude[2]}${claude[3]?'.'+claude[3]:''}`:row.model;
}
function usagePeriod(title,summary){
  if(!summary||!summary.totals.attempts)return `<section class="usage-period"><h4>${title}</h4><p class="usage-empty">No AI requests yet.</p></section>`;
  const t=summary.totals,max=Math.max(1,...summary.byModel.map(r=>r.attempts)),local=summary.local.attempts,cloud=summary.cloud.attempts,total=local+cloud||1;
  const bars=summary.byModel.map(r=>`<li data-requests="${Number(r.attempts)}" data-tokens="${Number(r.input)+Number(r.output)}"><button type="button" class="usage-model" aria-expanded="false" title="${escapeHTML(modelName(r))}">${escapeHTML(modelName(r))}</button><span class="usage-bar" aria-hidden="true"><i data-w="${r.attempts/max*100}"></i></span><span class="usage-count">${r.attempts.toLocaleString()}</span><small class="model-detail" hidden>${Number.isFinite(r.succeeded)?r.succeeded.toLocaleString()+" of "+r.attempts.toLocaleString()+" succeeded":r.attempts.toLocaleString()+" requests"} · ${formatTokens(r.input)} in · ${formatTokens(r.output)} out · ${formatTokens(r.cached)} cached</small></li>`).join('');
  const cost=cloud&&t.unpricedCloudAttempts===cloud?'Unavailable':cloud?formatMicro(t.estimatedMicro).replace(/^under /,'&lt; '):'$0.00';
  const costNote=cloud?(t.unpricedCloudAttempts?`${t.unpricedCloudAttempts} request${t.unpricedCloudAttempts===1?'':'s'} without a price`:'estimated'):'no cloud requests';
  const figure=(label,value,note)=>`<div class="usage-figure"><dt>${label}</dt><dd><b>${value}</b>${note?`<small>${note}</small>`:''}</dd></div>`;
  // The same facts as before, set as four figures and one split bar instead of three sentences.
  return `<section class="usage-period"><h4>${title}</h4>
    <dl class="usage-figures">${figure('Requests',(local+cloud).toLocaleString(),`${local.toLocaleString()} on this PC · ${cloud.toLocaleString()} cloud`)}${figure('Cloud cost',cost,costNote)}${figure('Tokens',`${formatTokens(t.input)} in`,`${formatTokens(t.output)} out`)}${figure('Cache',t.cached?formatTokens(t.cached):'0','reused tokens')}</dl>
    <p class="usage-split-bar" role="img" aria-label="${Math.round(local/total*100)} percent of requests on this PC"><i class="local" data-w="${Math.round(local/total*100)}"></i><i class="cloud" data-w="${100-Math.round(local/total*100)}"></i></p>
    <p class="usage-legend"><span class="local">On this PC</span><span class="cloud">Cloud</span></p>
    <div class="usage-scale" role="group" aria-label="${title} by model">
      <button type="button" aria-pressed="true" data-metric="requests">Requests</button>
      <button type="button" aria-pressed="false" data-metric="tokens">Tokens</button>
    </div>
    <ul class="usage-bars" aria-label="Requests by model">${bars}</ul></section>`;
}
// Gets on-device AI ready as soon as someone starts to type, at most once every 30 seconds.
let lastWarm=0;
function warmOnDevice(){const now=Date.now();if(now-lastWarm<30000||typeof window.talby?.warm!=='function')return;lastWarm=now;window.talby.warm().catch(()=>{});}
commandInput.addEventListener('focus',warmOnDevice);commandInput.addEventListener('input',warmOnDevice);
// A head start: once the words you are typing, or the button you are about to press, make clear what the answer needs, Talby starts loading it. Nothing is sent or answered until you do.
let readyTimer=0,readyText='',readyAt=0;
function getReady(text){
  const words=String(text||'').trim(),now=Date.now();if(words.length<6||words.length>200||(words===readyText&&now-readyAt<10000)||typeof window.talby?.ready!=='function')return;
  readyText=words;readyAt=now;window.talby.ready(words).catch(()=>{});
}
// Where the words in the box will go, shown under it before they are sent.
let foreseen=null,foreseeTimer=0;
commandInput.addEventListener('input',()=>{
  if(foreseen&&commandInput.value.trim()!==foreseen.words){foreseen=null;renderIntelligenceLine(state);}
  clearTimeout(foreseeTimer);foreseeTimer=setTimeout(async()=>{const words=commandInput.value.trim();if(!words||typeof window.talby?.foresee!=='function')return;
    try{const r=await window.talby.foresee(words);if(r?.line&&commandInput.value.trim()===words){foreseen={words,line:r.line};renderIntelligenceLine(state);}}catch{}},120);
});
commandInput.addEventListener('input',()=>{clearTimeout(readyTimer);readyTimer=setTimeout(()=>getReady(commandInput.value),120);});
for(const kind of ['pointerover','focusin'])document.addEventListener(kind,event=>{const b=event.target?.closest?.('button[data-say],button[data-command]');if(b)getReady(b.dataset.say||b.dataset.command);},{passive:true});
// How long Talby's own work took in this session, measured on this PC. Durations only; no words are kept.
function speedPanel(){return '<section class="usage-panel speed-panel" id="speed-panel" aria-labelledby="speed-title"><h3 id="speed-title">Speed</h3><div id="speed-body" aria-live="polite"><p class="usage-empty">Loading…</p></div></section>';}
async function renderSpeed(){
  const body=$('speed-body');if(!body||typeof window.talby?.latency!=='function')return;
  let rows=[];try{rows=await window.talby.latency();}catch{}
  if(!$('speed-body'))return;
  const fmt=v=>v===null||v===undefined?'–':v<1000?v+' ms':(v/1000).toFixed(1)+' s';
  $('speed-body').innerHTML=Array.isArray(rows)&&rows.length?`<table class="speed-table"><thead><tr><th scope="col">Request</th><th scope="col">Count</th><th scope="col">Typical</th><th scope="col">Slowest 1 in 20</th><th scope="col">First words</th></tr></thead><tbody>${rows.map(r=>`<tr><th scope="row">${escapeHTML(r.name)}</th><td>${r.count}</td><td>${fmt(r.p50Ms)}</td><td>${fmt(r.p95Ms)}</td><td>${fmt(r.firstWordP50Ms)}</td></tr>`).join('')}</tbody></table>`:'<p class="usage-empty">Nothing measured yet in this session. Ask Talby something and the timings appear here.</p>';
}
// What Talby did itself, with no AI and so no tokens. It comes first because it is most of what people ask for.
function ownWorkPanel(tally){
  if(!tally?.month?.own)return '';
  const {month,today}=tally,things=n=>`${n.toLocaleString()} thing${n===1?'':'s'}`;
  return `<section class="usage-period own-work"><h4>Without any AI</h4>
    <p class="own-work-count"><b>${month.own.toLocaleString()}</b> <span>${month.own===1?'thing':'things'} Talby did itself this month</span></p>
    <p class="usage-split">No tokens used${today.own?', '+things(today.own)+' today':''}.${month.ai?` AI answered ${month.ai.toLocaleString()} other request${month.ai===1?'':'s'}.`:''}</p><p class="usage-split">Say “What left my PC today?” to see every server Talby contacted.</p>${month.own>=10?'<button type="button" class="text-button" id="own-work-share">Copy as a picture to share</button>':''}</section>`;
}
// A picture to share: the count and the month, nothing about what was asked. Drawn here, sent nowhere.
function ownWorkPicture(count,when=new Date()){
  const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=630;
  const c=canvas.getContext('2d'),face=getComputedStyle(document.body).fontFamily,line=(text,y,size,weight,color)=>{c.font=`${weight} ${size}px ${face}`;c.fillStyle=color;c.fillText(text,90,y);};
  c.fillStyle='#f4f1ea';c.fillRect(0,0,1200,630);
  line('No meter.',120,34,600,'#0b7d6e');
  line(count.toLocaleString(),340,200,700,'#13201b');
  line(`things Talby did on my PC in ${when.toLocaleDateString('en-GB',{month:'long'})}, with no AI.`,420,40,500,'#2a3b34');
  line('Talby · Just say the word.',550,34,600,'#13201b');
  return canvas;
}
async function copyOwnWorkPicture(count){
  try{
    await navigator.clipboard.write([new ClipboardItem({'image/png':new Promise((done,fail)=>ownWorkPicture(count).toBlob(blob=>blob?done(blob):fail(new Error('no picture'))))})]);
    toast('Picture copied. Paste it anywhere. It holds only the number and the month.');
  }catch{toast('The picture couldn’t be copied. Try again.');}
}
async function renderUsage(){
  const box=$('intelligence-usage');if(!box)return;
  let data,failed=false;
  try{data=typeof window.talby.intelligenceUsage==='function'?await window.talby.intelligenceUsage():null;}catch{data=null;failed=true;}
  if(!ownsModal(box))return;
  if(failed){box.innerHTML='<p class="usage-empty state-line">Usage couldn’t be loaded. <button type="button" class="text-button" id="usage-retry">Try again</button></p>';$('usage-retry').onclick=()=>{box.innerHTML='<p class="usage-empty state-line" aria-busy="true">Loading usage…</p>';renderUsage();};return;}
  const own=ownWorkPanel(data?.tally);
  const share=()=>{const button=$('own-work-share');if(button)button.onclick=()=>copyOwnWorkPicture(data.tally.month.own);};
  if(!data?.available){box.innerHTML=own||'<p class="usage-empty">Usage is recorded in the Windows app. Nothing to show here yet.</p>';share();return;}
  const a=data.allowance;
  const allowance=a&&Number.isFinite(a.limit)&&a.limit>0?`<section class="usage-period"><h4>Cloud allowance</h4><p class="usage-split">${a.used.toLocaleString()} of ${a.limit.toLocaleString()} requests used${a.resetAt?' · resets '+escapeHTML(new Date(a.resetAt).toLocaleDateString()):''}</p><span class="usage-bar wide" role="img" aria-label="${Math.round(a.used/a.limit*100)} percent used"><i data-w="${Math.min(100,Math.round(a.used/a.limit*100))}"></i></span></section>`:'';
  box.innerHTML=own+usagePeriod('This session',data.session)+usagePeriod('This month',data.month)+allowance+'<p class="usage-fineprint">Costs are estimates from token counts and published prices. Your provider’s invoice is the confirmed figure.</p>';
  share();
  // Inline style attributes are blocked by the page's content policy; set widths through the DOM.
  for(const bar of box.querySelectorAll('i[data-w]'))bar.style.width=Number(bar.dataset.w)+'%';
  for(const group of box.querySelectorAll('.usage-scale')){
    const chart=group.nextElementSibling;
    group.onclick=event=>{
      const metric=event.target.dataset.metric;
      if(!['requests','tokens'].includes(metric))return;
      for(const button of group.children)button.setAttribute('aria-pressed',String(button===event.target));
      chart.setAttribute('aria-label',event.target.textContent+' by model');
      const rows=[...chart.children];
      const peak=Math.max(1,...rows.map(row=>Number(row.dataset[metric])||0));
      for(const row of rows){
        const value=Number(row.dataset[metric]);
        row.querySelector('.usage-count').textContent=Number.isFinite(value)?value.toLocaleString():'Unavailable';
        row.querySelector('i').style.width=(Number.isFinite(value)?value/peak*100:0)+'%';
      }
    };
  }
  box.querySelectorAll('button.usage-model').forEach((button,index)=>{
    const detail=button.parentElement.querySelector('.model-detail');
    detail.id='usage-detail-'+index;
    button.setAttribute('aria-controls',detail.id);
    button.onclick=()=>{
      detail.hidden=!detail.hidden;
      button.setAttribute('aria-expanded',String(!detail.hidden));
    };
  });
}
// On-device engine: the built-in model or an Ollama model already running on this PC.
// Nobody is sent to an outside AI service (Mike, 24 Dec, CAT-A528). Only someone who already connected one still sees it, to manage or remove it.
function freePanel(){
  const f=state.intelligence?.freeCloud||{state:'disconnected'};
  if(f.state==='disconnected')return '';
  const time=f.resetsAt?TalbyClock.text(f.resetsAt):'';
  const privacy='Only hard, general questions are sent, to free models that keep no prompts. Personal text, files and actions stay here. Your key is encrypted.';
  let body,actions;
  if(f.state==='connecting'){body='Finish connecting in your browser. Talby is waiting…';actions='<button type="button" class="secondary-button" id="free-cancel">Cancel</button>';}
  else if(f.state==='disconnected'||f.state==='reconnect'){
    body=(f.state==='reconnect'&&f.message?escapeHTML(f.message)+' ':'')+'Talby works without this.';
    actions='<button type="button" class="secondary-button" id="free-connect" data-needs-internet>Connect again</button>';
  }else{
    const left=Number.isFinite(f.remaining)&&Number.isFinite(f.limit)&&f.limit>0?Math.max(0,Math.min(100,Math.round(100*f.remaining/f.limit))):null;
    body=f.state==='used-up'?`Today’s free allowance is used up${time?', it renews around '+escapeHTML(time):''}. Talby answers on this PC until then.`
      :f.state==='offline'?'No connection to free AI right now. Talby answers on this PC.'
      :`Connected. ${f.exact?'':'About '}<strong>${f.remaining}</strong> of ${f.limit} free cloud answers left today.${f.model?' Using '+escapeHTML(f.model)+' first.':''}`;
    body+=left===null?'':`<span class="free-meter" aria-hidden="true"><i data-w="${left}"></i></span>`;
    actions='<button type="button" class="secondary-button" id="free-disconnect">Disconnect</button>';
  }
  return `<details class="engine-panel free-panel intelligence-more" id="free-panel"${f.state==='disconnected'?'':' open'}><summary id="free-title">Your connected AI service</summary><p class="dialog-copy free-status" aria-live="polite">${body}</p><p class="dialog-copy">${privacy}</p>${actions}<p id="free-error" class="inline-error" role="alert"></p></details>`;
}
function bindFree(){
  const box=$('free-panel');if(!box||typeof window.talby.freeAI!=='function')return;
  for(const bar of box.querySelectorAll('i[data-w]'))bar.style.width=Number(bar.dataset.w)+'%';
  const error=$('free-error'),redraw=()=>{const now=$('free-panel');if(now&&ownsModal(now)){now.outerHTML=freePanel();bindFree();}};
  const run=async action=>{
    let message='';const before=state;
    try{
      const next=window.talby.freeAI(action);
      if(action==='connect'){state={...state,intelligence:{...state.intelligence,freeCloud:{...state.intelligence?.freeCloud,state:'connecting'}}};redraw();}
      const result=await next;if(result)state=result;
    }catch(e){state=before;if(!/cancel/i.test(e.message))message=e.message;}
    redraw();const shown=$('free-error');if(shown)shown.textContent=message;
  };
  for(const [id,action] of [['free-connect','connect'],['free-cancel','cancel'],['free-disconnect','disconnect']]){const button=$(id);if(button)button.onclick=()=>{button.disabled=true;run(action);};}
}
function enginePanel(){
  const i=state.intelligence||{},o=i.ollama||{state:'unchecked',models:[]},models=Array.isArray(o.models)?o.models:[];
  const choice=['built-in','ollama'].includes(i.localEngine)?i.localEngine:'auto',useOllama=choice==='ollama';
  const status={unchecked:'Not checked yet.',checking:'Looking for Ollama on this PC…',unavailable:'Ollama is not running on this PC. Install it from ollama.com, start it, then check again.'}[o.state]
    ||(models.length?`Ollama ${o.version?escapeHTML(o.version)+' ':''}is running with ${models.length} model${models.length===1?'':'s'} on this PC.`:'Ollama is running, but no models that run on this PC are installed.');
  const picker=models.length?`<label class="engine-model">Model <select id="ollama-model">${models.map(m=>`<option value="${escapeHTML(m.name)}"${m.name===o.model?' selected':''}>${escapeHTML(m.name)}${m.parameters?' · '+escapeHTML(m.parameters):''}${m.plans?'':' · answers only'}</option>`).join('')}</select></label>`:'';
  const gpuText={active:'Your graphics card is speeding up on-device AI.',preparing:'Setting up graphics-card acceleration in the background…',ready:'Graphics card ready for the next AI start.',unavailable:'No usable graphics card, so the processor is used.'}[state.onDevice?.gpu]||'';
  return `<section class="engine-panel" id="engine-panel" aria-labelledby="engine-title"><h3 id="engine-title">What answers on this PC</h3>
    <div class="engine-choice" role="radiogroup" aria-label="On-device engine">
      <label><input type="radio" name="local-engine" value="auto"${choice==='auto'?' checked':''}> Automatic <small>recommended: built-in AI, or an Ollama model if that is all you have</small></label>
      <label><input type="radio" name="local-engine" value="built-in"${choice==='built-in'?' checked':''}> Built-in on-device AI <small>${state.onDevice?.installed?'installed':'not installed'}</small></label>
      <label><input type="radio" name="local-engine" value="ollama"${useOllama?' checked':''}${models.length?'':' disabled'}> Ollama <small>uses models you installed in Ollama</small></label>
    </div>${gpuText?`<p class="dialog-copy engine-gpu">${gpuText}</p>`:''}${picker}<p class="dialog-copy engine-status" aria-live="polite">${status} Ollama answers stay on this PC.</p>
    <button type="button" class="secondary-button" id="ollama-check"${o.state==='checking'?' disabled':''}>Check for Ollama</button><p id="engine-error" class="inline-error" role="alert"></p></section>`;
}
function bindEngine(){
  const box=$('engine-panel');if(!box||typeof window.talby.localEngine!=='function')return;
  const error=$('engine-error'),redraw=()=>{if(ownsModal(box)){box.outerHTML=enginePanel();bindEngine();}};
  const send=async value=>{error.textContent='';try{const next=await window.talby.localEngine(value);if(next)state=next;redraw();}catch(e){error.textContent=e.message;}};
  $('ollama-check').onclick=()=>{$('ollama-check').disabled=true;send({refresh:true});};
  for(const radio of box.querySelectorAll('input[name="local-engine"]'))radio.onchange=()=>send({engine:radio.value,model:radio.value==='ollama'?$('ollama-model')?.value:undefined});
  const model=$('ollama-model');if(model)model.onchange=()=>{if(box.querySelector('input[value="ollama"]').checked)send({engine:'ollama',model:model.value});};
}
// Cloud understanding through the person's own free accounts (CAT-A534): get a key, copy it, done.
function accountsPanel(){
  const list=state.intelligence?.ownAI||[];if(!list.length)return '';
  const any=list.some(p=>p.connected);
  return `<details class="intelligence-more" id="accounts-panel"><summary>${any?'Cloud understanding is on':'Understand much more (free)'}</summary><p class="dialog-copy">The AI on this PC handles simple tasks. Your own free accounts understand far more; the more you connect, the longer it lasts. Your request and the button names in the window in front go to the service you connected, never through Talby.</p>${list.map(p=>`<div class="own-account" data-id="${p.id}"><strong>${escapeHTML(p.name)}</strong>${p.connected?'<span>Connected</span><button type="button" class="secondary-button" data-own="remove">Remove</button>':`<button type="button" class="secondary-button" data-own="page" data-needs-internet>1. Get my key</button><input type="password" autocomplete="off" aria-label="${escapeHTML(p.name)} key" placeholder="2. Paste it here"><button type="button" class="secondary-button" data-own="connect">Connect</button>`}${p.note&&!p.connected?`<small>${escapeHTML(p.note)}</small>`:''}</div>`).join('')}<p id="own-error" class="inline-error" role="alert"></p></details>`;
}
function bindAccounts(){
  const box=$('accounts-panel');if(!box)return;
  for(const button of box.querySelectorAll('button[data-own]'))button.onclick=async()=>{
    const row=button.closest('.own-account'),op=button.dataset.own,error=$('own-error');button.disabled=true;error.textContent='';
    try{const next=await window.talby.ownAI({op,id:row.dataset.id,key:row.querySelector('input')?.value});if(next)state=next;
      if(op!=='page'){const now=$('accounts-panel');if(now){now.outerHTML=accountsPanel();$('accounts-panel').open=true;bindAccounts();return;}}
    }catch(e){error.textContent=e.message.replace(/^Error invoking remote method '[^']*': Error: /,'');}
    button.disabled=false;
  };
}
// What has been learned and whether it helps other PCs, in one place (CAT-A531).
function learnedPanel(){
  const count=(state.settings?.learnedMoves||[]).length,on=state.settings?.shareMoves!==false;
  return `<details class="intelligence-more" id="learned-panel"><summary>What Talby has learned</summary><p class="dialog-copy">${count===0?'Nothing yet. A task that works once can usually repeat itself.':`${count===1?'1 task':`${count} tasks`}, done on this PC with no AI. Say “what have you learned” to hear them.`}</p><label class="learned-share"><input type="checkbox" id="share-learned"${on?' checked':''}> Help other PCs with what works here <small>Only button names and your request, locked until three places learn the same one.</small></label></details>`;
}
function bindLearned(){
  const box=$('share-learned');if(!box)return;
  box.onchange=async()=>{try{const next=await window.talby.settings({shareMoves:box.checked});if(next)state=next;}catch{box.checked=!box.checked;}};
}
// One Intelligence dialog, whether it is opened from the line under the box or the sidebar.
function intelligenceBody(own,errorId){
  const a=state.account||{},models=Array.isArray(a.models)?a.models:[];
  const list=models.length?`<ul class="model-list">${models.map(m=>`<li><span>${escapeHTML(m.label)}</span><small>${m.tier==='advanced'?'Advanced':'Everyday'}${m.privacy==='provider-may-train'?' · free tier, never gets private requests':''}</small></li>`).join('')}</ul>`:'';
  const now=intelligenceLine(state);
  return `<p class="intelligence-now" data-place="${now.place}"><span class="place-dot" aria-hidden="true"></span><span>${escapeHTML(now.text)}</span></p>${routeModePanel(a)}${own}<p id="${errorId}" class="inline-error" role="alert"></p>${freePanel()}${accountsPanel()}${learnedPanel()}<details class="intelligence-more" id="intelligence-numbers"><summary>Speed and usage</summary>${speedPanel()}<section class="usage-panel intelligence-usage-panel" aria-labelledby="usage-title"><h3 id="usage-title">Usage</h3><div id="intelligence-usage" aria-live="polite"><p class="usage-empty state-line" aria-busy="true">Loading usage…</p></div></section></details><details class="intelligence-more" id="intelligence-engine"><summary>The AI on this PC</summary>${enginePanel()}</details>${list?`<details class="intelligence-more"><summary>Cloud models Talby can use</summary>${list}</details>`:''}`;
}
function openIntelligence(){
  if(!state.account?.configured)return account();
  openModal('Intelligence',intelligenceBody('','intelligence-error'));
  bindRouteMode($('intelligence-error'));bindFree();bindAccounts();bindLearned();bindEngine();renderUsage();renderSpeed();
}
// The Premium offer to show: yearly first when Stripe offers it (the lower
// monthly figure, with the full yearly amount stated beside it), in the
// person's currency when the price carries it (USD for US locales).
function premiumOffer(catalog,chosen){
  if(!catalog?.available||!Number.isSafeInteger(catalog.amount))return null;
  const yearRaw=catalog.offers?.year||(catalog.yearly?{amount:catalog.yearly.amount,currency:catalog.yearly.currency,tax:catalog.tax}:null);
  const region=(navigator.language||'').split('-')[1]||'';
  const pickIn=o=>{const usd=o.prices?.usd;return region==='US'&&usd?{amount:usd.amount,currency:'usd',tax:usd.tax}:{amount:o.amount,currency:o.currency,tax:o.tax||catalog.tax};};
  const interval=yearRaw&&chosen!=='month'?'year':'month';
  const base=pickIn(interval==='year'?yearRaw:(catalog.offers?.month||catalog));
  const money=v=>new Intl.NumberFormat(undefined,{style:'currency',currency:base.currency}).format(v/100);
  const saving=Number(catalog.yearlySavingPercent)||(yearRaw?Math.round(100*(1-yearRaw.amount/(12*catalog.amount))):0);
  return {interval,hasYearly:!!yearRaw,saving,price:money(base.amount),perMonth:money(interval==='year'?Math.floor(base.amount/12):base.amount),tax:base.tax};
}
function account(){
  const a=state.account||{},u=a.usage;
  const testBilling=a.catalog?.test===true;
  // A free-only launch shows no price, plan card or upgrade button (core/launch.cjs).
  const selling=testBilling||a.premiumOffered===true;
  const localDate=value=>new Date(value).toLocaleString([],{dateStyle:'medium',timeStyle:'short'});
  const count=value=>value.toLocaleString();
  const offer=premiumOffer(a.catalog,state.billingInterval);
  const price=offer?offer.price:null;
  const free=a.plans?.free,premium=a.plans?.premium;
  const localPanel=`<section class="usage-panel account-local-ai" aria-labelledby="local-ai-title">
    <h3 id="local-ai-title">On-device AI</h3>
    <p id="local-ai-status" role="status" tabindex="-1"></p>
    <progress id="local-ai-progress" max="100" aria-label="On-device AI download" hidden></progress>
    <p id="local-ai-download-detail" hidden></p>
    <div class="account-local-actions">
      <button class="secondary-button" id="install-local" data-needs-internet type="button" hidden>Enable on-device AI</button>
      <button class="secondary-button" id="pause-local" type="button" hidden>Pause download</button>
    </div>
    <p>After a one-time 2.5 GB download, Talby answers short questions on this computer.</p>
  </section>`;
  const error='<p id="account-error" class="inline-error" role="alert"></p>';
  const routePanel=routeModePanel(a);
  if(!a.configured){
    openModal('Intelligence',intelligenceBody(localPanel,'account-error'));
    bindFree();bindAccounts();bindLearned();bindEngine();renderUsage();renderSpeed();
  }else{
    const summary=a.signedIn?`<div class="account-summary"><span>${escapeHTML(a.email||'Your Talby account')}</span><b>${escapeHTML(u?.name||'Talby Free')}</b></div>`:'';
    const freeCloud=free?.cloudAvailable?`<li>Up to ${count(free.dailyRequests)} sponsored cloud requests per day, while shared capacity lasts</li>`:'';
    const premiumLimits=premium&&premium.cloudAvailable?`<li>Up to ${count(premium.periodRequests)} cloud requests per allowance period and ${count(premium.dailyRequests)} per day</li>`:'';
    const premiumPrice=price?`${escapeHTML(offer.perMonth)}<small> / month</small>`:a.signedIn?'Currently unavailable':'See price after sign-in';
    const intervalPick=offer?.hasYearly?`<div class="plan-interval" role="radiogroup" aria-label="Billing period">
        <button type="button" role="radio" class="plan-interval-option" data-interval="year" aria-checked="${offer.interval==='year'}">Yearly <span class="plan-save">Save ${offer.saving}%</span></button>
        <button type="button" role="radio" class="plan-interval-option" data-interval="month" aria-checked="${offer.interval==='month'}">Monthly</button>
      </div>`:'';
    const billed=offer?(offer.interval==='year'?`${escapeHTML(offer.price)} billed once a year. Renews yearly.`:'Renews monthly.'):'';
    const terms=price?`<p class="plan-fineprint">${billed} ${escapeHTML(offer.tax||'Taxes shown at checkout.')} ${testBilling?'Cancel at the end of the billing period.':'Manage your subscription from your account.'}</p>`:'';
    const premiumDetails=testBilling
      ?'<li>Try hosted Checkout and verify the subscription here</li><li>Manage test payments and cancellation</li>'
      :`<li>Everything in Free</li><li>Tolby, your scheduled agent: a morning brief, an evening wrap and watches on what matters</li><li>Cloud AI within your plan’s allowance</li><li>Deeper answers and research when you ask for them</li>${premiumLimits}`;
    const plans=!selling?'':`<div class="plan-grid">
      <article class="plan-card">${testBilling?'':'<span class="eyebrow">ON YOUR PC</span>'}<h3>Talby Free</h3><p class="plan-price">Free</p>
        <ul><li>Local voice, timers and quick actions</li><li>On-device AI without sign-in</li><li>Tolby’s “What did I miss?” whenever you ask</li>${freeCloud}</ul></article>
      <article class="plan-card premium">${testBilling?'':'<span class="eyebrow">TOLBY + CLOUD AI INCLUDED</span>'}<h3>${testBilling?'Talby Premium test':'Talby Premium'}</h3><p class="plan-price">${premiumPrice}</p>${intervalPick}
        <ul>${premiumDetails}</ul>${terms}</article>
      </div>`;
    const usage=u&&a.plans?.[u.plan]?.cloudAvailable!==false?`<div class="usage-panel"><b>${count(u.remaining)} of ${count(u.limit)} cloud requests left</b>
      <progress value="${Math.max(0,u.limit-u.remaining)}" max="${u.limit}" aria-label="Cloud requests used"></progress>
      <p>${count(u.dailyRemaining)} left today. Daily limit resets ${escapeHTML(localDate(u.dailyResetAt))}.${u.plan==='premium'?' Billing period resets '+escapeHTML(localDate(u.resetAt))+'.':''}</p>
      ${Number.isInteger(u.cloudBudgetUsedPercent)?`<p><strong>Cloud allowance used · ${u.cloudBudgetUsedPercent}%</strong></p><progress value="${u.cloudBudgetUsedPercent}" max="100" aria-label="Cloud allowance used"></progress>`:''}
      <p>Longer requests can use more of your cloud allowance. Local actions and on-device answers remain available.</p></div>`:'';
    const billingStatus=testBilling&&a.signedIn
      ?`<p class="dialog-copy">${a.catalog.available?'After Checkout, refresh your account to confirm the test subscription.':'The local Stripe test service is unavailable. Restart the billing preview, then refresh your account.'}</p>`
      :selling&&!testBilling&&a.catalog?.temporarilyUnavailable?'<p class="dialog-copy">Pricing is temporarily unavailable. Your account remains connected.</p>':'';
    const rights=a.signedIn?'<details class="account-rights"><summary>Your data</summary><p class="dialog-copy">Download a copy of what Talby’s service keeps about your account, or delete the account. Conversations and memory on this computer are managed separately in Settings.</p><div class="dialog-actions"><button class="secondary-button" id="export-account">Download my data</button><button class="text-button danger" id="delete-account">Delete account…</button></div></details>':'';
    const sessionActions=a.signedIn?'<button class="text-button" id="signout">Sign out</button><button class="secondary-button" id="refresh-account" data-needs-internet>Refresh</button>':
      `<button class="primary-button" id="signin" data-needs-internet ${a.signingIn?'disabled':''}>${a.signingIn?'Waiting for sign-in…':'Continue with Google'}</button>`;
    const subscription=a.signedIn&&u?.plan==='premium'&&(!testBilling||a.catalog.available)?`<button class="primary-button" id="manage-plan" data-needs-internet>${testBilling?'Manage test subscription':'Manage subscription'}</button>`:
      selling&&a.signedIn&&a.catalog?.available?`<button class="primary-button" id="upgrade-plan" data-needs-internet>${a.catalog.test?'Test checkout':'Get Premium'}</button>`:'';
    const intro=testBilling?'Stripe accepts test cards in this preview. No money moves, and AI stays on this PC.':'Local features stay free. Cloud AI sends request text to Talby’s service providers. Microphone audio stays on this computer.';
    openModal(testBilling?'Stripe billing preview':selling?'Account & plan':'AI & account',`<p class="dialog-copy">${intro}</p>
      ${summary}${routePanel}${plans}${usage}${billingStatus}${localPanel}${rights}${error}<div class="dialog-actions">${sessionActions}${subscription}</div>`);
  }
  renderAccountDownload(state);
  const panelError=$('account-error');
  bindRouteMode(panelError);
  const pickInterval=value=>{state.billingInterval=value;account();document.querySelector(`.plan-interval-option[data-interval="${value}"]`)?.focus();};
  for(const option of document.querySelectorAll('.plan-interval-option')){
    option.tabIndex=option.getAttribute('aria-checked')==='true'?0:-1;
    option.onclick=()=>pickInterval(option.dataset.interval);
    // Radio-group keys: arrows move the choice, as screen-reader users expect.
    option.onkeydown=event=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();pickInterval(option.dataset.interval==='year'?'month':'year');}};
  }
  for(const [id,action] of [['install-local','install-local'],['pause-local','pause-local'],['signin','signin'],['signout','signout'],['refresh-account','refresh'],['upgrade-plan',premiumOffer(state.account?.catalog,state.billingInterval)?.interval==='year'?'checkout-year':'checkout'],['manage-plan','manage'],['export-account','export'],['delete-account','delete']]){
    const button=$(id);if(!button)continue;
    button.onclick=async()=>{
      if(button.disabled)return;
      const downloadAction=action==='install-local'||action==='pause-local';
      const openingBilling=action==='checkout'||action==='checkout-year'||action==='manage';
      const label=button.textContent;
      if(!downloadAction)button.disabled=true;
      if(openingBilling)button.textContent='Opening Stripe…';
      setText(panelError,'');
      try{
        const result=await window.talby.account(action);
        if(action==='export'&&result?.saved)toast('Saved a copy of your account data.');
        if(action==='delete'&&result?.deleted)toast('Your Talby account was deleted. Local conversations are still on this PC.');
        if(openingBilling)toast(testBilling?'Stripe test page opened in your browser.':'Secure account page opened in your browser.');
        else if(ownsModal(button)&&!downloadAction&&action!=='export')account();
      }catch(error){if(ownsModal(button))setText(panelError,error.message);}
      finally{
        if(openingBilling)button.textContent=label;
        if(!downloadAction)button.disabled=false;
      }
    };
  }
}
function quickActions(){openModal('Quick actions',`<p class="dialog-copy">These commands work locally in the Windows app, without an AI account.</p><div class="action-grid">${[['timer','Focus for 25 minutes','Set a timer for 25 minutes'],['timer','Take a 5-minute break','Set a timer for 5 minutes'],['grid','Open Calculator','Open calculator'],['file','Open Notepad','Open notepad'],['compass','Open YouTube','Open YouTube'],['compass','Open Spotify','Open Spotify']].map(([i,label,command])=>`<button class="action-tile" data-command="${command}">${icon(i)}<span class="action-tile-text"><b>${label}</b>${command.toLowerCase()===label.toLowerCase()?'':`<small>“${command}”</small>`}</span></button>`).join('')}</div>`);wireCommands(modal);}
// Screen skills answer from a Talby chat reply rather than an action tool, so they are listed here for discovery.
async function xrayCopy(button,text){
  try{await navigator.clipboard.writeText(text);button.classList.remove('xr-pop');void button.offsetWidth;button.classList.add('xr-pop','xr-done');const old=button.dataset.t||button.textContent;button.dataset.t=old;button.textContent='Copied ✓';setTimeout(()=>{button.textContent=old;button.classList.remove('xr-done');},1200);}
  catch{toast('Select the text and press Ctrl+C.');}
}
const SCREEN_SKILLS=[
  {title:'Point at anything and ask',example:'What can I do with this?',permission:'Names what the mouse is on and the words to say. Read on this PC.'},
  {title:'Use what you point at',example:'Call this number',permission:'Also “email this address” or “show it on the map”. You press send or call.'},
  {title:'Change words where they stand',example:'Change Tuesday to Wednesday',permission:'Types only after the app confirms the exact words. “Undo that” puts them back.'},
  {title:'Fix the sentence you point at',example:'Fix this sentence',permission:'Rewritten by your own AI, right where it stands. “Undo that” puts it back.'},
  {title:'Tidy the text you selected',example:'Sort these lines',permission:'Also “number them” or “remove duplicates”. No AI; clipboard untouched.'},
  {title:'Read what you point at',example:'Translate this paragraph',permission:'Also “define this word” or “spell this word”. No selecting.'},
  {title:'Scroll to the words you want',example:'Scroll until you see pricing',permission:'Stops at the words and marks them, or says it reached the end.'},
  {title:'Screen X-ray',example:'X-ray my screen',permission:'Emails, links, numbers and errors as tap-to-copy chips. No AI.'},
  {title:'Ask about your screen',example:'Is there an error on my screen?',permission:'Reads only the front window; skips banks and passwords. Picture deleted at once.'},
  {title:'Copy it off the screen',example:'Copy the email address on my screen',permission:'Also links, numbers and codes. Nothing leaves this PC.'},
  {title:'Add up the numbers on screen',example:'Add up the numbers on my screen',permission:'Exact, and shows the numbers it used.'},
  {title:'Read the screen aloud',example:'Read the error on my screen aloud',permission:'Speaks the window’s words or just its error lines in your Windows voice.'},
  {title:'Did that work?',example:'Did that work?',permission:'Confirmed, failed with the reason, or not sure. Never guesses.'},
  {title:'Preview before running',example:'Rehearse opening Notepad and typing hello',permission:'Shows each step and what it touches; nothing runs until you say Go ahead.'},
  {title:'Private mode',example:'Go private',permission:'Stops screen memory and watching until you say Leave private mode.'}
];
function explore(){
  const keys=shortcutKeys();
  window.TalbyCommands.open({title:'Commands',intro:`${keys?`Press ${keys} or say`:'Say'} “Hey Talby”, then any of these in your own words.`,
    rows:window.TalbyCommands.sort([...(state.learned||[]),...(state.capabilities||[])],SCREEN_SKILLS),usual:state.moments?.says||[],openModal,escapeHTML,rank:window.TalbyFinder.rank,
    run:text=>{closeModal();stageCommand(text);}});
}
const chatTitle=chat=>chat.title?.trim()||'Untitled conversation';
const searchKey=text=>text.normalize('NFD').replace(/\p{M}/gu,'').trim().replace(/\s+/g,' ').toLowerCase();
async function navigateChat(id,origin){
  if(navigatingChat||!state)return;
  if(taskBusy()){toast('Finish or cancel your task before switching conversations.');return;}
  const results=ownsModal(origin)?$('dialog-history')||$('finder-list'):null;
  navigatingChat=true;
  try{
    await (id?window.talby.selectChat(id):window.talby.newChat());
    const closingResults=ownsModal(results);
    if(closingResults)closeModal();
    if(!modal.open&&(closingResults||document.activeElement===origin)&&!document.querySelector('#talby-onboarding[open]'))commandInput.focus();
  }catch(error){toast(error.message);}
  finally{navigatingChat=false;}
}
function markCurrent(button,selected){
  button.classList.toggle('active',selected);
  if(selected)button.setAttribute('aria-current','true');else button.removeAttribute('aria-current');
}
function renderHistory(next){
  const list=$('history-list'),key=JSON.stringify([next.active,next.chats.map(chat=>[chat.id,chat.title])]);
  list.querySelector('.history-loading')?.remove();
  if(lastHistory!==key){
    lastHistory=key;
    const ids=new Set(next.chats.map(chat=>chat.id));
    for(const [id,row] of historyRows)if(!ids.has(id)){row.remove();historyRows.delete(id);}
    let cursor=list.firstElementChild;
    for(const chat of next.chats){
      let button=historyRows.get(chat.id);
      if(!button){
        button=document.createElement('button');button.type='button';button.className='history-item';
        button.innerHTML=icon('history')+'<span></span>';
        button.onclick=()=>navigateChat(chat.id,button);
        historyRows.set(chat.id,button);
      }
      const title=chatTitle(chat);setText(button.lastElementChild,title);button.lastElementChild.dir='auto';button.title=title;
      markCurrent(button,chat.id===next.active);
      if(button===cursor)cursor=cursor.nextElementSibling;else list.insertBefore(button,cursor);
    }
    if(!next.chats.length&&!list.firstElementChild){const empty=document.createElement('p');empty.className='history-empty';empty.textContent='No conversations yet.';list.append(empty);}
    else if(next.chats.length)list.querySelector('.history-empty')?.remove();
  }
  if(ownsModal($('dialog-history')))renderHistoryResults();
  if(ownsModal($('finder-list')))renderFinder();
}
function history(search=false){
  if(search){finder();return;}
  openModal('Your conversations',`<p class="dialog-copy" id="history-result-count" role="status"></p><div id="dialog-history" class="history-results"></div>${window.talby?.workflows?'<div class="dialog-actions"><button class="secondary-button" id="workflow-history">Workflow history</button></div>':''}`);
  if($('workflow-history'))$('workflow-history').onclick=showWorkflows;
  $('dialog-history').onkeydown=event=>{
    const items=[...$('dialog-history').querySelectorAll('button')];
    const index=items.indexOf(event.target);
    if(index<0||event.altKey||event.ctrlKey||event.metaKey||event.isComposing)return;
    const target={ArrowUp:items[index-1],ArrowDown:items[index+1],Home:items[0],End:items.at(-1)}[event.key];
    if(target){event.preventDefault();target.focus();}
  };
  renderHistoryResults();
}
async function showWorkflows(){
  openModal('Workflow history',`<p class="dialog-copy">Saved checkpoints for this conversation. Remaining steps get fresh permission checks.</p>
    <div id="workflow-history-list" class="state-line" aria-busy="true">Loading checkpoints…</div><p id="workflow-history-error" class="inline-error" role="alert"></p>`);
  const host=$('workflow-history-list'),error=$('workflow-history-error');
  async function refresh(action='history'){
    try{
      const {items,canPause,pausing}=await window.talby.workflows(action);
      if(!ownsModal(host))return;
      host.setAttribute('aria-busy','false');host.classList.remove('state-line');
      host.innerHTML=items.length?`<ul class="dialog-list">${items.map(item=>{
        const status=item.status==='completed'?'Completed':item.status==='unconfirmed'?'Check step '+item.active+' before retrying':item.canResume?'Checkpoint saved':'Fresh targets required to continue';
        return `<li><strong>${escapeHTML(status)}</strong><br><span class="dialog-copy">${item.completed} of ${item.total} steps complete · ${escapeHTML(new Date(item.updatedAt).toLocaleString())}</span><br><span class="dialog-copy">${escapeHTML(item.steps.join(' → '))}</span></li>`;
      }).join('')}</ul>`:'<p class="dialog-copy">Multi-step actions appear here once Talby starts them.</p>';
      host.insertAdjacentHTML('beforeend',`<div class="dialog-actions">
        <button class="text-button" id="workflow-back">Back to conversations</button>
        ${items.length?'<button class="text-button" id="workflow-forget">Clear workflow history</button>':''}
        ${canPause?`<button class="secondary-button" id="workflow-pause" ${pausing?'disabled':''}>${pausing?'Pausing after this step…':'Pause after this step'}</button>`:''}
        ${items[0]?.canResume&&!taskBusy()?'<button class="primary-button" id="workflow-resume">Resume workflow</button>':''}
      </div>`);
      $('workflow-back').onclick=()=>history();
      if($('workflow-forget'))$('workflow-forget').onclick=event=>{event.currentTarget.disabled=true;refresh('forget');};
      if($('workflow-pause'))$('workflow-pause').onclick=async event=>{
        event.currentTarget.disabled=true;
        try{await window.talby.workflows('pause');await refresh();}
        catch(problem){if(ownsModal(host))setText(error,problem.message);}
      };
      if($('workflow-resume'))$('workflow-resume').onclick=()=>{closeModal();send('Resume workflow');};
    }catch(problem){
      if(!ownsModal(host))return;
      host.setAttribute('aria-busy','false');
      if(action==='history'){host.classList.add('state-line');host.textContent=problem.message||'Checkpoints couldn’t be loaded.';const retry=document.createElement('button');retry.type='button';retry.className='text-button';retry.textContent='Try again';retry.onclick=()=>{setText(error,'');host.textContent='Loading checkpoints…';host.setAttribute('aria-busy','true');refresh();};host.append(' ',retry);}
      else setText(error,problem.message);
      if($('workflow-forget'))$('workflow-forget').disabled=false;
    }
  }
  await refresh();
}
// Everything the calm window keeps out of sight, one search away. Each entry opens the same screen its old button
// did. `say` is the request that does the same by voice, and is only given where Talby really understands it
// (tests/finder.test.cjs asks the intent parser about every one).
const PLACES=[
  {label:'Settings',words:'settings preferences options',icon:'settings',say:'Open settings',run:()=>settingsModal()},
  {label:'What I know',words:'what i know memory remember preferences personal about me',icon:'memory',run:()=>window.TalbyPersonal?.open()},
  {label:'All conversations',words:'history conversations chats past',icon:'history',run:()=>history(false)},
  {label:'All commands',words:'commands explore help what can you do',icon:'compass',say:'What can you do?',run:()=>explore()},
  {label:'Beginner’s guide',words:'guide tutorial learn how to beginner start help tour',icon:'compass',say:'Open the guide',run:()=>window.TalbyGuide.open()},
  {label:'Timers',words:'timer alarm countdown',icon:'timer',say:'Show my timers',run:()=>timers()},
  {label:'Calendar',words:'calendar events schedule agenda meetings',icon:'calendar',say:'What’s on my calendar today?',run:()=>$('calendar-tool').click()},
  {label:'Attach a file',words:'file files attach upload document read',icon:'file',say:'Read a file',run:()=>attachFile()},
  {label:'New conversation',words:'new chat start fresh clear',icon:'plus',run:()=>$('new-chat').click()},
  {label:'Quick actions',words:'quick actions apps shortcuts',icon:'grid',run:()=>quickActions()},
  {label:'Create a PDF report',words:'pdf report document',icon:'file',say:'Create a PDF report',run:()=>send('Create a PDF report')},
  {label:'Export this conversation',words:'export save share download conversation',icon:'share',say:'Export conversation',run:()=>$('export').click()},
  {label:'Extensions and permissions',words:'extensions permissions browser access chrome folders',icon:'shell',run:()=>window.TalbyExtensions?.open()},
  {label:'AI and account',words:'account ai model openrouter sign in cloud provider plan premium',icon:'panel',run:()=>account()},
  {label:'Intelligence and usage',words:'intelligence usage speed privacy local cloud',icon:'compass',run:()=>openIntelligence()},
  {label:'About Talby',words:'about version updates feedback help bug problem contact',icon:'shell',run:()=>openAbout()},
  {label:'Focus mode',words:'focus distraction calm hide zen',icon:'panel',run:()=>toggleFocus()},
];
// Settings by what bothers you ("text too small", "doesn't hear me"), not only by what we named them. Each opens
// the right page with the right control under your fingers.
const SETTINGS=[
  ['Text size','text size font bigger larger smaller small tiny read zoom letters','display','textSize'],
  ['Appearance','dark light night mode theme colour color bright white black','display','appearance'],
  ['Contrast','contrast hard see readable accessibility vision','display','contrast'],
  ['Window surfaces','transparent translucent glass blur opaque see through','display','surfaces'],
  ['Turtle reactions','turtle mascot animation still','display','mascot'],
  ['Microphone','microphone mic input hear hears hearing headset wrong device listening','settings','microphone'],
  ['Motion','motion animation animations stop dizzy reduce still slow','settings','motion-mode'],
  ['Hey Talby wake word','wake word hey talby hands free name listen always','settings','wake-word'],
  ['Wake sensitivity','wake sensitivity wakes itself accident false loud quiet','settings','wake-sensitivity'],
  ['Follow-up listening','follow up followup keep listening after conversation','settings','followup-listening'],
  ['Speech language','speech language accent english understand','settings','language'],
  ['Dictation','dictation dictate typing type write words names spelling','settings','dictation-enabled'],
  ['Spoken answers','voice volume quiet loud speed fast slow faster slower talk talks talking read aloud sound sample','settings','speech-settings'],
].map(([label,words,page,id])=>({label,words,icon:'settings',kind:'setting',run:()=>openSetting(page,id)}));
function openSetting(page,id){
  if(page==='display')window.TalbyPresentation.open(state.settings);else settingsModal();
  const control=page==='display'?document.querySelector(`#presentation-form [name="${id}"]`):$(id);if(!control)return;
  const field=control.closest('.field,.dictation-settings')||control;
  field.classList.add('setting-found');field.scrollIntoView({block:'center'});
  if(control.matches('select,input,button')&&!control.disabled)control.focus({preventScroll:true});
}
// Requests that only look something up or open one thing run at once; anything with details to change is written
// into the message box first, so nobody's reminder says "drink water" by accident.
const RUN_NOW=new Set(['timer-list','calendar','briefing','now-playing','notes','show-desktop','start-menu','recycle-bin','folder-connections','screen-text']);
function commandEntries(){
  return [...(state.capabilities||[]),...SCREEN_SKILLS].map(item=>{
    const now=RUN_NOW.has(item.id);
    return {label:item.title,words:(item.id||'').replace(/-/g,' '),icon:'mic',say:item.example,kind:'command',now,run:()=>now?send(item.example):stageCommand(item.example)};
  });
}
let finderRows=[],finderAt=0,finderAnswer=null,finderAsked=0,finderCommands=[];
function finder(){
  finderAnswer=null;finderAt=0;finderCommands=commandEntries();
  openModal('Search Talby',`<div class="finder-box">${icon('search')}<input type="text" id="finder-input" role="combobox" aria-expanded="true" aria-controls="finder-list" aria-autocomplete="list" aria-label="Search Talby, or ask" placeholder="Find, open or ask" autocomplete="off" spellcheck="false" autofocus></div>
    <div id="finder-list" class="finder-list" role="listbox" aria-label="Results"></div>
    <div class="finder-foot"><p id="finder-say" class="finder-say"></p><p id="finder-hint" class="finder-hint" aria-hidden="true"></p></div><p id="finder-count" class="sr-only" role="status"></p>`);
  modal.dataset.view='finder';
  const input=$('finder-input');
  input.oninput=()=>{finderAt=0;finderAnswer=null;renderFinder();peekAnswer(input.value);};
  input.onkeydown=event=>{
    if(event.isComposing)return;
    const page=event.key==='PageDown'?5:event.key==='PageUp'?-5:0,step={ArrowDown:1,ArrowUp:-1}[event.key]||page;
    if(step&&finderRows.length){event.preventDefault();const last=finderRows.length-1;selectFinder(page?Math.max(0,Math.min(last,finderAt+step)):(finderAt+step+last+1)%(last+1),true);}
    else if(event.key==='Enter'&&!event.repeat){event.preventDefault();runFinder(finderAt);}
    else if(event.key==='Escape'&&input.value){event.preventDefault();event.stopPropagation();input.value='';input.oninput();}
  };
  renderFinder(true);
}
// Sums, units, dates and world clocks answer while you type, on this PC. A late reply to older words is dropped.
async function peekAnswer(text){
  const turn=++finderAsked;
  if(!window.talby.peek||text.trim().length<3)return;
  try{const found=await window.talby.peek(text);if(turn!==finderAsked||!ownsModal($('finder-list'))||!found?.result)return;finderAnswer=found.result;if(finderAt)finderAt++;renderFinder();}catch{}
}
function renderFinder(fresh=false){
  const host=$('finder-list'),raw=$('finder-input').value.trim(),find=window.TalbyFinder,groups=[];
  const chatEntry=chat=>({label:chatTitle(chat),icon:'history',kind:'chat',id:chat.id,current:chat.id===state.active,run:()=>navigateChat(chat.id,$('finder-input'))});
  if(!raw){
    const usual=(state.moments?.says||[]).slice(0,3).map(item=>({label:item.say,icon:'mic',say:item.say,kind:'command',now:true,run:()=>send(item.say)}));
    if(usual.length)groups.push(['Your usual',usual]);
    const recent=state.chats.filter(chat=>chat.id!==state.active).slice(0,3).map(chatEntry);
    if(recent.length)groups.push(['Pick up again',recent]);
    groups.push(['Yours',PLACES.slice(0,5)],['Do',PLACES.slice(5,12)],['More',PLACES.slice(12)]);
  }else{
    if(finderAnswer)groups.push(['Answer',[{label:finderAnswer,icon:'check',kind:'answer',run:async()=>{try{await navigator.clipboard.writeText(finderAnswer);const chip=$('intelligence-chip');chip.classList.add('is-copied');setText($('toast-announcement'),'Answer copied.');setTimeout(()=>chip.classList.remove('is-copied'),1600);}catch{toast('The answer couldn’t be copied.');}}}]]);
    const chats=find.rank(raw,state.chats.map(chatEntry),4),places=find.rank(raw,PLACES,4),settings=find.rank(raw,SETTINGS,3),commands=find.rank(raw,finderCommands,5);
    // A place and a command that say the same thing are one result, not two.
    const said=new Set(places.map(item=>item.say).filter(Boolean));
    const sections=[['Go to',places],['Settings',settings],['Ask Talby to',commands.filter(item=>!said.has(item.say))],['Conversations',chats]].filter(([,items])=>items.length);
    // An old conversation that happens to be called "Timer" never pushes the timers themselves down.
    const best=items=>Math.min(items===chats?20:Infinity,Math.max(...items.map(item=>find.score(find.fold(raw),item))));
    groups.push(...sections.sort((a,b)=>best(b[1])-best(a[1])));
    if(raw.length>2)groups.push([sections.length||finderAnswer?'Or':'',[{label:`Ask Talby: “${raw}”`,icon:'send',kind:'ask',say:raw,run:()=>send(raw)}]]);
  }
  const key=JSON.stringify([raw,state.active,groups.map(([title,items])=>[title,items.map(item=>item.label)])]);
  if(host.dataset.key===key)return;host.dataset.key=key;
  finderRows=groups.flatMap(([,items])=>items);finderAt=Math.min(finderAt,Math.max(0,finderRows.length-1));
  let index=0;
  host.innerHTML=groups.map(([title,items],group)=>`<div class="finder-group" role="group" ${title?`aria-labelledby="finder-group-${group}"`:'aria-label="Ask"'}>${title?`<p class="finder-title" id="finder-group-${group}" role="presentation">${escapeHTML(title)}</p>`:''}${items.map(item=>`<button type="button" class="finder-row" role="option" tabindex="-1" id="finder-row-${index}" data-index="${index++}" data-kind="${item.kind||'place'}" aria-selected="false" dir="auto"><span class="finder-icon">${icon(item.icon)}</span><span class="finder-label">${raw&&!['ask','answer'].includes(item.kind)?find.marks(item.label,raw).map(([text,hit])=>hit?`<mark>${escapeHTML(text)}</mark>`:escapeHTML(text)).join(''):escapeHTML(item.label)}</span>${item.current?'<span class="finder-now">Open now</span>':''}</button>`).join('')}</div>`).join('')||'<p class="finder-empty">One more letter and Talby can look, or you can ask.</p>';
  for(const row of host.querySelectorAll('.finder-row')){
    row.onclick=()=>runFinder(Number(row.dataset.index));
    row.onpointermove=()=>{if(finderAt!==Number(row.dataset.index))selectFinder(Number(row.dataset.index));};
    row.onpointerdown=event=>event.preventDefault();
  }
  setText($('finder-count'),raw?finderRows.length===1?'1 result':finderRows.length+' results':'');
  selectFinder(finderAt,!fresh);if(fresh)host.scrollTop=0;
}
function selectFinder(index,scroll=false){
  const host=$('finder-list'),item=finderRows[index];finderAt=index;
  host.querySelector('[aria-selected="true"]')?.setAttribute('aria-selected','false');
  const row=$('finder-row-'+index),input=$('finder-input'),line=$('finder-say');
  if(!row||!item){input.removeAttribute('aria-activedescendant');line.replaceChildren();setText($('finder-hint'),'');return;}
  row.setAttribute('aria-selected','true');input.setAttribute('aria-activedescendant',row.id);
  if(scroll){if(index)row.scrollIntoView({block:'nearest'});else host.scrollTop=0;}
  setText($('finder-hint'),'Enter to '+({chat:'open',setting:'change',answer:'copy',ask:'ask',command:item.now?'do it':'write it'}[item.kind]||'open'));
  const say=item.kind==='ask'?'':item.say||'';
  if(line.dataset.say===say)return;line.dataset.say=say;
  line.innerHTML=say?`<span class="finder-wave" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span>Next time, say <b dir="auto">“${escapeHTML(say.replace(/[.]$/,''))}”</b></span>`:'';
  if(say)row.setAttribute('aria-describedby','finder-say');
}
function runFinder(index){
  const item=finderRows[index];if(!item)return;
  if(item.kind==='chat'){item.run();return;}
  closeModal();item.run();
}
function renderHistoryResults(){
  const host=$('dialog-history'),matches=state.chats;
  const key=JSON.stringify([state.active,matches.map(chat=>[chat.id,chat.title])]);
  if(host.dataset.results===key)return;
  const previousId=document.activeElement?.dataset.chatId;
  host.dataset.results=key;host.replaceChildren();
  setText($('history-result-count'),matches.length?(matches.length===1?'1 conversation':matches.length+' conversations')+'.':'No conversations yet.');
  for(const chat of matches){
    const button=document.createElement('button');button.type='button';button.className='action-tile';
    button.dataset.chatId=chat.id;button.textContent=chatTitle(chat);button.dir='auto';
    button.title=button.textContent;
    markCurrent(button,chat.id===state.active);
    button.onclick=()=>navigateChat(chat.id,button);host.append(button);
  }
  if(previousId)([...host.children].find(button=>button.dataset.chatId===previousId)||$('modal-title')).focus({preventScroll:true});
}
function updateCalendar(){
  const date=new Date();
  setText(document.querySelector('.calendar-icon small'),calendarMonth.format(date).toLocaleUpperCase());
  setText(document.querySelector('.calendar-icon b'),date.getDate());
}
function timerRemaining(timer,now=Date.now()){return Math.max(0,timer.paused?timer.remainingMs:timer.due-now);}
function formatCountdown(ms){
  const seconds=Math.ceil(ms/1000),hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60),remainder=String(seconds%60).padStart(2,'0');
  const minutesAndSeconds=String(minutes).padStart(2,'0')+':'+remainder;
  return hours?hours+':'+minutesAndSeconds:minutesAndSeconds;
}
function timerLabel(timer){
  if(timer.reminder&&timer.label)return timer.label;
  if(timer.seconds%3600===0)return timer.seconds/3600+'-hour timer';
  if(timer.seconds%60===0)return timer.seconds/60+'-minute timer';
  return timer.seconds+'-second timer';
}
function timers(){
  openModal('Timers & reminders',`<p class="dialog-copy">Timers continue while Talby is running in the background. Missed timers are reported when you reopen Talby.</p><p id="timer-empty" class="dialog-copy">No active timers or reminders.</p><p id="timer-status" class="sr-only" role="status"></p><p id="timer-error" class="inline-error" role="alert"></p><div id="timer-list"></div><div class="dialog-actions"><button class="primary-button" id="add-timer">New timer</button></div>`);
  renderTimers();
  $('add-timer').onclick=()=>{closeModal();stageCommand('Set a timer for 5 minutes');};
}
function renderTimers(timers=state.timers){
  const list=$('timer-list');if(!list)return;
  $('timer-empty').hidden=timers.length>0;
  const sorted=[...timers].sort((a,b)=>Number(a.paused||false)-Number(b.paused||false)||(a.paused?a.remainingMs-b.remainingMs:a.due-b.due));
  const existing=[...list.children],byId=new Map(existing.map(row=>[row.dataset.id,row]));
  const active=document.activeElement,focusedRow=active?.closest('.timer-row'),focusedIndex=existing.indexOf(focusedRow);
  let cursor=list.firstElementChild;
  const now=Date.now();
  for(const timer of sorted){
    let row=byId.get(timer.id);
    if(row)byId.delete(timer.id);
    else{
      row=document.createElement('div');row.className='timer-row';row.dataset.id=timer.id;
      row.innerHTML='<div class="timer-copy"><strong role="timer"></strong><span class="timer-name" dir="auto"></span><span class="timer-paused" hidden>Paused</span></div><div class="timer-controls"><button type="button" class="secondary-button" data-action="toggle"></button><button type="button" class="text-button" data-action="cancel">Cancel</button></div>';
      for(const button of row.querySelectorAll('button'))button.onclick=()=>controlTimerRow(row,button);
    }
    const label=timerLabel(timer),toggle=row.querySelector('[data-action="toggle"]');
    setText(row.querySelector('strong'),formatCountdown(timerRemaining(timer,now)));
    setText(row.querySelector('.timer-name'),label);
    row.querySelector('.timer-paused').hidden=!timer.paused;
    setText(toggle,timer.paused?'Resume':'Pause');
    toggle.setAttribute('aria-label',(timer.paused?'Resume ':'Pause ')+label);
    row.querySelector('[data-action="cancel"]').setAttribute('aria-label','Cancel '+label);
    if(row===cursor)cursor=cursor.nextElementSibling;else list.insertBefore(row,cursor);
  }
  for(const row of byId.values())row.remove();
  if(focusedIndex>=0&&!focusedRow.isConnected)(list.children[Math.min(focusedIndex,list.children.length-1)]?.querySelector('button:not(:disabled)')||$('add-timer')).focus({preventScroll:true});
}
async function controlTimerRow(row,button){
  const timer=state.timers.find(item=>item.id===row.dataset.id),list=$('timer-list');
  if(!timer||row.dataset.pending)return;
  const action=button.dataset.action==='toggle'?(timer.paused?'resume':'pause'):'cancel';
  const originalTimers=state.timers,controls=[...row.querySelectorAll('button')];
  const index=[...list.children].indexOf(row),hadFocus=document.activeElement===button;
  row.dataset.pending='true';row.setAttribute('aria-busy','true');
  for(const control of controls)control.disabled=true;
  setText($('timer-error'),'');
  try{
    const result=await window.talby.timerControl({id:timer.id,action});
    if(!ownsModal(list))return;
    renderTimers(state.timers===originalTimers&&Array.isArray(result?.timers)?result.timers:state.timers);
    setText($('timer-status'),timerLabel(timer)+({pause:' paused.',resume:' resumed.',cancel:' cancelled.'})[action]);
  }catch(error){if(ownsModal(list))setText($('timer-error'),error.message);}
  finally{
    delete row.dataset.pending;row.removeAttribute('aria-busy');
    for(const control of controls)control.disabled=false;
    if(hadFocus&&ownsModal(list)&&(document.activeElement===document.body||document.activeElement===button)){
      (button.isConnected?button:list.children[Math.min(index,list.children.length-1)]?.querySelector('button:not(:disabled)')||$('add-timer')).focus({preventScroll:true});
    }
  }
}

function wireCommands(root=document){root.querySelectorAll('[data-command]').forEach(b=>b.onclick=()=>send(b.dataset.command));}
$('command-form').onsubmit=e=>{e.preventDefault();send(commandInput.value,true);};
commandInput.addEventListener('input',updateComposer);
thread.addEventListener('scroll',updateLatest,{passive:true});
jumpLatest.onclick=()=>{thread.scrollTop=thread.scrollHeight;updateLatest();thread.focus({preventScroll:true});};
$('intro-prompt').onclick=explore;for(const say of document.querySelectorAll('.welcome-say'))say.onclick=()=>stageCommand(say.dataset.say);$('new-chat').onclick=event=>navigateChat(null,event.currentTarget);$('search').onclick=()=>history(true);$('history').onclick=()=>history(false);$('apps').onclick=quickActions;$('explore').onclick=explore;$('timer-tool').onclick=timers;$('report-tool').onclick=()=>send('Create a PDF report');
// Your own requests first, then what Talby learned from you, then the examples.
window.TalbyGhost?.attach(commandInput,()=>[
  ...(state?.messages||[]).filter(m=>m.role==='user').map(m=>m.content??m.text).reverse(),
  ...(state?.learned||[]).map(row=>row.example),...(state?.moments?.says||[]).map(item=>item.say),
  ...(state?.capabilities||[]).map(row=>row.example),...SCREEN_SKILLS.map(row=>row.example)]);
// ↑ in an empty box brings back what you asked, ↓ walks forward again (CAT-A462).
let recalled=-1;
commandInput.addEventListener('input',event=>{if(event.isTrusted)recalled=-1;});
commandInput.addEventListener('keydown',event=>{
  if((event.key!=='ArrowUp'&&event.key!=='ArrowDown')||event.defaultPrevented||event.isComposing||event.shiftKey||event.ctrlKey||event.metaKey||event.altKey)return;
  const past=[...new Set((state?.messages||[]).filter(m=>m.role==='user').map(m=>m.content??m.text).reverse())];
  if(commandInput.value&&commandInput.value!==past[recalled])return;
  const next=event.key==='ArrowUp'?Math.min(recalled+1,past.length-1):recalled-1;
  if(!past.length||(recalled<0&&next<0))return;
  event.preventDefault();recalled=Math.max(next,-1);
  commandInput.value=recalled<0?'':past[recalled];commandInput.dispatchEvent(new Event('input',{bubbles:true}));
  commandInput.setSelectionRange(commandInput.value.length,commandInput.value.length);
});
for(const id of ['settings-button','mic-status'])$(id).onclick=settingsModal;
$('guide-open').onclick=()=>window.TalbyGuide.open();
$('provider-button').onclick=account;// An answer shown before Enter can be taken straight away: click it, or Ctrl+C with nothing selected (CAT-A461).
async function copyAnswer(){try{await navigator.clipboard.writeText($('privacy-line').textContent);const chip=$('intelligence-chip');chip.classList.add('is-copied');setText($('toast-announcement'),'Answer copied.');setTimeout(()=>chip.classList.remove('is-copied'),1600);}catch{toast('The answer couldn’t be copied.');}}
commandInput.addEventListener('keydown',(e)=>{if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key.toLowerCase()==='c'&&commandInput.selectionStart===commandInput.selectionEnd&&$('intelligence-chip')?.dataset.place==='answer'){e.preventDefault();copyAnswer();}});
if($('intelligence-chip'))$('intelligence-chip').onclick=()=>$('intelligence-chip').dataset.place==='answer'?copyAnswer():openIntelligence();$('memory-button').onclick=()=>window.TalbyPersonal.open();$('extensions-button').onclick=()=>window.TalbyExtensions.open();
window.TalbyProfile?.use({openCloud:()=>openIntelligence(),
  // Ask the provider for its own count, so the bar is exact and not a tally kept here.
  freshCloud:async()=>(await window.talby.freeAI('refresh'))?.freeCloud,items:()=>[
  {label:'What Talby knows about you',run:()=>window.TalbyPersonal.open()},
  {label:'Settings',keys:'Ctrl ,',run:()=>settingsModal()},
  {label:'Beginner’s guide',run:()=>window.TalbyGuide.open()},
  {label:'Keyboard shortcuts',run:()=>openShortcuts()},
  {label:'What left my PC today',run:()=>window.talby.command('What left my PC today?')},
  ...(state?.account?.configured?[{label:state.account.signedIn?'Your account':'Sign in',run:()=>account()}]:[]),
  {label:'Send feedback',run:()=>openFeedback()},
  {label:'About Talby',run:()=>openAbout()},
]});
function openShortcuts(){
  const talk=shortcutKeys();
  const rows=[...(talk?[[talk,'Talk to Talby']]:[]),['Ctrl K','Search everything'],['Ctrl N','New conversation'],['Ctrl ,','Settings'],['Ctrl .','Focus mode'],['↑','Your earlier requests'],['Esc','Stop what Talby is doing']];
  openModal('Keyboard shortcuts',`<dl class="shortcut-list">${rows.map(([keys,what])=>`<div><dt><kbd>${escapeHTML(keys)}</kbd></dt><dd>${escapeHTML(what)}</dd></div>`).join('')}</dl>`);
}
const fileButtons=[$('attach'),$('file-tool')];
async function attachFile(){
  if(fileButtons[0].disabled)return;
  for(const button of fileButtons)button.disabled=true;
  try{await act(()=>window.talby.attach());}
  finally{for(const button of fileButtons)button.disabled=false;}
}
for(const button of fileButtons)button.onclick=attachFile;
// Drag a file onto Talby to have it read, as in other chat apps. Without this a dropped file would try to replace the window.
const carriesFile=event=>[...(event.dataTransfer?.types||[])].includes('Files');
let dragDepth=0;
const dropHint=on=>{dragDepth=on?dragDepth:0;document.body.classList.toggle('dropping',on);};
document.addEventListener('dragenter',event=>{if(!carriesFile(event)||document.querySelector('dialog[open]'))return;dragDepth++;dropHint(true);});
document.addEventListener('dragleave',event=>{if(carriesFile(event)&&--dragDepth<=0)dropHint(false);});
document.addEventListener('dragover',event=>{if(carriesFile(event)){event.preventDefault();event.dataTransfer.dropEffect='copy';}});
document.addEventListener('drop',async event=>{
  if(!carriesFile(event))return;event.preventDefault();dropHint(false);
  const file=event.dataTransfer.files[0];if(!file||document.querySelector('dialog[open]')||!window.talby.attachDropped||fileButtons[0].disabled)return;
  for(const button of fileButtons)button.disabled=true;
  try{await act(()=>window.talby.attachDropped(file));}
  finally{for(const button of fileButtons)button.disabled=false;}
});
for(const id of ['mic','voice-invitation'])$(id).onclick=()=>{
  if(state?.voice?.preview)return showVoiceReview();
  // One tap turns voice on right here. Settings only opens when there is something to fix.
  if(state?.settings?.voiceEnabled===false)return state.native?act(()=>window.talby.audio(true)):settingsModal();
  return act(()=>state?.voice?.phase==='capturing'?window.talby.voiceStop():window.talby.activate());
};
$('calendar-tool').onclick=()=>{
  openModal('Calendar',`<p class="dialog-copy">Open Google Calendar in your browser. Your calendar is managed there.</p><div class="dialog-actions"><button class="primary-button" id="open-calendar" data-needs-internet>Open Google Calendar</button></div>`);
  $('open-calendar').onclick=()=>send('Open calendar');
};
let exporting=false;
$('export').onclick=async event=>{
  if(exporting)return;
  const button=event.currentTarget;exporting=true;button.disabled=true;
  try{const result=await act(()=>window.talby.export());if(result?.saved)toast('Conversation exported.');}
  finally{exporting=false;button.disabled=!state?.messages.length;}
};
$('cancel-task').onclick=()=>act(()=>window.talby.cancel());
$('retry').onclick=()=>stageCommand(lastCommand);$('close-modal').onclick=closeModal;
function onBackdrop(event){
  if(event.target!==modal)return false;
  const rect=modal.getBoundingClientRect();
  return event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom;
}
modal.addEventListener('pointerdown',event=>{backdropPressed=onBackdrop(event);});
modal.addEventListener('click',event=>{if(backdropPressed&&onBackdrop(event))closeModal();backdropPressed=false;});
modal.addEventListener('close',()=>{
  backdropPressed=false;
  if(modal.open)return;
  cancelMicrophoneTest();
  const target=modalReturnFocus,active=document.activeElement;
  modalReturnFocus=null;
  if(active===document.body||modal.contains(active)||!active?.getClientRects().length)(target?.getClientRects().length?target:commandInput).focus();
});
function setSidebarCollapsed(collapsed){
  document.body.classList.toggle('sidebar-collapsed',collapsed);
  $('restore-sidebar').hidden=!collapsed;
  $('collapse-sidebar').setAttribute('aria-expanded',String(!collapsed));
  $('restore-sidebar').setAttribute('aria-expanded',String(!collapsed));
  $(collapsed?'restore-sidebar':'collapse-sidebar').focus();
}
$('collapse-sidebar').setAttribute('aria-expanded','true');
$('collapse-sidebar').onclick=()=>setSidebarCollapsed(true);$('restore-sidebar').onclick=()=>setSidebarCollapsed(false);
function updateLine(u){
  if(!u)return 'Updates are checked in the Windows app.';
  if(!u.enabled)return u.offReason||'Automatic updates are off.';
  const v=u.available?.version||u.ready?.version||'';
  return {checking:'Checking for updates…',current:'Talby is up to date.',available:`Version ${v} is available.`,
    downloading:`Downloading version ${v}… ${u.progress?.percent??0}%`,ready:`Version ${v} is ready. It installs when you quit Talby.`,
    installing:`Installing version ${v}…`,error:`Talby couldn't check for updates. ${u.error||''}`.trim(),idle:'Talby checks for updates a minute after it starts, then every few hours.'}[u.state]||'';
}
function renderUpdates(u){
  const box=$('about-updates');if(!box||!ownsModal(box))return;
  setText($('update-line'),updateLine(u));
  const on=!!u?.enabled;
  $('update-auto').closest('label').hidden=!on;$('update-auto').checked=u?.auto!==false;
  $('update-check').hidden=!on||['checking','downloading','installing'].includes(u.state);
  $('update-download').hidden=!on||u.state!=='available'||u.auto!==false;
  $('update-install').hidden=!on||u.state!=='ready';
}
function openAbout(){
  openModal('About Talby',`<div class="mascot about-turtle" data-state="success"></div><p class="dialog-copy">Talby is a voice and typed assistant for Windows. Timers, windows, files and voice recognition run on this PC, with no account needed. Cloud AI is optional.</p><p class="about-version">Version ${escapeHTML(state.version||'preview')}</p>
  <section class="about-updates" id="about-updates" aria-labelledby="about-updates-title"><h3 class="settings-section-title" id="about-updates-title">Updates</h3><p class="dialog-copy" id="update-line" role="status" aria-live="polite"></p>
  <label class="check-row" hidden><input type="checkbox" id="update-auto"> Download updates automatically</label>
  <div class="dialog-actions"><button class="secondary-button" id="update-check" data-needs-internet hidden>Check for updates</button><button class="secondary-button" id="update-download" data-needs-internet hidden>Download update</button><button class="primary-button" id="update-install" hidden>Restart and update</button></div></section>
  ${state.profile?`<section class="about-profile" aria-labelledby="about-profile-title"><h3 class="settings-section-title" id="about-profile-title">Your Talby data</h3>${state.profile.problem?`<p class="dialog-copy profile-problem" role="alert">Your chosen data folder isn't available, so Talby opened the standard one. Nothing was changed in your folder. Reconnect the drive, then restart Talby.</p>`:''}<p class="dialog-copy">Saved in <span class="profile-path">${escapeHTML(state.profile.current)}</span></p>${state.profile.canSwitch?'<div class="dialog-actions"><button class="secondary-button" id="open-profile">Change…</button></div>':''}</section>`:''}
  <section class="about-check" aria-labelledby="about-check-title"><h3 class="settings-section-title" id="about-check-title">Check Talby</h3><p class="dialog-copy" id="check-line" role="status" aria-live="polite">Something not working? Talby checks this PC in a second and tells you the one step that fixes it. Nothing leaves your PC.</p><ul class="check-list" id="check-list" hidden></ul><div class="dialog-actions"><button class="secondary-button" id="run-check">Run a check</button></div></section>
  <section class="about-feedback" aria-labelledby="about-feedback-title"><h3 class="settings-section-title" id="about-feedback-title">Feedback</h3><p class="dialog-copy">Tell us what worked and what didn't. You see everything before it goes anywhere.</p><div class="dialog-actions"><button class="secondary-button" id="open-feedback">Send feedback…</button></div></section>`);
  renderUpdates(state.updates);
  $('update-auto').onchange=e=>act(async()=>{renderUpdates(await window.talby.updates(e.target.checked?'auto-on':'auto-off'));});
  $('update-check').onclick=()=>act(async()=>{$('update-check').hidden=true;setText($('update-line'),'Checking for updates…');renderUpdates(await window.talby.updates('check'));});
  $('update-download').onclick=()=>act(async()=>{$('update-download').hidden=true;renderUpdates(await window.talby.updates('download'));});
  $('update-install').onclick=()=>act(async()=>{$('update-install').disabled=true;await window.talby.updates('install-now');});
  $('open-feedback').onclick=openFeedback;
  $('run-check').onclick=()=>runCheck();
  if($('open-profile'))$('open-profile').onclick=()=>openProfile(false);
}
let profileOffered=false;
function profileRow(p,label){
  const when=p.lastUsed?new Date(p.lastUsed).toLocaleString([], {dateStyle:'medium',timeStyle:'short'}):'';
  const chats=`${p.chats} conversation${p.chats===1?'':'s'}`;
  return `<label class="profile-option"><input type="radio" name="profile-choice" value="${escapeHTML(p.path)}"${p.current?' checked':''}><span><b>${escapeHTML(label||(p.current?'In use now':'Found on this PC'))}</b><span class="profile-meta">Last used ${escapeHTML(when)} · ${escapeHTML(chats)}</span><span class="profile-path">${escapeHTML(p.path)}</span></span></label>`;
}
async function openProfile(first){
  const view=await act(()=>window.talby.profile({action:'view'}));if(!view)return;
  const rows=[...(view.here?[view.here]:[]),...view.candidates];
  openModal(first?'Use your existing Talby data?':'Your Talby data',`<p class="dialog-copy">${first?'Talby found data from before. Choose which data this Talby should use. If you used a test or portable copy with its own folder, choose that folder.':'Choose which Talby data folder to use. Talby restarts to switch.'} Nothing is deleted. Talby backs up the chosen folder's settings first, and you can switch back any time in About.</p>
  <fieldset class="profile-options" id="profile-options"><legend class="sr-only">Talby data folders</legend>${rows.map(r=>profileRow(r)).join('')}</fieldset>
  <div class="dialog-actions profile-actions"><button class="secondary-button" id="profile-pick">Choose another folder…</button>${view.usingStandard?'':'<button class="text-button" id="profile-standard">Use the standard location</button>'}</div>
  <div class="dialog-actions"><button class="primary-button" id="profile-use" autofocus>${first?'Continue':'Use this data'}</button>${first?'<button class="secondary-button" id="profile-later">Not now</button>':''}</div>`);
  const selected=()=>document.querySelector('input[name="profile-choice"]:checked')?.value;
  const switchTo=async target=>{
    const here=rows.find(r=>r.current);
    if(!target||(here&&target===here.path)){await act(()=>window.talby.profile({action:'keep'}));closeModal();return;}
    $('profile-use').disabled=true;toast('Talby is restarting with that data…');
    const r=await act(()=>window.talby.profile({action:'use',path:target}));if(!r)$('profile-use').disabled=false;
  };
  $('profile-pick').onclick=async()=>{const r=await act(()=>window.talby.profile({action:'pick'}));const p=r?.picked;if(!p||!ownsModal($('profile-options')))return;
    if(!rows.some(x=>x.path===p.path)){rows.push(p);$('profile-options').insertAdjacentHTML('beforeend',profileRow(p,'Folder you chose'));}
    const radio=[...document.querySelectorAll('input[name="profile-choice"]')].find(x=>x.value===p.path);if(radio){radio.checked=true;radio.focus();}relabel();};
  const relabel=()=>{const here=rows.find(r=>r.current),pick=selected();setText($('profile-use'),!pick||(here&&pick===here.path)?(first?'Continue':'Keep this data'):'Use this data and restart');};
  $('profile-options').onchange=relabel;relabel();
  $('profile-use').onclick=()=>switchTo(selected());
  if($('profile-later'))$('profile-later').onclick=async()=>{await act(()=>window.talby.profile({action:'keep'}));closeModal();toast('You can change Talby’s data folder later in About.');};
  if($('profile-standard'))$('profile-standard').onclick=async()=>{$('profile-standard').disabled=true;toast('Talby is restarting with its standard data folder…');const r=await act(()=>window.talby.profile({action:'standard'}));if(!r)$('profile-standard').disabled=false;};
}
const CHECK_FIX_LABEL={'mic-privacy':'Open microphone privacy','sound-settings':'Open sound settings','storage-settings':'Open Storage Sense','network-settings':'Open network status','setup-ai':'Set up AI','restart':'Restart Talby'};
async function runCheck(){
  const button=$('run-check');if(!button)return;button.disabled=true;setText($('check-line'),'Checking…');
  const r=await act(()=>window.talby.selfCheck({action:'run'}));button.disabled=false;
  if(!r||!$('check-list'))return;
  setText($('check-line'),r.summary+'.');button.textContent='Check again';
  const list=$('check-list');list.hidden=false;
  list.innerHTML=r.items.map(i=>`<li class="check-item" data-status="${escapeHTML(i.status)}"><span class="check-dot" aria-hidden="true"></span><span><b>${escapeHTML(i.title)}</b><span class="check-detail">${escapeHTML(i.detail)}</span>${i.fix&&CHECK_FIX_LABEL[i.fix]&&i.status!=='ok'?`<button class="text-button check-fix" data-fix="${escapeHTML(i.fix)}">${escapeHTML(CHECK_FIX_LABEL[i.fix])}</button>`:''}</span><span class="sr-only">${escapeHTML({problem:'Problem',warning:'Worth a look',ok:'OK',info:'Note'}[i.status]||'')}</span></li>`).join('');
  for(const b of list.querySelectorAll('.check-fix'))b.onclick=()=>{const fix=b.dataset.fix;if(fix==='setup-ai'){openIntelligence();return;}act(()=>window.talby.selfCheck({action:'fix',fix}));};
}
async function openFeedback(){
  openModal('Send feedback',`<p class="dialog-copy">Write what happened or what you'd like. Talby doesn't send this by itself: you copy it, save it, or open your email with it.</p>
  <label class="field-label" for="feedback-message">Your message</label><textarea id="feedback-message" class="feedback-message" rows="5" maxlength="4000" autofocus placeholder="For example: I said “open Notepad” and nothing happened."></textarea>
  <label class="check-row"><input type="checkbox" id="feedback-details" checked> Include technical details (version, Windows, voice and on-device AI state). Never your conversations, memory, files or account.</label>
  <details class="feedback-preview"><summary>See exactly what will be shared</summary><pre id="feedback-text" tabindex="0"></pre></details>
  <div class="dialog-actions"><button class="primary-button" id="feedback-email" hidden>Open in email</button><button class="secondary-button" id="feedback-form" hidden>Open feedback form</button><button class="secondary-button" id="feedback-copy">Copy</button><button class="secondary-button" id="feedback-save">Save as file…</button></div>`);
  const value=()=>({message:$('feedback-message').value,includeDetails:$('feedback-details').checked});
  let timer=null;
  const refresh=async()=>{const r=await act(()=>window.talby.feedback({...value(),kind:'preview'}));if(!r||!ownsModal($('feedback-text')))return;$('feedback-text').textContent=r.text;$('feedback-email').hidden=!r.channels?.email;$('feedback-form').hidden=!r.channels?.form;};
  $('feedback-message').oninput=()=>{clearTimeout(timer);timer=setTimeout(refresh,300);};
  $('feedback-details').onchange=refresh;
  $('feedback-copy').onclick=()=>act(async()=>{await window.talby.feedback({...value(),kind:'copy'});toast('Feedback copied. Paste it wherever you like.');});
  $('feedback-save').onclick=()=>act(async()=>{const r=await window.talby.feedback({...value(),kind:'save'});if(r?.saved)toast('Feedback saved.');});
  $('feedback-email').onclick=()=>act(async()=>{await window.talby.feedback({...value(),kind:'email'});toast('Your email app is opening. The full report is also on your clipboard.');});
  $('feedback-form').onclick=()=>act(async()=>{await window.talby.feedback({...value(),kind:'form'});toast('The feedback form is opening. Paste the report from your clipboard.');});
  await refresh();
}
$('brand').onclick=openAbout;
// Focus mode: only the conversation and the message box. Remembered on this PC.
function toggleFocus(force){
  const on=typeof force==='boolean'?force:!document.body.classList.contains('focus-mode');
  document.body.classList.toggle('focus-mode',on);
  try{localStorage.setItem('talby-focus-mode',on?'1':'0');}catch{}
  toast(on?'Focus mode on. Press Ctrl+. to show everything again.':'Focus mode off.');
}
try{if(localStorage.getItem('talby-focus-mode')==='1')document.body.classList.add('focus-mode');}catch{}
document.addEventListener('visibilitychange',()=>{
  document.body.classList.toggle('page-hidden',document.hidden);
  if(!document.hidden){updateCalendar();updateLatest();if(ownsModal($('timer-list')))renderTimers();}
});
document.addEventListener('keydown',event=>{
  if(event.defaultPrevented||event.isComposing||event.repeat||document.querySelector('dialog[open]'))return;
  if(event.key==='Escape'&&taskBusy())act(()=>window.talby.cancel());
  // Just start typing: a letter pressed anywhere that isn't a control lands in the box (CAT-A462).
  if(event.key.length===1&&event.key!==' '&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.target.closest?.('input,textarea,select,button,a,summary,[contenteditable],[role=button],[role=listbox],[role=menu]'))commandInput.focus();
  if(state&&(event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&event.key.toLowerCase()==='k'){
    event.preventDefault();
    history(true);
  }
  if((event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&event.key==='.'){event.preventDefault();toggleFocus();}
  // The two shortcuts people bring from other chat apps.
  if((event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&event.key.toLowerCase()==='n'){event.preventDefault();$('new-chat').click();}
  if(state&&(event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&event.key===','){event.preventDefault();settingsModal();}
});
window.talby.subscribeLevel?.(level=>{
  window.TalbyMotion?.input(level);
  window.TalbyActionPanel?.level(level);
});
// Start-up, connection and offline states. Until the first snapshot the window says it is
// starting (nothing can be sent). If the app behind the window doesn't answer, a notice
// above the composer says so with Try again, instead of a toast that disappears.
// Offline: one calm line says what still works, and anything that needs the internet
// (marked data-needs-internet) is disabled with a reason instead of failing later.
let bootFailed=false;
const OFFLINE_TITLE='You’re offline. Connect to the internet to use this.';
function renderNotice(){
  const notice=$('app-notice');if(!notice)return;
  let text='',action=null,tone='';
  if(bootFailed){text='Talby’s window can’t reach the app running in the background.';action=['Try again',boot];tone='error';}
  else if(!navigator.onLine){text='You’re offline. Timers, windows, files, voice and on-device AI still work.';tone='offline';}
  else if(state?.tolby?.offer&&window.TalbyPip&&!(tolbySnoozed.get(state.tolby.offer.text)>Date.now())){const o=state.tolby.offer;text=(state.tolby.name||'Tolby')+': '+o.text;action=o.say?[o.say==='Pick up where I left off'?'Reopen':/^Open https:\/\//.test(o.say)?'Join':/settings$/i.test(o.say)?'Open':'Start',()=>window.talby.command(o.say)]:null;tone='tolby';}
  else if(state?.tolby?.quietUntil>Date.now()&&window.TalbyPip){const d=new Date(state.tolby.quietUntil);text=(state.tolby.name||'Tolby')+' is quiet until '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')+'. Nothing is lost; “What did I miss?” still shows everything.';action=['Talk again',()=>window.talby.command((state.tolby.name||'Tolby')+', you can talk again')];tone='tolby-quiet';}
  else if(state?.tolby?.focusUntil>Date.now()&&window.TalbyPip){const d=new Date(state.tolby.focusUntil);text='Focus session until '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')+'. '+(state.tolby.name||'Tolby')+' is holding its nudges and will say so afterwards if anything mattered.';tone='tolby-quiet';}
  else if(state?.screenMemory?.on){const n=state.screenMemory.count;text='Screen memory is on: '+n+(n===1?' moment':' moments')+', kept in memory only.';action=['Turn off',()=>window.talby.command('Turn off screen memory')];tone='privacy';}
  else if(pinHint){text='Pin Talby: right-click its taskbar icon, Pin to taskbar.';action=['Got it',endPinHint];tone='pin';}
  notice.hidden=!text;notice.dataset.tone=tone;if(tone==='tolby'||tone==='tolby-quiet')notice.dataset.pip=state.tolby.tone||'sand';else delete notice.dataset.pip;setText($('app-notice-text'),text);
  // Pip, Tolby's sandpiper, stands in for the dot while Tolby has something to say.
  let pip=$('app-notice-pip');
  if((tone==='tolby'||tone==='tolby-quiet')&&window.TalbyPip){const pstate=tone==='tolby-quiet'?'sleep':'found',pkey=pstate+':'+state.tolby.tone;if(!pip){pip=document.createElement('span');pip.id='app-notice-pip';pip.setAttribute('aria-hidden','true');notice.insertBefore(pip,notice.firstChild);}if(pip.dataset.key!==pkey){pip.dataset.key=pkey;pip.dataset.tone=state.tolby.tone;pip.innerHTML=window.TalbyPip.svg(pstate,state.tolby.tone);}}
  else if(pip)pip.remove();
  const button=$('app-notice-action');button.hidden=!action;
  if(action){setText(button,action[0]);button.onclick=action[1];}
  // “In 1 hour”: this offer steps aside (nothing is dismissed or learned) and comes back if it still applies.
  const later=$('app-notice-later');if(later){later.hidden=tone!=='tolby';if(tone==='tolby'){const key=state.tolby.offer.text;later.onclick=()=>{tolbySnoozed.set(key,Date.now()+3600000);setTimeout(renderNotice,3600000+500);renderNotice();};}}
  const second=$('app-notice-secondary');if(second){second.hidden=tone!=='tolby';if(tone==='tolby'){setText(second,'Not useful');second.onclick=()=>window.talby.command('Tolby, that wasn’t useful');}}
}
// Windows lets only a person pin an app, so Talby shows how, once, after it has first been useful. It checks for the
// real pin and never asks someone who has already done it.
let pinHint=false,pinAsked=false;
function endPinHint(){pinHint=false;try{localStorage.setItem('talby-pin-hint','done');}catch{}renderNotice();}
async function offerPin(next){
  if(pinAsked||next.install!=='installed'||!next.messages?.some(message=>message.role==='assistant'&&message.route)||typeof window.talby.taskbarPin!=='function')return;
  pinAsked=true;
  try{if(localStorage.getItem('talby-pin-hint')==='done')return;const {pinned}=await window.talby.taskbarPin();if(pinned!==false){if(pinned)endPinHint();return;}}catch{return;}
  pinHint=true;renderNotice();
}
addEventListener('focus',async()=>{if(!pinHint)return;try{const {pinned}=await window.talby.taskbarPin();if(pinned){endPinHint();toast('Pinned. Talby is one click away now.');}}catch{}});
const tolbySnoozed=new Map();
async function boot(){
  bootFailed=false;renderNotice();
  if(!state){setText($('status-text'),'Starting Talby…');setText(document.querySelector('.history-loading'),'Loading conversations…');}
  const button=$('app-notice-action');button.disabled=true;
  const slow=setTimeout(()=>{if(!state&&!bootFailed)setText($('status-text'),'Still starting. This can take a moment right after Windows starts.');},8000);
  try{const next=await window.talby.snapshot();if(!state)render(next);}
  catch(problem){
    if(state)toast(problem.message);
    else{bootFailed=true;setText($('status-text'),'Talby isn’t responding yet.');setText(document.querySelector('.history-loading'),'Your conversations appear when Talby responds.');}
  }
  finally{clearTimeout(slow);button.disabled=false;renderNotice();updateComposer();}
}
function markOffline(root){
  const offline=!navigator.onLine;
  for(const element of root.querySelectorAll?.('[data-needs-internet]')||[]){
    if(offline&&!element.disabled){element.disabled=true;element.dataset.offlineDisabled='true';element.dataset.onlineTitle=element.title||'';element.title=OFFLINE_TITLE;}
    else if(!offline&&element.dataset.offlineDisabled){element.disabled=false;element.title=element.dataset.onlineTitle||'';delete element.dataset.offlineDisabled;delete element.dataset.onlineTitle;}
  }
}
function connectionChanged(){renderNotice();markOffline(document);}
window.addEventListener('online',connectionChanged);window.addEventListener('offline',connectionChanged);
// Dialogs are rebuilt often: mark new internet-only controls as they appear, and refuse a
// click that gets through anyway (for example a control re-enabled by its own code).
new MutationObserver(records=>{if(navigator.onLine)return;for(const record of records)for(const node of record.addedNodes)if(node.nodeType===1){if(node.matches?.('[data-needs-internet]'))markOffline(node.parentNode||document);else markOffline(node);}}).observe(document.body,{childList:true,subtree:true});
document.addEventListener('click',event=>{
  if(navigator.onLine||!event.target.closest?.('[data-needs-internet]'))return;
  event.preventDefault();event.stopImmediatePropagation();toast('You’re offline. Connect to the internet, then try again.');
},true);
renderNotice();markOffline(document);
wireCommands();updateComposer();updateCalendar();
window.talby.subscribe(render);boot();
setInterval(()=>{if(!document.hidden&&ownsModal($('timer-list')))renderTimers();},1000);
setInterval(()=>{if(!document.hidden)updateCalendar();},60000);

window.talby.subscribeMessage?.(patch=>{
  if(!state||patch.conversationId!==state.active)return;
  const message=state.messages.find(item=>item.id===patch.id),row=messageRows.get(patch.id);
  if(!row||message?.status!=='streaming'||!Number.isSafeInteger(patch.revision)||patch.revision<=(message.revision||0))return;
  const follow=followsConversation();
  Object.assign(message,patch);
  if(updateMessageRow(row,message)&&follow)thread.scrollTop=thread.scrollHeight;
  updateLatest();
});

// B6 "Play back what you heard": the main process hands over the recording's 16-bit PCM; it is played
// through Web Audio (no file, no URL, nothing stored) and dropped as soon as it ends.
window.talby.subscribeReplay?.(({pcm,rate}={})=>{
  try{
    if(!pcm||!pcm.byteLength||!Number.isInteger(rate)||rate<8000||rate>48000)return;
    const bytes=pcm instanceof Uint8Array?pcm:new Uint8Array(pcm);const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const count=Math.floor(bytes.byteLength/2);if(!count||count>rate*30)return;
    const context=new AudioContext();const buffer=context.createBuffer(1,count,rate);const channel=buffer.getChannelData(0);
    for(let i=0;i<count;i++)channel[i]=view.getInt16(i*2,true)/32768;
    const source=context.createBufferSource();source.buffer=buffer;source.connect(context.destination);
    source.onended=()=>{context.close().catch(()=>{});};source.start();
  }catch{}
});
