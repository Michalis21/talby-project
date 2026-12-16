'use strict';
// Voice-only task list (scorecard S11, accessibility without a mouse). A person who cannot use a mouse or keyboard
// must be able to do a normal working session by speaking alone. This checks the first half honestly: does every
// sentence of a 30-step session route to a local action the moment it is spoken (no AI call, no dead end)?
// It does NOT prove a person succeeded; that needs a hands-on test (see LOSS_REGISTER). Usage: node scripts/benchmark-voice-only.cjs [--json]
const {previewRoute}=require('../src/core/request-routing.cjs');
const SESSION=[
  ['Start','Open Chrome'],['Start','Search for the weather in Athens'],['Start','Switch to Notepad'],
  ['Navigate','Scroll down'],['Navigate','Go back'],['Navigate','Show numbers'],['Navigate','Click 3'],['Navigate','Click Save'],
  ['Write','Press Enter'],['Write','Press Control S'],['Write','Select all'],['Write','Copy that'],['Write','Paste'],
  ['Windows','Put Chrome on the left and Notepad on the right'],['Windows','Minimize all windows'],['Windows','Maximize Notepad'],['Windows','Close Notepad'],
  ['System','Set the volume to 40'],['System','Turn on dark mode'],['System','Mute'],
  ['Time','Set a timer for 10 minutes'],['Time','Remind me at 5 pm to call mum'],['Time','What time is it?'],
  ['Recover','Undo that'],['Recover','Stop'],['Recover','Do that again'],['Recover','What did you hear?'],
  ['Know','Show my receipts'],['Know','Write check the totals on my screen in red'],['Know','What is the total on my screen?'],
];
function classify(r){
  if(!r||r.err)return 'error';
  if(['local','deterministic','control','workflow'].includes(r.route))return 'on-pc';
  if(r.route==='clarification')return 'asks';
  if(r.route==='answer')return 'ai';
  return String(r.route||'other');
}
const rows=SESSION.map(([phase,text])=>{let r;try{r=previewRoute(text,{messages:[],now:200000});}catch(e){r={err:e.message};}return {phase,text,route:classify(r),type:r?.type||r?.kind||null};});
const count=k=>rows.filter(r=>r.route===k).length;
if(process.argv.includes('--json'))console.log(JSON.stringify({rows,summary:{total:rows.length,onPc:count('on-pc'),asks:count('asks'),ai:count('ai'),error:count('error')}},null,1));
else{for(const r of rows)console.log(r.phase.padEnd(9),r.text.padEnd(52),r.route.padEnd(6),r.type||'');console.log(`\nVoice-only session: ${count('on-pc')}/${rows.length} routed on the PC · asks one question: ${count('asks')} · sent to AI: ${count('ai')} · errors: ${count('error')}`);}
