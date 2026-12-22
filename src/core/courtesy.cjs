'use strict';
// "Okay, um, skip the ad for me, thanks" asks for the same thing as "skip the ad" (CAT-A613). The words around a request are taken off
// before it is understood, but never out of something that is to be typed, saved or sent.
const LEAD=/^\s*(?:(?:(?:okay|ok|um+|uh+|erm+|alright|so|well)\b[,.]?|(?:(?:hey|ok|okay) )?talby\b[,:!]?|hey talby\b[,:!]?)\s+)+(?=\S+\s+\S|\S{3,})/i;
const TAIL=/(?:[\s,]+(?:for me|please|thanks|thank you|cheers))+(?=[.!?]*$)/i;
// What follows these words is the content itself: its ending stays unless it is in quotes of its own.
const CARRIES=/^\s*(?:(?:please|can you|could you|would you)\s+)*(?:type|write|enter|dictate|say|tell|reply|send|text|message|e-?mail|note|save|add|put|jot|remind|search|google|look up|find|play|compose|draft|ask|translate|call|name|rename|create|make)\b/i;
const bare=text=>String(text).replace(LEAD,'');
// A name given to a file or to something saved is not content, and neither is what a report is about.
const NAMES=/^\s*(?:(?:please|can you|could you|would you)\s+)*(?:rename|save (?:this|what i just did|my open apps|the copied text|the file)\b|write (?:me )?(?:a )?research report)/i;
function courtesy(text){
  if(typeof text!=='string')return {lead:text,tail:null};
  const lead=bare(text),m=TAIL.exec(lead);
  if(!m)return {lead,tail:null};
  const quoted=/["“][^"”]*["”]/.test(lead)&&!/["“”]/.test(lead.slice(m.index));
  if(CARRIES.test(lead)&&!NAMES.test(lead)&&!quoted)return {lead,tail:null};
  const end=lead.slice(m.index+m[0].length);
  return {lead,tail:lead.slice(0,m.index)+end};
}
module.exports={courtesy};
