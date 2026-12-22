'use strict';
// A few short commands sound like another word when the room is noisy: "Pause the music" came back as
// "Pass the music" and "Mute" as "Newt" in the Windows speech checks (22 Dec 2026). Only a whole request
// that makes no sense as anything else is repaired, and only towards something harmless and easy to undo.
const THING='(?:the |this |my )?(?:music|song|track|video|playback)';
const REPAIRS=[
  [new RegExp(`^(?:pass|cause|paws|pours|pose|pulse) (${THING})$`,'i'),(m)=>'Pause '+m[1]],
  [/^(?:newt|nude|moot|mewt|new to|meet)$/i,()=>'Mute'],
  [/^(?:newt|nude|moot|mewt|meet) (the (?:sound|volume|computer|music|audio))$/i,m=>'Mute '+m[1]],
  [/^(?:on|an|and) ?mute$/i,()=>'Unmute']
];
function fixMisheard(text){
  if(typeof text!=='string')return text;
  const words=text.trim().replace(/[.!?]+$/,'').replace(/\s+/g,' ');
  for(const [re,fix] of REPAIRS){const m=re.exec(words);if(m)return fix(m)+'.';}
  return text;
}
module.exports={fixMisheard};
