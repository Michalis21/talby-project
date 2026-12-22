'use strict';
// How long to keep listening after someone goes quiet. The speech engine only knows a few command shapes, so it
// used to wait 1.4 seconds after most requests. Talby's own parser knows far more: when the words heard so far are
// already a whole request it can do, waiting longer is wasted time. The engine still refuses to hurry when the words
// promise more ("open Spotify and", "remind me to"), and any new sound starts the wait again.
// Not shorter: people pause for about this long before "no, never mind".
const READY=0.9;
// Changing your mind is a whole request too, although on its own it parses as a question back: "No, never mind",
// "No, make it thirty". Only a number, because "no, I meant the" may still be on its way to a name.
const {says}=require('./second-thought.cjs');
const NEW_NUMBER=/^(?:(?:no|nope|wait|actually|sorry|oops)[,.! ]+)+(?:i meant|i mean|make (?:it|that)|i said)[, ]+(?:to )?(?:\d{1,4}|five|ten|fifteen|twenty|thirty|forty|forty[- ]five|fifty|sixty)(?: ?%| percent| (?:seconds?|minutes?|hours?))?[.!]?$/i;
// Not understood yet, or a question back: the person may still be on their way there.
const OPEN=new Set(['clarify','blocked','listen','preference']);
function readyPause(text,interpret){
  const words=String(text||'').trim();
  if(!words||words.length>200||/[,…-]$/.test(words))return null;
  if(says(words)||NEW_NUMBER.test(words))return READY;
  let intent;try{intent=interpret(words);}catch{return null;}
  const type=intent?.type;if(!type||OPEN.has(type))return null;
  // A question for the AI ends when it sounds like one; anything else may be the start of a longer thought.
  if(type==='ai')return /\?$/.test(words)&&words.split(/\s+/).length>=4?READY:null;
  return READY;
}
module.exports={readyPause,READY};
