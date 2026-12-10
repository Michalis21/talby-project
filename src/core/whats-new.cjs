'use strict';
// "What's new" (P1): after an update, one short message in plain words, shown once.
// A fresh install shows nothing (the first run already introduces Talby).
const NOTES={
  // Keep each line under ~90 characters, plain words, one thing a person can try.
  '1.0.0':[
    'Say “Remind me on Friday at 10 to pay rent”: reminders now reach a week ahead.',
    'Ask “What’s the news?” or “Convert 100 dollars to euros” for live results.',
    'Say “Is Talby OK?” to check everything, or “What did you hear?” to see your voice requests.']};
const base=v=>String(v||'').replace(/[-+].*$/,'');
const valid=v=>typeof v==='string'&&/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]{1,40})?$/.test(v);
// Returns the message to show, or null. previous = the last version this profile ran.
function whatsNew(previous,current){
  if(!valid(previous)||!valid(current)||previous===current)return null;
  const items=NOTES[base(current)];
  if(!items?.length)return `Talby updated to version ${base(current)}. Say “What can you do?” to see everything.`;
  return `Talby updated to version ${base(current)}. New:\n`+items.map(i=>'• '+i).join('\n');
}
module.exports={whatsNew,NOTES,valid};
