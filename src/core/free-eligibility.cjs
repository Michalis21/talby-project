'use strict';
// Decides whether a question may leave this PC for the user's own free cloud AI.
// The default is "stay on this PC": a request is sent only when it is hard enough to
// benefit (or this PC has no on-device AI to answer it at all), is general knowledge or writing, and nothing in it or the earlier
// conversation looks personal. Actions, files, the clipboard and personal memory
// never take this path.
const fold=t=>String(t).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const MAX_BYTES=8000;
const PERSONAL=[
  [/[\w.+-]+@[\w-]+\.[\w.-]{2,}/,'email-address'],
  [/(?:\+|00)?\d[\d\s().-]{8,}\d/,'number-sequence'],
  [/\b[a-z]{2}\d{2}[a-z0-9]{10,30}\b/i,'account-number'],
  [/\b[a-z]:[\\/]|\\\\[\w.-]+\\|(?:^|\s)(?:~|\/home|\/users)\//i,'file-path'],
  [/\b(?:password|passcode|passphrase|pin code|api[ -]?key|secret key|private key|access token|recovery code|credit card|cvv|iban|social security|passport number|tax id)\b|κωδικ\w* προσβασης|κωδικος|αφμ|αριθμος (?:λογαριασμου|καρτας|διαβατηριου)/,'secret'],
  [/\bmy\s+(?:doctor|medical|health|diagnosis|medication|therapist|therapy|lawyer|salary|bank|debt|loan|tax(?:es)?|passport|address|phone|email|boss|manager|girlfriend|boyfriend|wife|husband|partner|kids?|child|children|diary|journal|files?|folders?|calendar|contacts?|messages?|inbox|clipboard|screen|screenshot|documents?)\b/,'personal-context'],
  [/\b(?:the|this|that)\s+(?:file|folder|document|clipboard|screenshot|spreadsheet)\s+(?:i|on my|in my)\b|\b(?:i copied|i selected|i opened|on my (?:pc|computer|desktop|laptop)|in my (?:folder|downloads|documents))\b/,'local-material'],
  [/(?:μισθ|γιατρ|διευθυνσ|τηλεφων|φακελ|αρχει|ημερολογ|επαφ|μηνυματ|τραπεζ|διαγνωσ|φαρμακ|χρε|δανει|φορολογ|πορτοφολ|λογαριασμ)\S*\s+μου(?:\s|$|[.,;!?])/,'personal-context']
];
// First private reason found in a piece of text, or null.
function personalReason(text){
  const s=fold(text);
  for(const [pattern,reason] of PERSONAL){
    if(reason==='number-sequence'){
      // A phone, card or account number has at least nine digits; times and date ranges ("10.30 - 12.00") do not.
      const found=s.match(new RegExp(pattern.source,'g'))||[];
      if(found.some(m=>(m.match(/\d/g)||[]).length>=9))return reason;
      continue;
    }
    if(pattern.test(s))return reason;
  }
  return null;
}
// origins: every `from…` provenance flag on the request (fromScreen, fromPointer, fromTasks, fromDeliverable, …).
// Any origin at all keeps the request on this PC, so a new kind of local material is restricted by default.
const originsOf=intent=>intent&&typeof intent==='object'?Object.keys(intent).filter(k=>/^from[A-Z]/.test(k)&&intent[k]):[];
function eligibility({text,history=[],hard=false,localAvailable=true,fromClipboard=false,fromDocument=false,hasFile=false,origins=[]}={}){
  if(typeof text!=='string'||!text.trim())return {ok:false,reason:'empty'};
  if(fromClipboard||fromDocument||hasFile||(Array.isArray(origins)&&origins.length))return {ok:false,reason:'local-material'};
  if(Buffer.byteLength(text)>MAX_BYTES)return {ok:false,reason:'too-long'};
  // A simple question stays on this PC when on-device AI can answer it; with none installed,
  // the person's own free cloud answers instead of a setup error.
  if(!hard&&localAvailable!==false)return {ok:false,reason:'simple-request'};
  const own=personalReason(text);if(own)return {ok:false,reason:own};
  for(const turn of Array.isArray(history)?history:[]){
    const found=typeof turn?.text==='string'?personalReason(turn.text):null;
    if(found)return {ok:false,reason:'history-'+found};
  }
  return {ok:true,reason:hard?'hard-general-request':'no-on-device-ai'};
}
// Whether this answer goes to the person's free cloud AI. Never in Local only or Manual,
// never when Talby's own cloud already answers, and a blocked request is rescued only when
// it was blocked for lacking a stronger model.
function useFreeCloud({usable=false,mode='auto',answerChoice={},check={}}={}){
  if(!usable||!['auto','quality','fast','cost'].includes(mode)||answerChoice.model==='cloud'||check.ok!==true)return false;
  return answerChoice.route==='blocked'?answerChoice.reason==='reasoning-unavailable':true;
}
module.exports={eligibility,originsOf,personalReason,useFreeCloud,MAX_BYTES};
