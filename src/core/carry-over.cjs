'use strict';
// "Open Chrome", then "And Excel too". "Weather in Athens", then "And in London?" (CAT-A629).
// Signature: say what changes, not the whole request again. Decided on this PC from the words just before.
const {ALIASES,WEB_VERSIONS,GROUPS}=require('./open-anything.cjs');
const KNOWN_APPS=new Set([...Object.keys(ALIASES),...Object.values(ALIASES),...Object.keys(WEB_VERSIONS),...Object.keys(GROUPS),'discord','paint','notepad','calendar','camera','settings','calculator','steam','vlc','firefox','chrome','edge','brave']);
const clean=text=>String(text||'').replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().replace(/^(?:hey |ok |okay )?talby[,:]? /i,'').replace(/(?:,? (?:please|thanks|thank you))*[.!?]*$/i,'').replace(/^(?:please|can you|could you|would you) /i,'');
const LEAD=/^(?:(?:and|also|then|now)[, ]+)?(?:(?:do )?(?:the )?same(?: thing)? (?:for|with|to)|what about|how about)[, ]+(.+)$|^(?:and(?: also)?|also)[, ]+(.+)$|^(.+?),? (?:too|as well)$/i;
const NOT_A_THING=/^(?:thanks?|thank you|yes|no|ok(?:ay)?|that|it|this|them|then|now|please|everything|all|so|more|again|me|you|one more(?: thing)?|the same)$|^(?:open|launch|start|close|quit|set|search|find|play|pause|stop|turn|mute|unmute|remind|tell|show|what|how|type|press|send|delete|lock|take|make|add|write|i|we|it's|is|are|do|don't|can)\b/i;
const ACT=/^(open|launch|start|close|quit|minimi[sz]e|maximi[sz]e|mute|unmute|show)(?: up)? (?!up\b)(.+?)( (?:on|to) the (?:left|right))?$/i;
const PLACE=/^(.*?\b(?:weather|forecast|time|temperature)\b.*?\b(?:in|at|for)) (.+)$/i;
const DAY=/(?: (?:for )?(today|tonight|tomorrow|this week(?:end)?|next week|on (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)))$/i;
const TIMER=/^(?:set|start) (?:a |an )?(?:(?:\d+|one) ?(seconds?|minutes?|hours?)(?: \w+)? timer|timer for (?:\d+|a|an|one) ?(seconds?|minutes?|hours?))/i;
const ANOTHER=/^(?:(?:and|also|then)[, ]+)?(?:another(?: one| timer)?|one more(?: timer)?)(?: for)? (\d+)(?: ?(seconds?|minutes?|hours?))?$/i;
const same=type=>type==='start-app'?'app':type;
// The words the last request becomes with the one new thing swapped in, or null.
function swap(said,before){
  const t=clean(said),p=clean(before);
  const another=ANOTHER.exec(t);
  if(another){const unit=TIMER.exec(p);if(!unit)return null;return `set a timer for ${another[1]} ${another[2]||unit[1]||unit[2]}`;}
  const m=LEAD.exec(t);if(!m)return null;
  const thing=(m[1]||m[2]||m[3]).replace(/ (?:too|as well)$/i,'').replace(/^the /i,'').trim();
  if(!thing||thing.length>40||thing.split(' ').length>4||NOT_A_THING.test(thing))return null;
  let a;
  if((a=PLACE.exec(p))){
    // The day is kept when the place changes, and the place when the day changes.
    const day=DAY.exec(' '+thing)?.[1],kept=DAY.exec(a[2]);
    if(day)return `${a[1]} ${a[2].replace(DAY,'')} ${thing}`;
    return `${a[1]} ${thing.replace(/^(?:in|at|for) /i,'')}${kept?kept[0]:''}`;
  }
  if((a=ACT.exec(p)))return `${a[1]} ${thing.replace(/^(?:for|with) /i,'')}${a[3]||''}`;
  return null;
}
// users: what was said before, oldest first. Returns the intent for the carried request, or null.
function parseCarryOver(text,users,interpret){
  if(!LEAD.test(clean(text))&&!ANOTHER.test(clean(text)))return null;
  const read=words=>{try{return interpret(words);}catch{return null;}};
  // "And Excel too", then "and Discord": walk back to the request that was said in full.
  const chain=users.slice(-4);let from=chain.length-1;
  while(from>0&&(LEAD.test(clean(chain[from]))||ANOTHER.test(clean(chain[from]))))from--;
  let before=chain[from];if(before===undefined)return null;
  for(const next of chain.slice(from+1)){before=swap(next,before);if(!before)return null;}
  const words=swap(text,before);if(!words)return null;
  const was=read(before),now=read(words);
  if(!was||!now||['ai','blocked','clarify','plan','help'].includes(was.type)||same(now.type)!==same(was.type))return null;
  // "Close Chrome", then "and the lights" must not close a window called lights.
  const app=now.type==='start-app'?now.name:now.app;
  if(app!==undefined&&!KNOWN_APPS.has(String(app).toLowerCase()))return null;
  return now;
}
module.exports={parseCarryOver,swap};
