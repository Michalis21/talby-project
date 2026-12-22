'use strict';
// People change their mind a moment after Talby already did it. "No, never mind" right after an action puts it
// back, and "No, make it fifteen" replaces the ten-minute timer instead of starting a second one next to it.
// Only something Talby changed itself seconds ago and can put back; an app it opened stays open.
const MOMENT_MS=20000,REPLACE_MS=60000;
const LEAD="(?:(?:no|oh no|nope|wait|actually|sorry|oo+ps|hold on|on second thought)[,.! ]+)*";
const LATE_NO=new RegExp(`^${LEAD}(?:never ?mind(?: that| it)?|forget (?:it|that|about (?:it|that))|scratch that|cancel (?:that|it)|leave (?:it|that)|don't do (?:that|it)|(?:actually|wait|no),? no|no,? (?:not that|don't))$`,'i');
const canPutBack=(entry,now,within)=>!!entry&&entry.undoable!==false&&typeof entry.run==='function'&&now-entry.at>=0&&now-entry.at<=within;
const says=text=>{const words=String(text||'').trim().replace(/[’]/g,"'").replace(/[.!]+$/,'').replace(/\s+/g,' ');return words.length<=60&&LATE_NO.test(words);};
// entry: the newest undo-journal entry. True when these words take that action back.
function secondThought(text,entry,now=Date.now()){
  return says(text)&&canPutBack(entry,now,MOMENT_MS);
}
// A correction of the last request replaces what that request added. Settings that are simply set again
// (volume, brightness) need no undo, so only entries that saved something new count.
const ADDS=new Set(['timer','task','reminder','snippet','calendar']);
const replaces=(intent,entry,now=Date.now())=>ADDS.has(intent?.type)&&entry?.type===intent.type&&!entry.self&&canPutBack(entry,now,REPLACE_MS);
module.exports={secondThought,says,replaces,MOMENT_MS};
