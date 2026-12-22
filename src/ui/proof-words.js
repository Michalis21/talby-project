'use strict';
// One place for how Talby says what happened to a step and how it knows (CAT-A429). The card on screen and the spoken
// receipts use the same words, so they can never disagree. A tick is only for a result something read back.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.TalbyProof=api;})(typeof globalThis==='object'?globalThis:this,()=>{
  // Something looked at the result and saw it.
  const SEEN={'win32-window':'Windows confirmed the window','win32-window-state':'Windows confirmed where the window is','win32-foreground':'Windows confirmed the window in front','win32-geometry':'Windows confirmed the position',
    'uia-read-back':'the app showed the change','uia-reread':'the app showed the change','uia-read':'read from the app','ax-read':'read from the app',
    'chrome-page-load':'the page loaded','chrome-current-page':'the page was read','chrome-field-read-back':'the field shows the text','chrome-tab-read-back':'Chrome shows the tab','chrome-scroll-offset':'the page moved',
    'file-read-back':'the file was opened again to check','file-size-scan':'files measured on this PC','folder-scoped-read':'read from the folder','clipboard-read-back':'the clipboard has it','timer-read-back':'your timers show it','system-read-back':'Windows confirmed the setting',
    'system-lock-event':'Windows confirmed the lock','spotify-session':'Spotify confirmed','media-session':'the player confirmed','local-state':'saved on this PC','local-inventory':'checked on this PC','built-in-check':'checked on this PC','mic-doctor':'the microphone was tested',
    'start-menu-scan':'found on this PC','bookmark-scan':'found in your bookmarks','history-scan':'found in your history','windows-ocr':'read from the screen','ocr-read':'read from the screen','speech-started':'the voice started',
    'voice-replay':'the voice started','open-meteo':'from Open-Meteo','google-news-rss':'from Google News','wikipedia-sources':'from Wikipedia','wiktionary':'from Wiktionary'};
  // Something was asked, and what came of it can't be seen from here.
  const SENT={'browser-url-handoff':'handed to the browser','chrome-approved-dispatch':'sent to Chrome','spotify-uri':'sent to Spotify','spotify-search-results':'several recordings matched','media-key':'media key sent','send-input':'keys sent',
    'uia-dispatch':'sent to the app','uia-invoke':'sent to the app','ax-press':'sent to the app','ocr-click':'clicked where the words are','shell-launch':'handed to Windows','shell-open':'handed to Windows','shell-open-file':'handed to Windows','shell-open-folder':'handed to Windows',
    'system-settings-uri':'handed to Windows','power-command':'handed to Windows','adapter-result':'handed off'};
  const how=method=>SEEN[method]||SENT[method]||'';
  const cap=text=>text?text[0].toUpperCase()+text.slice(1):'';
  // One step in one line. mark: done | sent | wait | work | off. waiting: a review is open for it. ended: the task is over.
  function step({execution='planned',proof='pending',method=''}={},{ended=false,waiting=false,retry=false}={}){
    if(retry)return {mark:'sent',line:method==='spotify-search-results'?'Several recordings matched. Pick the right one below.':'Sent to Spotify, but nothing shows it is playing.'};
    if(waiting&&execution==='checking')return {mark:'wait',line:'Waiting for your OK.'};
    if(proof==='input-needed')return {mark:'wait',line:'Needs one more detail from you.'};
    if(proof==='unconfirmed'||execution==='uncertain')return {mark:'sent',line:'It may have run. Look before you try again.'};
    if(execution==='not-run'||(ended&&['planned','checking','ready'].includes(execution)))return {mark:'off',line:'Not started.'};
    if(execution==='stopped'||(ended&&execution==='running'))return {mark:'off',line:'This step did not finish.'};
    if(execution!=='ran')return {planned:{mark:'off',line:'Up next.'},checking:{mark:'work',line:'Checking that this is allowed.'},ready:{mark:'work',line:'About to start.'}}[execution]||{mark:'work',line:'Working on it.'};
    const known=how(method);
    if(proof==='verified')return {mark:'done',line:`${cap(known)||'Result checked'}.`};
    if(proof==='handoff')return {mark:'sent',line:`${cap(SENT[method])||'Sent'}. Talby can’t see the result from here.`};
    if(proof==='partial')return {mark:'sent',line:'Only part of this was confirmed.'};
    if(proof==='unchanged')return {mark:'done',line:'Nothing needed to change.'};
    if(proof==='recorded')return {mark:'done',line:'Done earlier in this task.'};
    return ended?{mark:'sent',line:'It ran, with nothing to check it against.'}:{mark:'work',line:'Making sure it worked.'};
  }
  // The whole card in a few words.
  function status({task='',rows=[],review=false,retry=false}={}){
    if(review)return 'Needs your OK';
    if(retry)return 'Playback not confirmed';
    if(task!=='completed')return {running:'Working',waiting:'Waiting for you',failed:'Didn’t finish',cancelled:'Stopped'}[task]||'Getting ready';
    if(rows.length&&rows.every(row=>row.proof==='verified'))return 'Done and checked';
    if(rows.some(row=>row.proof==='partial'))return 'Partly confirmed';
    return rows.some(row=>['handoff','unconfirmed'].includes(row.proof))?'Sent, not confirmed':'Done';
  }
  return {SEEN,SENT,how,step,status};
});
