'use strict';
// Everyday words for controlling Talby itself, said while it works or between requests.
// "Pause what you're doing" pauses a running workflow at its next safe checkpoint;
// "continue where you left off" resumes it; "let me type this" moves to the keyboard;
// "keep listening for my next instruction" opens the microphone for the next request.
// A bare "pause" or "continue" stays a media key unless a workflow is paused (see main).
const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[’']/g,"'").replace(/[.!?,;]+$/,'').replace(/\s+/g,' ').trim();
const LEAD="(?:(?:ok(?:ay)?|hey talby|talby|please|wait|hold on)[, ]+)*";
const PAUSE=new RegExp(`^${LEAD}(?:please )?(?:pause|hold|halt) (?:what you(?:'re| are) doing|whatever you(?:'re| are) doing|(?:the|this|that|your|my) (?:task|workflow|plan|work|steps?)|(?:the |this )?workflow|here|there|for (?:a|one) (?:sec(?:ond)?|moment|minute))(?: (?:for now|please|for a (?:sec(?:ond)?|moment|minute)))?$|^(?:σταματα|παυσε|κανε παυση)(?: προσωρινα)? (?:αυτο που κανεις|τη (?:δουλεια|ροη εργασιας|εργασια))$`);
const RESUME=new RegExp(`^${LEAD}(?:please )?(?:resume|continue|carry on|keep going|go on|pick up)(?: (?:(?:with )?(?:the |my |your |this )?(?:task|workflow|plan|work|steps)|what you were doing|where you left off|from where you (?:left off|stopped)|from the checkpoint))$|^(?:συνεχισε απο εκει που (?:εμεινες|σταματησες)|συνεχισε (?:τη (?:δουλεια|ροη εργασιας|εργασια)|αυτο που εκανες))$`);
const BARE_RESUME=/^(?:ok(?:ay)?[, ]+)?(?:continue|resume|carry on|keep going|go on|συνεχισε)(?: please)?$/;
const TYPING=/^(?:(?:ok(?:ay)?|actually|wait)[, ]+)?(?:let me type(?: (?:this|it|that|instead|my (?:request|question)))?|i(?:'ll| will) type(?: (?:this|it|that|instead))?|(?:i want to|i'd (?:rather|like to)|i would (?:rather|like to)) type(?: (?:this|it|that|instead))?|type instead|switch to (?:typing|text|the keyboard|keyboard)|use the keyboard(?: instead)?)$|^(?:θα το γραψω|θελω να (?:το )?γραψω|ας (?:το )?γραψω|το γραψω|γραφω)(?: (?:εγω|καλυτερα))?$/;
const KEEP=/^(?:(?:ok(?:ay)?|please)[, ]+)?(?:keep listening|stay listening|keep the (?:mic|microphone) (?:on|open)|(?:i(?:'ve| have) )?(?:got )?(?:another|one more|a follow[- ]up) (?:request|question|thing|instruction)|listen for my next (?:instruction|request|question|command))(?: (?:for|to) my next (?:instruction|request|question|command))?(?: please)?$|^(?:συνεχισε να ακους|μεινε να ακους|ακου με (?:κι )?αλλο)$/;
function sessionControl(text){
  const s=fold(text);
  if(!s||s.length>120)return null;
  if(PAUSE.test(s))return 'pause';
  if(RESUME.test(s))return 'resume';
  if(BARE_RESUME.test(s))return 'resume-if-paused';
  if(TYPING.test(s))return 'typing';
  if(KEEP.test(s))return 'listen';
  return null;
}
module.exports={sessionControl};
