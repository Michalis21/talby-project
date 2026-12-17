'use strict';
// “What can Tolby do?”: a short, live tour. Four chips run the real thing on your own PC, so the point is felt in the first minute.
function parseIntro(text){
  const s=String(text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z ]+/g,' ').replace(/\s+/g,' ').trim();
  return /^(?:what can (?:tolby|you) do(?: for me)?|(?:meet|about|intro(?:duce)?) tolby|tolby (?:help|intro|tour)|tolby what can you do|hey tolby what can you do|show me tolby)$/.test(s)&&/tolby/.test(s)?{type:'help',topic:'tolby-intro'}:null;
}
const HEAD=name=>`Meet ${name}, the one that notices things for you:`;
function introText(name='Tolby'){
  return `${HEAD(name)}\n• Brief: your day in one card, with email, calendar, tasks and watched pages.\n• Missed: what slipped (a meeting with no reminder, overdue tasks), and it can fix them in one tap.\n• Quiet by design: at most a few nudges a day, none while you focus, share your screen or sit in a meeting.\n• Private: counts and names only, all on this PC. Ask “${name}, what do you know about me?” any time.\nTap one to try it now.`;
}
module.exports={parseIntro,introText,HEAD};
