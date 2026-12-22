'use strict';
const {rx}=require('./rx.cjs');
// On-device meeting notes. "Start meeting notes" listens with the same on-device speech
// recognizer Talby uses for voice, one stretch of speech at a time, and keeps the words in
// memory. "Stop meeting notes" turns them into notes (summary, decisions, action items) with
// the person's own AI and saves a Word document. No audio is ever saved; the transcript is
// kept only until the notes are written. Recording other people can need their consent, so
// Talby asks the person to tell everyone first (see docs/release/OWNER_GUARDIAN_ACTIONS.md).

const MAX_MS=3*60*60*1000;        // three hours
const MAX_CHARS=60000;            // about seven hours of speech; notes stop there
const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();

const NOTES='(?:meeting )?(?:notes|minutes)';
function parseMeetingCommand(request){
  if(typeof request!=='string')return null;
  const t=fold(request).replace(/^(?:hey |ok |okay )?talby[,!]?\s*/,'').replace(/[.!?]+$/,'').replace(/^(?:please |can you |could you )/,'').replace(/ please$/,'').replace(/\s+/g,' ').trim();
  if(!t||t.length>80)return null;
  if(rx(`^(?:start|begin) (?:taking )?${NOTES}$|^take (?:meeting (?:notes|minutes)|(?:notes|minutes) (?:for|of|in|during) (?:this|the|my) (?:meeting|call))$|^(?:start )?(?:take|taking) notes (?:of|for|in|during) (?:this|the|my) (?:meeting|call)$|^(?:transcribe|take notes on) (?:this|the|my) (?:meeting|call)$`).test(t))return {type:'meeting',op:'start'};
  if(rx(`^(?:stop|end|finish|wrap up) (?:taking )?(?:the )?${NOTES}$|^(?:stop|end|finish) (?:taking notes|transcribing)$|^(?:the )?meeting (?:is )?(?:over|done|finished)$`).test(t))return {type:'meeting',op:'stop'};
  if(/^(?:are you (?:still )?taking notes|(?:meeting )?notes status|how long (?:have you been|has the meeting been) (?:taking notes|recording|going))$/.test(t))return {type:'meeting',op:'status'};
  return null;
}

class MeetingSession{
  constructor({now=()=>Date.now()}={}){this.now=now;this.reset();}
  reset(){this.active=false;this.startedAt=0;this.segments=[];this.chars=0;this.unsure=0;}
  get elapsedMs(){return this.active?this.now()-this.startedAt:0;}
  start(){if(this.active)throw Object.assign(new Error('Talby is already taking meeting notes. Say “stop meeting notes” to finish.'),{notStarted:true});this.reset();this.active=true;this.startedAt=this.now();}
  // Adds one stretch of speech. Returns false when the notes are full and must stop.
  add(text,{unsure=false}={}){
    if(!this.active)return false;
    const clean=String(text||'').replace(/\s+/g,' ').trim();if(!clean)return true;
    if(this.chars+clean.length>MAX_CHARS||this.now()-this.startedAt>MAX_MS)return false;
    this.segments.push({at:this.now()-this.startedAt,text:clean,...(unsure?{unsure:true}:{})});this.chars+=clean.length;if(unsure)this.unsure++;
    return true;
  }
  stop(){const result={segments:this.segments,startedAt:this.startedAt,ms:this.now()-this.startedAt,unsure:this.unsure};this.reset();return result;}
}

const clock=ms=>{const s=Math.floor(ms/1000),h=Math.floor(s/3600),m=Math.floor(s/60)%60,x=s%60;return (h?h+':'+String(m).padStart(2,'0'):String(m))+':'+String(x).padStart(2,'0');};
const minutes=ms=>{const m=Math.max(1,Math.round(ms/60000));return m===1?'1 minute':m+' minutes';};
function transcriptText(segments){return segments.map(s=>`[${clock(s.at)}] ${s.text}${s.unsure?' (unclear)':''}`).join('\n');}

// The AI request that turns the transcript into notes, saved as a Word document.
function notesIntent({segments,startedAt,ms,unsure},{date=new Date(startedAt||Date.now())}={}){
  const day=date.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  const transcript=transcriptText(segments);
  return {type:'ai',fromDeliverable:true,selfContained:true,fromDocument:true,deliver:{format:'docx',topic:`Meeting notes ${date.toISOString().slice(0,10)}`},
    note:`Notes from ${minutes(ms)} of speech, transcribed on this PC.${unsure?` ${unsure} unclear ${unsure===1?'part is':'parts are'} marked in the transcript.`:''} No audio was saved.`,
    text:`Write meeting notes from this transcript of a meeting on ${day}. Use these headings: Summary (3 to 5 sentences), Decisions, Action items (as a checklist with the owner's name when the transcript says who), Open questions. Use only what the transcript says; if something is unclear, say so instead of guessing. Speaker names are not marked, so don't invent them. After the notes, add the heading Transcript and copy the transcript exactly.\n\nTranscript:\n${transcript}`};
}

const CONSENT='Before Talby starts: tell everyone in the meeting that you’re taking notes with Talby, and stop if anyone objects. In some places recording or transcribing a conversation needs everyone’s consent. Talby transcribes on this PC, saves no audio and keeps the words only until your notes are written. Say “start meeting notes” again to begin.';

module.exports={MeetingSession,parseMeetingCommand,notesIntent,transcriptText,CONSENT,MAX_MS,MAX_CHARS,minutes};
