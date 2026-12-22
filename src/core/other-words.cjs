'use strict';
// The same everyday request in the words different people use for it: "shut Chrome", "gimme Notepad", "screenshot this",
// "got the time?", "tomorrow at nine remind me to call Anna". Returns the plain wording, or null. The caller keeps it
// only when it becomes a real local action, so a sentence that merely looks similar is never rewritten.
const WHEN='(?:(?:today|tomorrow|tonight)(?: (?:morning|afternoon|evening|night))?|(?:on |next )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))?(?:,? ?(?:at|in|by) [\\w: ]{1,24}?)?';
const RULES=[
  // Friendly words at the end that belong to the person, not the request.
  [/^(.{4,}?),? (?:mate|buddy|bro|bruh|dude|man|pal|love|my friend|will you|would you|can you|yeah|innit|thx|ta|cheers)$/i,'$1'],
  [/^(?:gimme|give me|get me|get up|fire up|boot up|bring up|pop open|crack open|pull up) (?:the |my )?(.+)$/i,'open $1'],
  [/^(?:shut down|shut(?! down)|exit|close out(?: of)?|end) (?:the |my )?(.+)$/i,'close $1'],
  [/^(?:make|put|blow up) (?:the )?(.+?) (?:in(?:to)? |on )?(?:full ?screen|big(?:ger)?|as big as (?:it goes|possible))$/i,'maximize $1'],
  [/^(?:screenshot|screen grab|screengrab|snapshot) (?:this|that|it|my screen|the screen|now)$|^(?:capture|grab|snap) (?:this|my screen|the screen)$/i,'take a screenshot'],
  [/^(?:have you )?(?:got|do you have) the time$|^(?:what|which) hour is it$|^what does the clock say$/i,'what time is it'],
  [/^(?:mute|silence|hush|shush) (?:it|that|this|everything|my (?:pc|computer|laptop))$|^(?:turn|switch) (?:the )?(?:sound|audio) off$|^no sound$/i,'mute the sound'],
  [/^(?:unmute|un mute) (?:it|that|this|everything|my (?:pc|computer|laptop))$|^(?:turn|switch) (?:the )?(?:sound|audio) (?:back )?on$/i,'unmute the sound'],
  [/^set (?:the|my) timer (?:to|at|on) (.+)$/i,'set a timer for $1'],
  [/^(?:search|search up) (?!for\b|the\b|my\b|this\b|in\b|on\b)((?:(?! (?:and|then) ).){3,})$/i,'search for $1'],
  [new RegExp('^('+WHEN+'),? remind me (?:to |that |about )?(.+)$','i'),(all,when,what)=>when.trim()?'remind me to '+what+' '+when.trim():all]
];
function otherWords(text){
  if(typeof text!=='string'||text.length>200)return null;
  const clean=text.trim().replace(/[.!?]+$/,'').replace(/\s+/g,' ');let out=clean;
  for(const [from,to] of RULES)out=out.replace(from,to);
  return out!==clean?out:null;
}
module.exports={otherWords};
