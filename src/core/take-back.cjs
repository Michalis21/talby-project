'use strict';
// People take a request back in the same breath: "Open Notepad, never mind", "Close Chrome, no, don't",
// "Restart the computer. Wait, no." Such a sentence does nothing at all. Before this it still ran the
// first half, or looked for an app called "never mind".
// Words meant to be written down, sent or played ("Type I'm late, never mind") are content, not a change of mind.
const CONTENT=/^(?:(?:hey |ok |okay )?talby[,:]?\s+)?(?:(?:please|can you|could you)\s+)?(?:type|write|dictate|say|note|take (?:a |this )?note|add (?:a )?note|jot|tell|text|message|reply|answer|respond|send|email|e-mail|post|translate|spell|define|draft|rewrite|teach|remember|save|play|listen to|search|google|look up|find|rename|call it)\b/i;
const FILLER='(?:(?:oh|no|nope|wait|sorry|actually|um|uh|you know what)[\\s,.…]+)*';
const PHRASE="(?:never ?mind(?: that| it)?|forget (?:it|that|about it|about that|i said (?:it|that|anything))|scratch that|cancel that|leave it(?: alone| be)?|(?:please )?don['’]?t(?: do (?:it|that)| bother)?|(?:please )?do not(?: do (?:it|that))?)";
const TAIL=new RegExp(`^(.*?[\\p{L}\\p{N}].*?)(?:\\s*[,.;!?…–—-]+\\s*|\\s+(?=(?:no|wait|actually)\\b))${FILLER}(?:${PHRASE}|wait,? no|no,? wait|actually,? no)(?:[\\s,]+(?:thanks|thank you|please|talby))?[\\s.!?…]*$`,'iu');
function takenBack(text){
  if(typeof text!=='string'||text.length>260)return false;
  const match=TAIL.exec(text.trim());if(!match)return false;
  // At least a verb and something to do it to, so an answer such as "No, don't" keeps its own meaning.
  return match[1].trim().split(/\s+/).length>=2&&!CONTENT.test(match[1].trim());
}
module.exports={takenBack};
