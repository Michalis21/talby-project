'use strict';
// The same everyday request in the words different people use for it: "shut Chrome", "gimme Notepad", "screenshot this",
// "got the time?", "tomorrow at nine remind me to call Anna". Returns the plain wording, or null. The caller keeps it
// only when it becomes a real local action, so a sentence that merely looks similar is never rewritten.
const WHEN='(?:(?:today|tomorrow|tonight)(?: (?:morning|afternoon|evening|night))?|(?:on |next )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))?(?:,? ?(?:at|in|by) [\\w: ]{1,24}?)?';
const RULES=[
  // Friendly words at the end that belong to the person, not the request.
  [/^(.{4,}?),? (?:mate|buddy|bro|bruh|dude|man|pal|love|my friend|will you|would you|can you|yeah|innit|thx|ta|cheers)$/i,'$1'],
  [/^(?:give me(?! an? | one )|count ?down(?: from)?|time) ((?:\d+|[a-z]+(?:[ -][a-z]+)?) (?:seconds?|minutes?|hours?))$/i,'set a timer for $1'],
  [/^(?:gimme|give me|get me|get up|fire up|boot up|bring up|pop open|crack open|pull up) (?:the |my )?(.+)$/i,'open $1'],
  [/^(?:shut down|shut(?! down)|exit|close out(?: of)?|end) (?:the |my )?(.+)$/i,'close $1'],
  [/^(?:make|put|blow up) (?:the )?(.+?) (?:in(?:to)? |on )?(?:full ?screen|big(?:ger)?|as big as (?:it goes|possible))$/i,'maximize $1'],
  [/^(?:screenshot|screen grab|screengrab|snapshot) (?:this|that|it|my screen|the screen|now)$|^(?:capture|grab|snap) (?:this|my screen|the screen)$/i,'take a screenshot'],
  [/^(?:have you )?(?:got|do you have) the time$|^(?:what|which) hour is it$|^what does the clock say$/i,'what time is it'],
  [/^(?:mute|silence|hush|shush) (?:it|that|this|everything|my (?:pc|computer|laptop))$|^(?:turn|switch) (?:the )?(?:sound|audio) off$|^no sound$/i,'mute the sound'],
  [/^(?:unmute|un mute) (?:it|that|this|everything|my (?:pc|computer|laptop))$|^(?:turn|switch) (?:the )?(?:sound|audio) (?:back )?on$/i,'unmute the sound'],
  [/^set (?:the|my) timer (?:to|at|on) (.+)$/i,'set a timer for $1'],
  [/^(?:search|search up) (?!for\b|the\b|my\b|this\b|in\b|on\b)((?:(?! (?:and|then) ).){3,})$/i,'search for $1'],
  [/^(?:run|can you get|could you get|get) (?:the |my )?(.+?)(?: going| running| up| started)?$/i,(all,app)=>/^(?:run )/i.test(all)||/ (?:going|running|up|started)$/i.test(all)?'open '+app:all],
  // Whatever is playing right now.
  [/^(?:pause|hold) (?:it|that|this)(?: one)?$/i,'pause'],
  [/^skip (?:it|that|this|this one|that one)$|^next one$|^(?:i )?(?:hate|don't like|do not like) this (?:song|one|track)$/i,'next song'],
  // Said about the sound or the screen, meant as a request.
  [/^(?:it's |it is |that's |that is |this is |the (?:sound|volume|music) is )?(?:way |much |a bit |a little )?too loud$/i,'turn the volume down'],
  [/^(?:it's |it is |that's |that is |the (?:sound|volume|music) is )?(?:way |much |a bit |a little )?too quiet$|^i can(?:'t|not| not) hear (?:it|this|that|anything|the (?:music|video|sound))$/i,'turn the volume up'],
  [/^brighten (?:up )?(?:the |my )?(?:screen|display|monitor)(?: (?:a (?:bit|little)|up))?$|^(?:the |my )?(?:screen|display) is (?:way |a bit |a little )?too dark$/i,'turn the brightness up'],
  [/^(?:dim|darken) (?:the |my )?(?:screen|display|monitor)(?: (?:a (?:bit|little)|down))?$|^(?:the |my )?(?:screen|display) is (?:way |a bit |a little )?too bright$/i,'turn the brightness down'],
  [/^(?:put (?:the |it at )?)?half (?:the )?volume$|^volume (?:at |to )?half$/i,'set the volume to 50%'],
  [/^what(?:'s| is) it (?:like |looking like )?(?:outside|out there)$/i,"what's the weather"],
  // Timers and reminders without the word.
  [/^(?:let me know|tell me|alert me|buzz me|shout) when ((?:\d+|[a-z]+(?:[ -][a-z]+)?) (?:seconds?|minutes?|hours?)) (?:are|is|have|has) (?:up|over|gone|passed|gone by)$/i,'set a timer for $1'],
  [/^(?:set|start) (?:a|an|my|the) [a-z]+ timer (?:for|of|to) (.+)$/i,'set a timer for $1'],
  [/^(?:ping|nudge|poke|buzz|alert|text) me in ((?:\d+|[a-z]+(?:[ -][a-z]+){0,3}?) (?:seconds?|minutes?|hours?))$/i,'set a timer for $1'],
  [/^(?:ping|nudge|poke|buzz|alert) me (.+)$/i,'remind me $1'],
  [/^(?:don'?t let me forget|make sure (?:i |that i )?(?:don'?t forget|remember)|do not let me forget) (to|about) (.+)$/i,'remind me $1 $2'],
  [/^(remind me (?:to|about) .+ in) (five|ten|fifteen|twenty|thirty|forty|\d{1,2})$/i,'$1 $2 minutes'],
  // A bare number is minutes, as everybody means it. Under five could be hours, so that is still asked.
  [/^((?:set |start )?(?:a |an |the |my )?timer (?:for|of)) (five|ten|fifteen|twenty|thirty|forty|forty[ -]five|fifty|sixty|[5-9]|[1-9]\d|1\d\d)$/i,'$1 $2 minutes'],
  [/^remind me in (five|ten|fifteen|twenty|thirty|forty|forty[ -]five|fifty|sixty|[5-9]|[1-9]\d|1\d\d) (to|about) (.+)$/i,'remind me in $1 minutes $2 $3'],
  [/^(?:wake me(?: up)?|get me up) in (five|ten|fifteen|twenty|thirty|forty|forty[ -]five|fifty|sixty|[5-9]|[1-9]\d|1\d\d)(?: minutes?)?$/i,'set an alarm in $1 minutes'],
  [/^(add|give it|put) (five|ten|fifteen|twenty|thirty|forty|forty[ -]five|fifty|sixty|[5-9]|[1-9]\d|1\d\d) (?:more )?(?:to|on) (?:the|my) timer$/i,'add $2 minutes to the timer'],
  [/^close (?:this|that|it)(?: one)?(?: down| now)$|^close this$/i,'close this window'],
  [/^(?:empty|clear|clean(?: out)?) (?:the |my )?(?:bin|trash|rubbish|garbage|recycling)(?: can)?$/i,'empty the recycle bin'],
  // Things to look at.
  [/^find (?:me )?(?:a |some )?(recipes?|ideas?|tips|instructions|directions) (for|to|on) (.+)$/i,'search for $1 $2 $3'],
  [/^(?:watch|put on|show me) (?!(?:for|out|my|this|that|it|some|a few)\b)(.+) on youtube$/i,'play $1 on youtube'],
  [/^how many ([a-z]+) (?:is|are|in) (\d+(?:\.\d+)?) ([a-z]+)$/i,'how much is $2 $3 in $1'],
  [new RegExp('^('+WHEN+'),? remind me (?:to |that |about )?(.+)$','i'),(all,when,what)=>when.trim()?'remind me to '+what+' '+when.trim():all]
];
function otherWords(text){
  if(typeof text!=='string'||text.length>200)return null;
  const clean=text.trim().replace(/[.!?]+$/,'').replace(/\s+/g,' ');let out=clean;
  for(const [from,to] of RULES)out=out.replace(from,to);
  return out!==clean?out:null;
}
module.exports={otherWords};
