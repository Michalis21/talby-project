'use strict';
// "Show my receipts" (CAT-A272): every action Talby took, with the proof it checked, newest first, on this PC only.
// Skydive pauses before risky steps but keeps no receipt you can read back; Talby shows what ran, whether the result was
// confirmed (and how), and how fast, built only from the local action trace (no text, names or paths are stored there).
const fold=t=>String(t||'').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().replace(/[?.!]+$/,'').replace(/^(?:hey |ok |okay )?(?:talby|tolby)[,!]?\s*/,'');
function parseReceipts(text){
  const t=fold(text);
  if(/^(?:show|open|list|give me|see) (?:me )?(?:my |the |your )?(?:receipts?|proofs?|action (?:log|history|receipts?))(?: from today| for today| today)?$/.test(t)||/^(?:what did you (?:just )?(?:do|change)(?: for me)?(?: today| just now| so far)?|what have you done(?: for me)?(?: today| so far)?|prove it|show me proof|how do i know (?:you|that you) did(?: it| that)?)$/.test(t))return {type:'help',topic:'receipts'};
  if(/^(?:why did (?:that|it|this) (?:fail|not work|break)|why (?:didn't|did not|won't|isn't|wasn't) (?:that|it|this) (?:work|working|happen)|why (?:didn't|did not) (?:that|it) work|what went wrong|what happened(?: there)?)$/.test(t.replace(/didnt/g,"didn't").replace(/wasnt/g,"wasn't")))return {type:'help',topic:'receipts',op:'why'};
  if(/^(?:did (?:that|it|this) (?:work|go through|happen|do anything|succeed)|did you (?:do|get) (?:it|that)|is (?:that|it) (?:done|working)|was that (?:successful|ok|okay)|did it take)$/.test(t))return {type:'help',topic:'receipts',op:'worked'};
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
// "Why did that fail?": the newest failed step in the local trace, its cause in plain words, and one thing to try.
const WHY={permission:['it needs a permission that is off','Turn it on in Settings, or say it again and choose Allow.'],precondition:['something it needed was not ready (a window, a file or a setting)','Open or select what you mean first, then say it again.'],
  'app-unavailable':['that app is not installed or could not be found','Say the app’s exact name, or “Install” and its name.'],timeout:['it took longer than Talby waits','Say it again; if it repeats, close other heavy apps first.'],
  verification:['Talby could not confirm the result, so it did not claim it worked','Look at the window yourself; say “Show my receipts” to see what was checked.'],'execution-uncertain':['the action ran but the result could not be read back','Check it by eye, then say “Undo that” if it is wrong.'],
  'needs-input':['it needed one more detail','Say the missing part, for example the name or the time.'],validation:['the request did not match a supported action','Say it a little differently, or say “What can you do?”.'],
  'provider-failure':['the cloud AI did not answer','Try again, or switch to the on-device AI in Settings.'],'provider-unavailable':['the cloud AI is not reachable right now','Talby keeps working on-device; try again in a minute.'],
  'provider-budget':['the free cloud allowance for today is used up','On-device answers still work; the allowance resets tomorrow.'],'unsupported-action':['Talby does not support that action yet','Try a similar request, or say “What can you do?”.'],
  'integration-unavailable':['that needs an app connection that is not set up','Connect it in Settings, then ask again.'],cancelled:['you or Hands off stopped it','Say it again when ready.']};
function explainFailure(events,{now=Date.now()}={}){
  const e=[...(events||[])].reverse().find(x=>x&&x.stage==='error'&&now-x.at<=36e5)||[...(events||[])].reverse().find(x=>x&&['failed','denied','uncertain','cancelled'].includes(x.outcome)&&now-x.at<=36e5);
  if(!e)return 'Nothing has failed in the last hour, as far as Talby’s local log shows. If something looked wrong, say “Show my receipts” to see what was checked.';
  const what=(NAMES[tool(e.tool)]||'That step').toLowerCase(),w=WHY[e.reason];
  const when=Math.max(1,Math.round((now-e.at)/60000));
  return w?`${when<2?'Just now':when+' minutes ago'}, “${what}” did not work because ${w[0]}. ${w[1]}`:`${when<2?'Just now':when+' minutes ago'}, “${what}” did not complete (${(e.reason||e.outcome||'unknown').replace(/-/g,' ')}). Say “Show my receipts” to see what was checked, or try it again.`;
}
// "Did that work?": the newest step in the local log, said straight: confirmed (and by what), failed (and why), or unsure.
function didItWork(events,{now=Date.now()}={}){
  const e=[...(events||[])].reverse().find(x=>x&&['result','error'].includes(x.stage)&&x.tool&&now-x.at<=36e5);
  if(!e)return 'I have nothing from the last hour to check. Ask me to do something and I’ll tell you how I know it worked.';
  const name=(NAMES[tool(e.tool)]||'That step').toLowerCase(),proof=e.verification?PROOF[e.verification]||'':'';
  if(e.stage==='error'||['failed','denied','cancelled'].includes(e.outcome))return 'No. '+explainFailure(events,{now});
  if(e.outcome==='verified')return `Yes. “${name}” was confirmed${proof?': '+proof:''}.`;
  if(e.outcome==='handoff')return `Probably. “${name}” was handed to the app, but I can’t read the result back. A quick look will tell you for sure.`;
  if(['uncertain','partial','unchanged'].includes(e.outcome))return `I’m not sure. “${name}” ran, but I couldn’t confirm the result (${OUTCOME[e.outcome].toLowerCase()}). Say “Why did that fail?” or check it by eye.`;
  return `“${name}” finished, but there was no read-back to confirm it. I won’t claim more than that.`;
}
module.exports={parseReceipts,buildReceipts,explainFailure,didItWork,NAMES};
