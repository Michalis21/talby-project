'use strict';
// "Show my receipts" (CAT-A272): every action Talby took, with the proof it checked, newest first, on this PC only.
// Skydive pauses before risky steps but keeps no receipt you can read back; Talby shows what ran, whether the result was
// confirmed (and how), and how fast, built only from the local action trace (no text, names or paths are stored there).
const fold=t=>String(t||'').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().replace(/[?.!]+$/,'').replace(/^(?:hey |ok |okay )?(?:talby|tolby)[,!]?\s*/,'');
function parseReceipts(text){
  const t=fold(text);
  if(/^(?:show|open|list|give me|see) (?:me )?(?:my |the |your )?(?:receipts?|proofs?|action (?:log|history|receipts?))(?: from today| for today| today)?$/.test(t)||/^(?:what did you (?:just )?(?:do|change)(?: for me)?(?: today| just now| so far)?|what have you done(?: for me)?(?: today| so far)?|prove it|show me proof|how do i know (?:you|that you) did(?: it| that)?)$/.test(t))return {type:'help',topic:'receipts'};
  return null;
}
const NAMES={app:'Opened an app','start-app':'Started an app',website:'Opened a website',address:'Opened an address',search:'Searched',keys:'Pressed keys',click:'Clicked',system:'Changed a setting',media:'Controlled media',window:'Moved a window',timer:'Set a timer',task:'Updated tasks',note:'Saved a note',snippet:'Used a snippet',files:'Handled files','desktop-act':'Used a control','desktop-focus':'Focused a window','desktop-position':'Positioned a window','desktop-split':'Split windows','desktop-read':'Read a window','desktop-inspect':'Looked at a window',screenshot:'Took a screenshot','screen-text':'Read the screen',teach:'Saved a routine','browser-click':'Clicked in Chrome','browser-type':'Typed in Chrome','browser-read':'Read a page',speak:'Spoke',power:'Power action',email:'Drafted an email',calendar:'Checked the calendar'};
const PROOF={'win32-window':'Windows confirmed the window','spotify-session':'Spotify confirmed','spotify-uri':'Spotify confirmed','browser-url-handoff':'handed to the browser','timer-read-back':'timer read back','local-state':'saved on this PC','chrome-current-page':'page read back','chrome-page-load':'page loaded','chrome-approved-dispatch':'sent to Chrome','chrome-scroll-offset':'scroll read back','file-read-back':'file read back','folder-scoped-read':'folder read','local-inventory':'checked on this PC','adapter-result':'handed off'};
const OUTCOME={verified:'Confirmed',handoff:'Handed off',partial:'Partly done',unchanged:'Nothing changed',failed:'Failed',uncertain:'Not sure it ran',cancelled:'Stopped by you',denied:'You said no',completed:'Done',answered:'Answered'};
const tool=id=>String(id||'').replace(/^talby\./,'');
function buildReceipts(events,{now=Date.now(),limit=8,locale='en-GB'}={}){
  const rows=(events||[]).filter(e=>e&&['result','error'].includes(e.stage)&&e.tool&&now-e.at<=864e5).slice(-limit).reverse();
  if(!rows.length)return 'There are no receipts yet today. When Talby does something for you it keeps a short proof here, on this PC only.';
  const time=at=>new Date(at).toLocaleTimeString(locale,{hour:'numeric',minute:'2-digit'});
  const lines=rows.map(e=>{
    const t=tool(e.tool),name=NAMES[t]||('Ran '+t),out=OUTCOME[e.outcome]||(e.stage==='error'?'Failed':'Done');
    const proof=e.verification?PROOF[e.verification]||'':'';
    const ms=Number.isFinite(e.elapsedMs)&&e.elapsedMs>0?(e.elapsedMs<1000?e.elapsedMs+' ms':(e.elapsedMs/1000).toFixed(1)+' s'):'';
    return `${time(e.at)} · ${name} · ${out}${proof?' ('+proof+')':''}${ms?' · '+ms:''}`;
  });
  return `Receipts from today, newest first:\n${lines.join('\n')}\n\nThese come from a short local log with no names or file paths. Say “Undo that” to reverse the newest change.`;
}
module.exports={parseReceipts,buildReceipts,NAMES};
