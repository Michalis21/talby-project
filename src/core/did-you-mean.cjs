'use strict';
// A short command that was not understood but sounds very nearly like one is asked about, never run (CAT-A454):
// “Did you mean ‘Lock my computer’?” A “yes” runs it. Questions and conversation go to the AI as before.
const {alike}=require('./sounds-like.cjs');

const EVERYDAY=['Scroll down','Scroll up','Go back','Go forward','Close this tab','New tab','Refresh the page','Zoom in','Zoom out','Undo that','Copy that','Paste',
  'Mute the sound','Volume up','Volume down','Pause the music','Pause the video','Resume the music','Skip this song','Next song','Previous song',
  'Lock my computer','Take a screenshot','Show my downloads','Show my desktop','Turn on dark mode','Turn off dark mode','What time is it','Read my notes','Show my reminders'];
const APP_VERBS=['Open','Close','Maximize','Minimize','Switch to'];
// How people start talking, not commanding: these stay conversation.
const TALK=/^(?:i|i'm|im|you|we|he|she|they|it|it's|that's|this is|what(?! time)|why|how|who|when|where|which|can|could|would|should|do|does|did|is|are|am|will|tell|explain|thank|thanks|hello|hi|hey|good|yes|yeah|no|okay|ok|nice|great|cool|wow|sorry|please)\b/i;
// Measured on 450 accented clips: 15 right guesses, 1 wrong one (only a question), against everyday chat.
const LEAST=0.74,LEAD=0.04;
const YES=/^(?:yes|yeah|yep|yup|sure|ok|okay|correct|right|do it|yes please|that's right|that one)[.!]*$/i,NO=/^(?:no|nope|no thanks|wrong|not that)[.!]*$/i;
const tidy=text=>String(text||'').trim().replace(/[.!,;]+$/,'').replace(/\s+/g,' ');

function didYouMean(text,{apps=[]}={}){
  const said=tidy(text);
  if(said.length<4||said.length>40||/[?\d:/\\@]|\bme\b/i.test(said)||TALK.test(said))return null;
  const words=said.split(' ').length;if(words>5)return null;
  const names=[...new Set(apps)].filter(n=>typeof n==='string'&&n.length>1&&n.length<=30).slice(0,200);
  const choices=[...EVERYDAY,...names.flatMap(name=>APP_VERBS.map(verb=>verb+' '+name))];
  let best=null,top=0,second=0;
  for(const choice of choices){
    // Commands keep their shape: a guess with two words more or fewer is another sentence.
    if(Math.abs(choice.split(' ').length-words)>1)continue;
    const score=alike(said,choice);
    if(score>top){second=top;top=score;best=choice;}else if(score>second)second=score;
  }
  return best&&top>=LEAST&&top-second>=LEAD&&said.toLowerCase()!==best.toLowerCase()?{command:best,score:top}:null;
}
const answerTo=text=>{const said=String(text||'').trim();return YES.test(said)?'yes':NO.test(said)?'no':null;};
const question=(command,heard)=>({type:'clarify',message:`Did you mean “${command}”? Answer yes, or just say it again.`,clarification:{kind:'meant',slots:{command,...(heard?{heard:String(heard).slice(0,60)}:{})}}});
module.exports={didYouMean,answerTo,question,EVERYDAY};
