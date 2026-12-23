'use strict';
const $=id=>document.getElementById(id),pillEl=$('desktop-pill'),presenter=window.TalbyPill;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const calm=()=>reduced.matches||currentState?.settings?.reduceMotion===true;
const zoomFactor=()=>Math.max(.5,Math.min(3,window.talby.zoomFactor?.()||1));
let currentState=null,currentView=null,lastAck='',ackPending=false,sizeTimer=null,lastSize='',lastRenderKey='',lastAnnouncement='',disposed=false,plannedText='',plannedHandoff=false,lastLevel=-1;
const wave=$('pill-wave');
let waveDecay=null,userReduced=false,currentCard=null,currentMini=null;
const glance=window.TalbyGlanceView.create({host:$('pill-glance'),mini:$('pill-mini')});
// Native height: text-only answers keep the calm 160px ceiling; a glance card may grow the pill to 232px.
const maxHeight=()=>currentCard?232:160;
const measure=document.createElement('div');measure.className='pill-measure';measure.setAttribute('aria-hidden','true');document.body.append(measure);
const words={
  en:{typeDraft:app=>app?'Type into '+app:'Type it in',typedDraft:'Typing…',dictation:'Dictation',copyDictation:'Copy last dictation',copyOriginal:'Copy original',rewritten:'Rewritten',copiedDictation:'Copied',ready:'Ready for “Hey Talby”',readyNoWake:'Talby is ready',paused:'Microphone paused',listening:'Listening',thinking:'Thinking',transcribing:'Understanding',working:'Working',answer:'Talby',approval:'Approval needed',question:'Your turn',review:'Check what I heard',error:'Something needs attention',speak:'Speak to Talby',finish:'Finish recording',cancel:'Cancel task',dismiss:'Dismiss Talby',handoff:'Continue in Talby ↗',reviewMain:'Review in Talby',plan:'Review the plan',choose:'Choose windows',resume:'Resume question',retry:'Speak again',window:'Bring window forward',interrupted:'Response interrupted'},
};
// English is the only published interface language; add a table here to localise.
const copy=()=>words.en;
function report(error,resize=true){$('pill-label').textContent=error?.message||String(error);pillEl.dataset.mode='error';pillEl.dataset.state='error';setLevel(0);if(resize)scheduleSize();}
function main(){return window.talby.show().catch(report);}
function renderInline(text){
  const fragment=document.createDocumentFragment();
  const expression=/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*\n]+)\*\*|`([^`\n]+)`|\*([^*\n]+)\*/gu;
  let start=0;
  for(const match of text.matchAll(expression)){
    if(match.index>start)fragment.append(document.createTextNode(text.slice(start,match.index)));
    const [raw,label,url,strong,code,emphasis]=match;
    let element;
    if(url&&presenter.safeLink(url)){element=document.createElement('a');element.href=presenter.safeLink(url);element.textContent=label;element.dataset.external='true';element.rel='noreferrer noopener';}
    else if(strong){element=document.createElement('strong');element.textContent=strong;}
    else if(code){element=document.createElement('code');element.textContent=code;}
    else if(emphasis){element=document.createElement('em');element.textContent=emphasis;}
    else element=document.createTextNode(raw);
    fragment.append(element);start=match.index+raw.length;
  }
  if(start<text.length)fragment.append(document.createTextNode(text.slice(start)));
  return fragment;
}
function writeResponse(text,meta){
  const target=$('pill-response-text');
  // A single text node is updated for ordinary streaming; never rebuild the pill.
  if(!/[\[*`]/u.test(text)){
    if(target.childNodes.length===1&&target.firstChild.nodeType===Node.TEXT_NODE)target.firstChild.data=text;
    else target.replaceChildren(document.createTextNode(text));
  }else target.replaceChildren(renderInline(text));
  $('pill-response').dataset.revealing=String(!meta.complete);
  $('pill-response').dataset.generating=String(meta.generating);
}
const live=window.TalbyLive.create({host:$('pill-live'),words:$('pill-live-words'),chip:$('pill-chip'),ring:$('pill-ring'),reduced:()=>calm()||document.hidden});
const liveShown=()=>!$('pill-live').hidden;
const reveal=presenter.createReveal({write:writeResponse,schedule:fn=>requestAnimationFrame(fn),cancel:cancelAnimationFrame,now:()=>performance.now(),reduced:()=>calm()||document.hidden,onSettled:()=>{scheduleSize();acknowledge();}});
const morph=window.TalbyPillMorph.create({element:pillEl,surface:$('pill-surface'),mascot:$('pill-open'),content:document.querySelector('.pill-content'),requestView:value=>window.talby.pillView?window.talby.pillView(value):Promise.resolve(value),zoom:zoomFactor,reduced:calm,onSettled:()=>{if(currentState&&!disposed)render(currentState);}});
function desiredWidth(view){
  if(view.compact)return currentMini?Math.max(92,Math.ceil(46+$('pill-mini').getBoundingClientRect().width+30)):92;
  // A card sets its own comfortable width; long or list-like results take the full width.
  if(currentCard)return ['timer','writing','steps','answer','done','define'].includes(currentCard.type)&&(view.text||'').length<60?300:364;
  // Live words: the pill widens smoothly with what was said, then the oldest words fade at the left.
  if(view.live&&liveShown())return Math.min(364,Math.max(224,Math.ceil(live.width()/zoomFactor())+104));
  return !view.text?224:view.text.length<42?280:364;
}
function scheduleSize(){
  if(disposed||!currentView||document.hidden)return;
  const apply=()=>{
    sizeTimer=null;if(!currentView||document.hidden)return;
    const rect=pillEl.getBoundingClientRect();
    const scale=zoomFactor();
    const width=Math.min(364,Math.ceil(desiredWidth(currentView)*(currentView.compact?scale:1)));measure.style.width=Math.max(30,width/scale-92)+'px';measure.replaceChildren(renderInline(plannedText));
    const textHeight=plannedText?measure.getBoundingClientRect().height+3:0;
    const contextHeight=$('pill-context').hidden?0:$('pill-context').getBoundingClientRect().height+5;
    const reserved=Math.max(38,14+document.querySelector('.pill-status').getBoundingClientRect().height+glanceHeight()+textHeight+(liveShown()?22:0)+(plannedHandoff&&(currentView.mode!=='responding'||!plannedText||currentView.response?.status==='interrupted')?32:0)+contextHeight);
    const height=currentView.compact?Math.ceil(44*scale):Math.min(maxHeight(),Math.max(56,Math.ceil((Math.max(rect.height,reserved)*scale+12)/4)*4));
    const value={mode:currentView.mode,width,height},key=JSON.stringify(value);
    if(key!==lastSize){
      lastSize=key;
      morph.move(value).catch(error=>{if(lastSize===key){lastSize='';report(error,false);}});
    }else morph.reflow(); // Same window size, but the content settled taller or shorter: keep the backplate on it.
  };
  // Reserve the available answer before local reveal; subsequent measurements
  // settle in a short trailing pass rather than resizing once per character.
  if(sizeTimer===null){apply();sizeTimer=setTimeout(apply,120);}
}
function glanceHeight(){const host=$('pill-glance');return host.hidden?0:host.getBoundingClientRect().height+6;}
function acknowledge(){
  if(ackPending||morph.busy()||!currentState||document.hidden||currentState.requestPending||currentState.voice?.phase!=='wake'||currentState.voice?.preview||reveal.inspect().pending)return;
  const message=currentState.messages?.at(-1);
  if(message?.role!=='assistant'||message.status==='streaming')return;
  const key=currentState.active+':'+message.id;if(key===lastAck)return;
  ackPending=true;requestAnimationFrame(()=>requestAnimationFrame(async()=>{
    try{if(!document.hidden&&!morph.busy()&&!reveal.inspect().pending&&!currentState.requestPending&&currentState.voice?.phase==='wake'&&!currentState.voice?.preview&&currentState?.active+':'+currentState?.messages?.at(-1)?.id===key){await window.talby.responseVisible?.({conversationId:currentState.active,messageId:message.id});lastAck=key;}}
    catch(error){report(error);}finally{ackPending=false;}
  }));
}
function setLevel(value){
  const listening=currentView?.mode==='listening'&&currentState?.mic?.state==='ready'&&currentState?.settings?.voiceEnabled!==false;
  const level=listening&&!document.hidden&&!calm()?Math.min(1,Math.max(0,Number(value)||0)):0;
  clearTimeout(waveDecay);
  waveDecay=level>0?setTimeout(()=>setLevel(0),480):null;
  if(level===lastLevel)return;
  wave.dataset.decaying=String(level<lastLevel);
  lastLevel=level;
  window.TalbyMotion?.input(level);
  wave.style.setProperty('--wave-scale',(.08+Math.sqrt(level)*.92).toFixed(3));
  $('pill-surface').style.setProperty('--voice-light',Math.sqrt(level).toFixed(3));
}
function render(state){
  morph.capture();
  currentState=state;currentView=presenter.project(state);
  window.TalbyPresentation.apply(state.settings);
  const nextReduced=state.settings?.reduceMotion===true;
  window.TalbyMotion?.setReduced(nextReduced||state.settings?.mascot==='still');
  if(nextReduced!==userReduced){
    userReduced=nextReduced;document.documentElement.dataset.motion=userReduced?'reduce':'system';
    if(calm()){reveal.flush();morph.finish();}
  }
  const view=currentView,t=copy();document.documentElement.lang='en';
  // The glance card is laid out first so the words below it are fitted to the space that is left.
  const now=Date.now();
  currentCard=window.TalbyGlance.derive(state,view,now);currentMini=view.compact?window.TalbyGlance.mini(state,now):null;
  glance.update(currentCard);glance.updateMini(currentMini);
  // At very large text sizes a card that would take most of the pill gives way to the words.
  if(currentCard&&glanceHeight()>(232-16)/zoomFactor()*.62){currentCard=null;glance.update(null);}
  pillEl.dataset.glance=currentCard?.type||'';pillEl.dataset.mini=String(!!currentMini);
  if(state.interaction?.dismissed===false)pillEl.classList.remove('closing');
  pillEl.dataset.mode=view.mode;pillEl.dataset.compact=String(view.compact);
  const visual=view.mode==='working'?'executing':view.mode==='approval'||view.mode==='review'?'waiting':view.mode==='responding'?'idle':view.mode==='listening'?'listening':view.mode==='thinking'?'thinking':view.mode==='error'?'error':'idle';
  pillEl.dataset.state=visual;$('pill-mascot').dataset.state=visual;$('pill-mascot').dataset.action=state.activity||'idle';window.TalbyMotion?.observe?.(state,visual);
  let label=view.fromDictation&&['listening','working'].includes(view.mode)?t.dictation:view.preview?t.review:view.focus||view.browserApproval||view.policyApproval?t.approval:view.pending?t.question:view.planReview&&view.mode==='approval'?t.plan:view.mode==='listening'?t.listening:view.mode==='thinking'?(view.phase==='transcribing'?t.transcribing:t.thinking):view.mode==='working'?t.working:view.mode==='error'?t.error:view.text?t.answer:state.settings?.voiceEnabled===false?t.paused:state.settings?.wakeWordEnabled===false?t.readyNoWake:t.ready;
  if(view.rewriteDone)label=t.rewritten;
  const step=state.interaction?.task?.step;
  pillEl.dataset.progress=view.mode==='working'&&step?.total>1?String(Math.min(1,(step.current-.5)/step.total)):'';
  if(view.mode==='working'&&step?.total>1)label=`Step ${step.current} of ${step.total}`;
  if(!view.text&&state.mic?.state&&state.mic.state!=='ready'&&view.mode==='idle')label=state.mic.message||t.paused;
  $('pill-label').textContent=label;$('pill-label').title=state.voice?.notice||label;
  // Live words show while the person speaks; only an earlier answer is hidden during a capture.
  const suppressPrevious=['capturing','starting','transcribing'].includes(view.phase)&&!view.pending&&!view.preview&&!view.live;
  // Live words change several times a second: mark them, and keep screen readers from announcing each one.
  $('pill-history').dataset.live=String(!!view.live);$('pill-history').setAttribute('aria-busy',String(!!view.live));
  // A card that already shows the list or the sources keeps only its lead sentence as words.
  // Live words have their own line (word by word, with the understood chip); the answer area stays empty meanwhile.
  const unresolved=state.interaction?.task?.actions?.some(row=>['partial','unconfirmed','handoff','input-needed'].includes(row.proof));
  live.update(view.live?state.voice.live:null,state.state==='success'&&!unresolved);
  const text=suppressPrevious||view.live?'':currentCard?.caption!==undefined&&view.mode==='responding'?currentCard.caption:view.text;
  // Context is laid out before fitting the current text. This matters at large
  // text zoom: two review controls must not consume the excerpt's space later.
  const isQuestion=!!view.pending&&!view.preview,isReview=!!view.preview;
  $('pill-question').hidden=!isQuestion;$('pill-question').dataset.messageId=view.pending?.messageId||'';
  $('pill-review').hidden=!isReview;
  const history=$('pill-history');history.hidden=isQuestion||isReview||!text;
  // “Did you mean …?” is answered with one tap (CAT-A637); saying or typing yes still works.
  for(const id of ['pill-yes','pill-no']){const button=$(id);button.hidden=view.pending?.kind!=='meant'||!!view.preview;button.disabled=!!state.requestPending;}
  $('pill-focus-window').hidden=!view.focus;$('pill-focus-window').disabled=!!state.requestPending||!!state.desktop?.busy;$('pill-focus-window').textContent=t.window;
  $('pill-connect-windows').hidden=!view.pending?.needsWindowAccess;$('pill-connect-windows').textContent=t.choose;
  $('pill-review-main').hidden=!(view.preview||view.browserApproval||view.policyApproval||view.planReview&&view.mode==='approval');$('pill-review-main').textContent=t.reviewMain;
  const actualScale=zoomFactor();
  {const copy=$('pill-copy-dictation'),show=view.dictationError||view.rewriteDone;if(copy.hidden!==!show||copy.dataset.key!==view.id){copy.dataset.key=view.id;copy.dataset.copy=view.rewriteDone?'original':'last';copy.disabled=false;copy.textContent=view.rewriteDone?t.copyOriginal:t.copyDictation;}copy.hidden=!show;}
  {const draft=$('pill-type-draft');if(draft.dataset.key!==view.id){draft.dataset.key=view.id;draft.disabled=false;draft.textContent=t.typeDraft(view.draftApp);}draft.hidden=!view.draftReady;}
  pillEl.dataset.moment=view.rewriteDone?'rewrite':'';
  $('pill-retry').hidden=!(view.mode==='error'&&!view.dictationError&&actualScale<=1.25);$('pill-retry').textContent=t.retry;
  $('pill-resume-question').hidden=!state.interaction?.paused||!!view.pending;$('pill-resume-question').textContent=t.resume;
  $('pill-context').hidden=![...$('pill-context').children].some(button=>!button.hidden);
  const scale=zoomFactor();
  const contentWidth=Math.max(16,document.querySelector('.pill-content').getBoundingClientRect().width);
  const statusHeight=document.querySelector('.pill-status').getBoundingClientRect().height;
  const contextHeight=$('pill-context').hidden?0:$('pill-context').getBoundingClientRect().height+5;
  const maximumCssHeight=(maxHeight()-16)/scale,cardHeight=glanceHeight();
  measure.style.width=contentWidth+'px';
  const excerpt=presenter.fitExcerpt(text,260,candidate=>{
    measure.replaceChildren(isQuestion||isReview?document.createTextNode(candidate.text):renderInline(candidate.text));
    const textHeight=candidate.text?measure.getBoundingClientRect().height+3:0;
    if(view.mode==='responding'&&textHeight>(parseFloat(getComputedStyle(measure).lineHeight)||18)*2+4)return false;
    const handoff=(candidate.shortened||view.response?.status==='interrupted')&&!view.preview&&!view.browserApproval&&!view.policyApproval&&!view.planReview;
    return Math.max(38,14+statusHeight+cardHeight+textHeight+(handoff&&(view.mode!=='responding'||view.response?.status==='interrupted')?32:0)+contextHeight)<=maximumCssHeight;
  });
  plannedText=excerpt.text;pillEl.dataset.emptyResponse=String(!excerpt.text);
  $('pill-question').textContent=isQuestion?excerpt.text:'';$('pill-review-text').textContent=isReview?excerpt.text:'';
  const openable=!!text;history.dataset.openable=String(openable);history.tabIndex=openable?0:-1;if(openable){history.setAttribute('role','link');history.setAttribute('aria-label','Open the current response in Talby');}else history.removeAttribute('role');
  $('pill-response').dataset.messageId=view.response?.id||'';$('pill-response').dataset.type=view.response?.contentType||'response';$('pill-response').dataset.status=view.response?.status||'completed';
  const renderKey=[state.active,view.id,excerpt.text,view.response?.status,history.hidden].join('|');
  if(renderKey!==lastRenderKey){lastRenderKey=renderKey;reveal.set(state.active+':'+view.id,history.hidden?'':excerpt.text,{complete:view.complete,immediate:history.hidden||view.response?.status==='interrupted'});}
  const handoff=!!text&&(excerpt.shortened||view.response?.status==='interrupted')&&!view.preview&&!view.browserApproval&&!view.policyApproval&&!view.planReview;
  plannedHandoff=handoff;
  $('pill-handoff').hidden=!handoff;$('pill-handoff').textContent=view.response?.status==='interrupted'?t.interrupted+' · '+t.handoff:t.handoff;
  $('pill-open').disabled=!!state.requestPending||['starting','transcribing'].includes(view.phase);
  const mascotLabel=view.preview?t.reviewMain:view.phase==='capturing'?t.finish:t.speak;$('pill-open').setAttribute('aria-label',mascotLabel);$('pill-open').title=mascotLabel;
  const closeLabel=view.canCancel?t.cancel:t.dismiss;$('pill-close').setAttribute('aria-label',closeLabel);$('pill-close').title=closeLabel;
  if(!view.canCancel&&view.mode==='idle'&&state.settings?.voiceEnabled===false)$('pill-signal').classList.add('paused');else $('pill-signal').classList.remove('paused');
  const announcement=view.complete&&text&&!state.requestPending?(suppressPrevious?'':view.text):'';
  if(announcement&&announcement!==lastAnnouncement){lastAnnouncement=announcement;$('pill-announcement').textContent=announcement;}
  setLevel(state.mic?.level);scheduleSize();acknowledge();
}
function dismiss(){
  if(pillEl.classList.contains('closing'))return;
  pillEl.classList.add('closing');
  window.talby.dismiss().catch(error=>{pillEl.classList.remove('closing');report(error);});
}
async function speak(){
  try{
    if(currentState?.voice?.preview)await (window.talby.reviewApproval?.('voice')||window.talby.show());
    else if(currentState?.settings?.voiceEnabled===false)await window.talby.show();
    else if(currentView?.phase==='capturing')await window.talby.voiceStop();
    else await window.talby.activate();
  }
  catch(error){report(error);}
}
$('pill-open').onclick=speak;
// Tapping the live words sends the request now instead of waiting out the pause.
$('pill-live').onclick=()=>{if(currentView?.phase==='capturing')window.talby.voiceStop().catch(report);};
$('pill-close').onclick=()=>currentView?.planReview&&currentView.mode==='approval'&&!currentView.pending&&typeof window.talby.plan==='function'?window.talby.plan({id:currentView.planReview.id,action:'cancel'}).catch(report):currentView?.canCancel?window.talby.cancel().catch(report):dismiss();
$('pill-handoff').onclick=main;$('pill-glance').onclick=main;$('pill-glance').addEventListener('keydown',event=>{if(event.key==='Enter'&&event.target===$('pill-glance')){event.preventDefault();main();}});$('pill-question').onclick=main;
$('pill-history').onclick=event=>{const link=event.target.closest('a[data-external]');if(link){event.preventDefault();event.stopPropagation();const url=presenter.safeLink(link.href);if(url)(window.talby.openLink?window.talby.openLink(url):window.talby.show()).catch(report);}else main();};
for(const id of ['pill-question','pill-history'])$(id).addEventListener('keydown',event=>{if(event.key==='Enter'&&event.target===$(id)){event.preventDefault();main();}});
$('pill-focus-window').onclick=()=>{const request=currentState?.desktop?.focusRequest;if(request)window.talby.desktop({action:'focus-request',id:request.id}).catch(report);};
$('pill-connect-windows').onclick=()=>window.talby.connectWindows().catch(report);
$('pill-review-main').onclick=()=>{if(currentView?.preview||currentView?.browserApproval||currentView?.policyApproval)(window.talby.reviewApproval?.(currentView.preview?'voice':undefined)||window.talby.show()).catch(report);else main();};$('pill-retry').onclick=speak;$('pill-type-draft').onclick=async()=>{const button=$('pill-type-draft'),t=copy();if(button.disabled||typeof window.talby.dictation!=='function')return;button.disabled=true;button.textContent=t.typedDraft;try{await window.talby.dictation({action:'insert-draft'});}catch(error){button.disabled=false;report(error);}};$('pill-copy-dictation').onclick=async()=>{const button=$('pill-copy-dictation'),t=copy();if(button.disabled||typeof window.talby.dictation!=='function')return;button.disabled=true;try{await window.talby.dictation({action:button.dataset.copy==='original'?'copy-original':'copy-last'});button.textContent=t.copiedDictation;}catch(error){button.disabled=false;report(error);}};
for(const answer of ['yes','no'])$('pill-'+answer).onclick=()=>{$('pill-yes').disabled=$('pill-no').disabled=true;window.talby.command(answer).catch(report);};
$('pill-resume-question').onclick=()=>window.talby.clarificationResume().catch(report);
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!event.isComposing&&!event.repeat){event.preventDefault();dismiss();}});
// Fast path for live words: a preview arrives several times a second while the person speaks. When nothing
// but the live words changed, only the word line and the size are updated, not the whole pill.
let lastShape='';
function shapeOf(state){
  const voice=state.voice||{};const last=state.messages?.at?.(-1);
  return JSON.stringify([state.active,state.state,state.message,state.requestPending,state.activity,voice.phase,voice.preview?.id||null,voice.notice||null,voice.queued,!!voice.live,state.interaction,state.mic?.state,state.mic?.message,state.settings,state.messages?.length,last?.id,last?.status,last?.revision,state.timers?.length,state.plan?.state,state.desktop?.focusRequest?.id||null,state.dictation?.active]);
}
function onState(state){
  TalbyClock.follow(state?.clock);
  const shape=shapeOf(state);
  if(currentState&&currentView?.live&&state.voice?.live&&shape===lastShape&&!document.hidden){
    currentState=state;live.update(state.voice.live);window.TalbyMotion?.observe?.(state,'listening');scheduleSize();return;
  }
  lastShape=shape;render(state);
}
const unsubscribe=window.talby.subscribe(onState);
const unsubscribeLevel=window.talby.subscribeLevel?.(setLevel);
const unsubscribeMessage=window.talby.subscribeMessage?.(patch=>{
  if(!currentState||patch.conversationId!==currentState.active)return;
  const message=currentState.messages?.find(item=>item.id===patch.id);
  if(!message||message.status!=='streaming'||!Number.isSafeInteger(patch.revision)||patch.revision<=(message.revision||0))return;
  Object.assign(message,patch);render(currentState);
});
window.talby.snapshot().then(onState).catch(report);
function visibility(){document.body.classList.toggle('page-hidden',document.hidden);if(document.hidden){reveal.flush();morph.finish();clearTimeout(sizeTimer);sizeTimer=null;setLevel(0);glance.pause();}else{pillEl.classList.remove('closing');if(currentState)render(currentState);}}
document.addEventListener('visibilitychange',visibility);
const onReduced=()=>{if(calm()){reveal.flush();morph.finish();}setLevel(currentState?.mic?.level);};reduced.addEventListener('change',onReduced);
let knownWidth=innerWidth,knownScale=zoomFactor();
const onResize=()=>{const scale=zoomFactor();if(knownWidth!==innerWidth||Math.abs(knownScale-scale)>.01){knownWidth=innerWidth;knownScale=scale;morph.reflow();if(currentState)render(currentState);}else scheduleSize();};
const observer=new ResizeObserver(onResize);observer.observe(pillEl);observer.observe(document.documentElement);
document.fonts.ready.then(()=>{if(!disposed&&currentState)render(currentState);}).catch(report);
addEventListener('resize',onResize);window.visualViewport?.addEventListener('resize',onResize);
let densityQuery=null;
const densityChanged=()=>{densityQuery?.removeEventListener('change',densityChanged);densityQuery=matchMedia('(resolution: '+devicePixelRatio+'dppx)');densityQuery.addEventListener('change',densityChanged);onResize();};
densityChanged();
pillEl.addEventListener('mouseenter',()=>window.talby.pointer?.(true).catch(report));pillEl.addEventListener('mouseleave',()=>window.talby.pointer?.(false).catch(report));
addEventListener('pagehide',()=>{disposed=true;glance.dispose();live.clear();clearTimeout(sizeTimer);clearTimeout(waveDecay);morph.dispose();reveal.dispose();observer.disconnect();densityQuery?.removeEventListener('change',densityChanged);removeEventListener('resize',onResize);window.visualViewport?.removeEventListener('resize',onResize);unsubscribe?.();unsubscribeLevel?.();unsubscribeMessage?.();reduced.removeEventListener('change',onReduced);document.removeEventListener('visibilitychange',visibility);},{once:true});

