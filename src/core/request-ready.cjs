'use strict';
// How long to keep listening after someone goes quiet. The speech engine only knows a few command shapes, so it
// used to wait 1.4 seconds after most requests. Talby's own parser knows far more: when the words heard so far are
// already a whole request it can do, waiting longer is wasted time. The engine still refuses to hurry when the words
// promise more ("open Spotify and", "remind me to"), and any new sound starts the wait again.
// Not shorter: people pause for about this long before "no, never mind".
const READY=0.9;
// Music, sound and window controls are done and undone in a moment, and nobody thinks half-way through "mute the sound".
// The words are ready about this long after the last one, so this is the whole wait.
const QUICK=0.5;
// A question answered on the spot changes nothing: if there was more to say, the next sentence simply asks it (CAT-A379).
const ANSWER=0.6;
const ANSWERS=new Set(['calculation','weather','news','define','now-playing','timer-list','briefing']),STATUS=new Set(['battery','disk','ip','internet','health','memory','uptime','cpu','screen','computer-name','windows-version','state']);
// "Thanks. Now open Spotify": a kind word is often the start of the next request.
const COURTEOUS=/^(?:thank|thanks|cheers|sorry|great|good|nice|well done|ok|okay|hello|hi|hey)\b/i;
const CONTROLS=new Set(['mute','unmute','volume-set','volume-up','volume-down','volume-max','brightness-set','brightness-up','brightness-down']);
const WINDOWS=new Set(['maximize','minimize','restore','focus','return']);
// "Turn the volume down" is often on its way to "to thirty percent".
const MORE=/\b(?:up|down)[.!]?$/i;
function control(intent,words){
  if(words.split(/\s+/).length>8)return false;
  if(intent.type==='media')return true;
  if(intent.type==='system')return CONTROLS.has(intent.control)&&!(MORE.test(words)&&/^(?:please )?turn\b/i.test(words));
  return intent.type==='show-desktop'||intent.type==='window'&&WINDOWS.has(intent.op);
}
// Changing your mind is a whole request too, although on its own it parses as a question back: "No, never mind",
// "No, make it thirty". Only a number, because "no, I meant the" may still be on its way to a name.
const {says}=require('./second-thought.cjs');
const NEW_NUMBER=/^(?:(?:no|nope|wait|actually|sorry)[,.! ]+)+(?:i meant|i mean|make (?:it|that)|i said)[, ]+(?:to )?(?:\d{1,4}|five|ten|fifteen|twenty|thirty|forty|forty[- ]five|fifty|sixty)(?: ?%| percent| (?:seconds?|minutes?|hours?))?[.!]?$/i;
// Not understood yet, or a question back: the person may still be on their way there.
const OPEN=new Set(['clarify','blocked','listen','preference']);
function readyPause(text,interpret){
  const words=String(text||'').trim();
  if(!words||words.length>200||/[,…-]$/.test(words))return null;
  if(says(words)||NEW_NUMBER.test(words))return READY;
  let intent;try{intent=interpret(words);}catch{return null;}
  const type=intent?.type;if(!type||OPEN.has(type))return null;
  if(control(intent,words))return QUICK;
  if(type==='calculation'&&!intent.result)return null; // "what is 5 plus"
  if(COURTEOUS.test(words))return READY;
  if(ANSWERS.has(type)||type==='system'&&STATUS.has(intent.control))return ANSWER;
  // A question for the AI ends when it sounds like one; anything else may be the start of a longer thought.
  if(type==='ai')return /\?$/.test(words)&&words.split(/\s+/).length>=4?READY:null;
  return READY;
}
module.exports={readyPause,READY,QUICK,ANSWER};
