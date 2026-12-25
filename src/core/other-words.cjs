'use strict';
// The same everyday request in the words different people use for it: "shut Chrome", "gimme Notepad", "screenshot this",
// "got the time?", "tomorrow at nine remind me to call Anna". Returns the plain wording, or null. The caller keeps it
// only when it becomes a real local action, so a sentence that merely looks similar is never rewritten.
const WHEN='(?:(?:today|tomorrow|tonight)(?: (?:morning|afternoon|evening|night))?|(?:on |next )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))?(?:,? ?(?:at|in|by) [\\w: ]{1,24}?)?';
const FAILS="(?:(?:is|are)(?:n'?t| not) (?:working|playing|coming out|on|responding|connecting)|(?:do|does)(?:n'?t| not) (?:work|play|connect|respond)|won'?t (?:work|play|connect|turn on)|(?:has |have )?(?:stopped|quit) working|(?:is|are) (?:broken|dead|gone|down|not right))(?: (?:any ?more|again|at all|properly|right now|today))?";
const broken=what=>`(?:why (?:is|are|do|does)(?:n'?t| not)? )?(?:the |my |this )?(?:${what}) ${FAILS}|why (?:is|are|do|does)(?:n'?t| not) (?:the |my |this )?(?:${what}) (?:working|playing|work|play|connecting|connect)|(?:fix|repair|troubleshoot) (?:the |my )?(?:${what})(?: problems?)?`;
const BROKEN=[
  [new RegExp(`^(?:${broken('sound|audio|speakers?|headphones|headset|earphones|earbuds|volume')}|(?:why (?:is there|do i have|have i got|am i getting) |there(?:'s| is) |i(?:'ve got| have| get|'m getting) )?no (?:sound|audio)(?: at all| coming out| on (?:my|this) (?:pc|computer|laptop))?|(?:why )?(?:i )?can(?:'t|not| not)(?: i)? hear anything|(?:i )?(?:lost|have lost) (?:the |my )?(?:sound|audio))$`,'i'),'check the sound'],
  [new RegExp(`^(?:${broken('internet|wi-?fi|network|connection|internet connection')}|(?:why is )?(?:the |my |this )?(?:internet|wi-?fi|connection)(?: is)? (?:so |really |very |super )?(?:slow|laggy|bad|unstable)(?: today| right now)?|(?:there(?:'s| is) |i have )?no (?:internet|wi-?fi)(?: connection)?)$`,'i'),'test my internet'],
  [new RegExp(`^(?:${broken('bluetooth')})$`,'i'),'open bluetooth settings'],
  [new RegExp(`^(?:${broken('printer')}|(?:the |my )?printer (?:won'?t|will not|doesn'?t) print|i can(?:'t|not) print)$`,'i'),'open printer settings'],
  [new RegExp(`^(?:${broken('mic|microphone')})$`,'i'),'nobody can hear me'],
  [new RegExp(`^(?:${broken('camera|webcam')})$`,'i'),'open camera settings']
];
// How far, and how long the way takes: from one place to another, or from here. Null when it is not about a journey.
const NOT_A_PLACE=/^(?:the |a |my )?(?:it|this|that|here|now|today|tomorrow|too|video|movie|film|song|timer|track|meeting|christmas|sun|moon|earth|mars|know|sleep|bed|work out|level|go|be|do)\b/i;
function howFar(said){
  const TRAVEL='(?:drive|walk|cycle|fly|get|travel)',s=said.trim();let m,from,to;
  if((m=new RegExp(`^how (?:far|long)(?: is it| does it take| will it take| is the (?:drive|walk|trip|flight|journey))?(?: to ${TRAVEL})? from (.{2,40}?) to (.{2,40})$`,'i').exec(s)))[,from,to]=m;
  else if((m=/^how far(?: away)? is (?!it\b)(.{2,50}?)(?: away)?(?: from (.{2,40}))?$/i.exec(s)))[,to,from]=m;
  else if((m=new RegExp(`^how far is it to (.{2,50}?)(?: from (.{2,40}))?$|^how long (?:(?:does|will|would) it take )?(?:to )?${TRAVEL} to (.{2,50}?)(?: from (.{2,40}))?$|^how long is the (?:drive|walk|trip|flight|journey) to (.{2,50}?)(?: from (.{2,40}))?$`,'i').exec(s))){to=m[1]||m[3]||m[5];from=m[2]||m[4]||m[6];}
  if(/^here$/i.test(from||''))from=null;
  if(!to||NOT_A_PLACE.test(to)||from&&NOT_A_PLACE.test(from))return said;
  return `how do i get ${from?`from ${from} `:''}to ${to}`;
}
// What is wrong, for a switch Talby already has (CAT-A440). The first that fits is the whole answer.
const COMPLAINTS=[
  [/^(?:(?:the |my )?caps ?lock (?:is |'s |has )?(?:got |gotten )?stuck(?: on)?|(?:my |the )?keyboard (?:(?:only |keeps |is )?(?:types?|typing|writes?|writing)(?: only| everything)?(?: in)?) (?:in )?(?:all )?(?:capitals?|caps|capital letters|big letters|uppercase)|(?:why (?:am i|is it) |i'm |everything i type is |it(?:'s| is| keeps) )(?:typing |writing )?(?:in )?(?:all )?(?:capitals|caps|uppercase|capital letters))$/i,'turn off caps lock'],
  [/^(?:why is )?(?:my |the )?(?:screen|display|monitor|laptop screen) (?:is |looks |has gone |went |turned |'s )?(?:so |too |all |a bit |really |very )*(?:yellow|orange|yellowish|warm|reddish)(?: now)?$/i,'open night light settings'],
  [/^(?:turn on|start|show|put on|switch on|enable|open|use)(?: the)? (?:live )?(?:captions|subtitles) for (?:everything|this|what i hear|the call|this call|my call)$|^(?:turn on|start|switch on|enable|show)(?: the)? live captions$/i,'open live captions'],
  [/^(?:stop|silence|mute|hide|kill|no more|enough|pause|block)(?: with)?(?: all)?(?: the| my| these| those| of these| windows)* (?:notifications?|pop[ -]?ups?|alerts)$/i,'open notification settings'],
];
const RULES=[
  [/^silence (?:the |my )?(?:computer|pc|laptop|sound|speakers)$/i,'mute'],
  [/^snip (?:a )?(?:part of )?(?:the |my )?screen$/i,'take a screenshot'],
  [/^how much (?:juice|charge|power) (?:is left|have i got|do i have(?: left)?)$/i,'how much battery is left'],
  [/^(?:go (?:back )?to |play )the (?:previous|last) (?:song|track)$/i,'previous track'],
  [/^find (?:me )?(?:a |some |cheap )?(flights? (?:to|from) .+)$/i,'search for $1'],
  [/^open (?:the )?bbc news$/i,'go to bbc.com/news'],
  // Said about the thing in front of you.
  [/^(?:take me|jump|skip|go) (?:(?:all )?the way )?to the (bottom|top)(?: of (?:the |this )?page)?$/i,'scroll to the $1'],
  [/^rename (?:this|that|the selected)(?: (?:file|folder))?$|^rename it$/i,'press f2'],
  [/^(?:tile|arrange) (?:my |the |these )?windows(?: side by side)?$/i,'split the screen'],
  [/^(?:write|compose|draft|send) (?:an? )?(?:new )?e-?mail to (.+)$/i,'email $1'],
  // Friendly words at the end that belong to the person, not the request.
  [/^(.{4,}?),? (?:mate|buddy|bro|bruh|dude|man|pal|love|my friend|will you|would you|can you|yeah|innit|thx|ta|cheers)$/i,'$1'],
  [/^(?:give me(?! an? | one )|count ?down(?: from)?|time) ((?:\d+|[a-z]+(?:[ -][a-z]+)?) (?:seconds?|minutes?|hours?))$/i,'set a timer for $1'],
  [/^(?:gimme|give me|get me|get up|fire up|boot up|bring up|pop open|crack open|pull up) (?:the |my )?(.+)$/i,'open $1'],
  [/^(?:shut down|shut(?! down)|exit|close out(?: of)?|end) (?:the |my )?(.+)$/i,'close $1'],
  [/^(?:make|put|blow up) (?:the )?(.+?) (?:in(?:to)? |on )?(?:full ?screen|big(?:ger)?|as big as (?:it goes|possible))$/i,'maximize $1'],
  [/^(?:screenshot|screen grab|screengrab|snapshot) (?:this|that|it|my screen|the screen|now)$|^(?:capture|grab|snap) (?:this|my screen|the screen)$/i,'take a screenshot'],
  [/^(?:have you )?(?:got|do you have) the time$|^(?:what|which) hour is it$|^what does the clock say$/i,'what time is it'],
  [/^(?:mute|silence|hush|shush) (?:it|that|this|everything|my (?:pc|computer|laptop))$|^(?:(?:turn|switch) )?(?:the )?(?:sound|audio) off$/i,'mute the sound'],
  [/^(?:unmute|un mute) (?:it|that|this|everything|my (?:pc|computer|laptop))$|^(?:(?:turn|switch) )?(?:the )?(?:sound|audio) (?:back )?on$/i,'unmute the sound'],
  [/^set (?:the|my) timer (?:to|at|on) (.+)$/i,'set a timer for $1'],
  [/^(?:search|search up) (?!for\b|the\b|my\b|this\b|in\b|on\b)((?:(?! (?:and|then) ).){3,})$/i,'search for $1'],
  [/^(?:run|can you get|could you get|get) (?:the |my )?(.+?)(?: going| running| up| started)?$/i,(all,app)=>/^(?:run )/i.test(all)||/ (?:going|running|up|started)$/i.test(all)?'open '+app:all],
  // Whatever is playing right now.
  [/^(?:pause|hold) (?:it|that|this)(?: one)?$/i,'pause'],
  [/^skip (?:it|that|this|this one|that one)$|^next one$|^(?:i )?(?:hate|don't like|do not like) this (?:song|one|track)$/i,'next song'],
  // Said about the sound or the screen, meant as a request.
  [/^(?:it's |it is |that's |that is |this is |the (?:sound|volume|music) is )?(?:way |much |a bit |a little )?too loud$/i,'turn the volume down'],
  [/^(?:it's |it is |that's |that is |the (?:sound|volume|music) is )?(?:way |much |a bit |a little )?too quiet$|^i can(?:'t|not| not) hear (?:it|this|that|the (?:music|video|sound))$|^(?:speak up|(?:talk|speak) (?:louder|up))(?: a (?:bit|little))?$/i,'turn the volume up'],
  [/^(?:speak|talk) (?:more quietly|quieter|softer|more softly)$/i,'turn the volume down'],
  // Something doesn't work: Talby looks for the reason (and fixes what it can) instead of explaining where to click.
  ...BROKEN,
  [/^brighten (?:up )?(?:the |my )?(?:screen|display|monitor)(?: (?:a (?:bit|little)|up))?$|^(?:the |my )?(?:screen|display) is (?:way |a bit |a little )?too dark$/i,'turn the brightness up'],
  [/^(?:dim|darken) (?:the |my )?(?:screen|display|monitor)(?: (?:a (?:bit|little)|down))?$|^(?:the |my )?(?:screen|display) is (?:way |a bit |a little )?too bright$/i,'turn the brightness down'],
  [/^(?:when|what time) (?:does|will|is) it (?:get(?:ting)? |be |going to be |going to get )?dark(?: (?:today|tonight|outside|here))*$/i,'when is sunset'],[/^(?:when|what time) (?:does|will) it get (?:light|bright)(?: (?:tomorrow|outside|here))*$/i,'what time is sunrise tomorrow'],
  [/^focus (?:time|mode|session)$|^(?:it's |it is )?time to focus$|^i (?:need|want) to focus$|^help me focus$/i,'start a focus session'],
  [/^(?:how many|which) (?:windows|apps|programs) (?:are|do i have) open(?: (?:right )?now)?$/i,'what windows are open'],
  [/^(?:put (?:the |it at )?)?half (?:the )?volume$|^volume (?:at |to )?half$/i,'set the volume to 50%'],
  [/^what(?:'s| is) it (?:like |looking like )?(?:outside|out there)$/i,"what's the weather"],
  // Said as a complaint, meant as a request (CAT-A410).
  [/^(?:it'?s|this is|the screen'?s|my screen'?s) (?:way |far |a bit |a little |just )?too (bright|dark)(?: (?:in )?here)?$/i,(_,what)=>/bright/i.test(what)?'turn the brightness down':'turn the brightness up'],
  [/^(?:brightness|screen brightness) (?:max|maximum|full|all the way up)$/i,'set the brightness to 100%'],[/^(?:brightness|screen brightness) (?:min|minimum|all the way down)$/i,'set the brightness to 0%'],
  [/^(?:the |this )?(?:text|writing|font|page|print)(?:'s| is) (?:way |far |a bit |a little |just )?too (?:small|tiny)(?: (?:to read|for me))?$|^i (?:can'?t|cannot) read (?:this|that|it)(?:,? it'?s too small)?$|^(?:this|it)(?:'s| is) too (?:small|tiny) to read$/i,'zoom in twice'],
  [/^(?:the |this )?(?:text|writing|font|page|print)(?:'s| is) (?:way |far |a bit |a little |just )?too (?:big|large|huge)$/i,'zoom out twice'],
  // "Full volume", said as a wish.
  [/^(?:(?:make|turn|put) (?:it|the (?:volume|sound)) (?:to |at )?)?full (?:volume|blast)$|^(?:turn|put) (?:it|the (?:volume|sound)) all the way up$|^volume all the way up$|^max (?:out )?(?:the )?volume$/i,'set the volume to 100%'],
  // The battery and the next song, asked the everyday way.
  [/^what(?:'s| is) (?:my|the) battery (?:at|level|percentage)(?: (?:right )?now)?$/i,'show battery'],
  [/^(?:play|skip to) the next (?:one|song|track)$/i,'next track'],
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
  [/^(?:add|give me|give it) (five|ten|fifteen|twenty|thirty|[1-9]\d?) (?:more )?(minutes?|mins?)$/i,'add $1 minutes to the timer'],
  // In a call, "mute me" means the call's own mute button.
  [/^mute (?:me|myself|my line|me in (?:the|this) (?:call|meeting))$/i,'click mute'],[/^un ?mute (?:me|myself|my line|me in (?:the|this) (?:call|meeting))$/i,'click unmute'],
  [/^(?:open|bring back|restore) (?:the |my )?(?:last|previous|closed|last closed) tab$/i,'reopen the last tab'],
  // The map answers how far and how long, with the traffic there is now.
  [/^how (?:far|long) .+$/i,howFar],
  [/^(?:what time (?:did i set|is) (?:the|my) (?:alarm|timer)(?: (?:for|set for|at))?|when (?:is|does) (?:the|my) (?:alarm|timer)(?: (?:set for|go off|ring|end))?|how long did i (?:say|set (?:the timer|it) for))$/i,'what are my timers'],
  [/^copy (?:that answer|your reply|that reply|the last (?:thing you said|answer|reply)|what you (?:just )?said)$/i,'copy your last answer'],
  [/^(?:find|show me) (?:the |my )?(photo|picture)s? (?:from|i took) (yesterday|today)$/i,'find $1s from $2'],
  // The file that just arrived.
  [/^(?:where (?:did|has) (?:the |my )?(?:last )?(?:download|file i (?:just )?downloaded)(?: go(?:ne)?)?|where(?:'s| is) (?:the |my )?(?:last |latest )?(?:download|file i (?:just )?downloaded)|(?:show|find)(?: me)? (?:the |my )?(?:last|latest|newest|most recent) (?:download|(?:file|thing) i (?:just )?downloaded)|what did i (?:just )?download last|what(?:'s| is| was) (?:the |my )?(?:last|latest) (?:download|(?:file|thing) i downloaded))$/i,'show the latest file in downloads'],
  [/^(?:open|show(?: me)?) (?:the )?(?:folder (?:with|of)|folder for) (?:all )?(?:the |my )?(screenshots|downloads|documents|pictures|photos|music|videos)(?: in it)?$/i,(all,name)=>'open my '+name.toLowerCase().replace('photos','pictures')+' folder'],
  // Small questions asked a shorter way.
  [/^what(?:'s| is| will be)? (?:the )?(?:date|day)(?: of the week)?(?: is it| will it be)? (?:in )?((?:\d{1,4}|an?|one|two|three|four|five|six|seven|eight|nine|ten|twelve) (?:days?|weeks?|months?|years?))(?: from (?:now|today))?$/i,'$1 from today'],
  [/^(?:call )?(?:it )?heads or tails$/i,'flip a coin'],[/^(?:give me |pick |choose |say )?(?:a )?random number$/i,'pick a number between 1 and 100'],
  [/^(lower|raise) the (?:music|sound|audio)$/i,(all,v)=>'turn the volume '+(/^l/i.test(v)?'down':'up')],[/^(?:pause|stop) (?:everything|all of it|all (?:the )?(?:music|media|videos?))$/i,'pause'],
  [/^open (?:an? |new |a new )?(?:incognito|private)(?: mode| browsing)?$/i,'open an incognito window'],
  // Everyday wordings found by the 24 Dec measure (tests/fresh-wordings.test.cjs).
  [/^(?:shrink|hide|clear) (?:everything|all of it)(?: down| away)?$/i,'show desktop'],
  [/^i (?:want|need) (?:the )?(bluetooth|wi-?fi|night light) (on|off)$/i,'turn $1 $2'],
  [/^what did i (?:write|jot|note) down(?: earlier| before| today)?$/i,'show my notes'],
  [/^(?:cross|tick|check) off (.+?)(?: (?:from|on) (?:my |the )?(?:list|to-?do list|tasks))?$/i,'mark $1 as done'],
  [/^(?:cross|strike) (.+?) off (?:my |the )?(?:list|to-?do list)$/i,'mark $1 as done'],
  [/^(?:save|grab) (?:what(?:'s| is) on (?:my |the )?screen|(?:my |the )?screen)(?: as (?:an? )?(?:image|picture|photo))?$/i,'take a screenshot'],
  [/^show (?:me )?today'?s downloads$/i,'show my downloads'],
  [/^(?:(?:i'm|i am) (?:stepping away|leaving|off),? )?lock (?:it|up)(?: up)?$/i,'lock my pc'],
  [/^is (?:my |the )?(disk|drive|storage) getting full$/i,'is my $1 full'],
  [/^read me (?:this|the) (page|article)$/i,'read this $1'],
  // Names said on their own.
  [/^(task manager|device manager|file explorer)$/i,'open $1'],[/^control panel$/i,'open control panel'],
  [/^(?:show |open )?(?:the |my )?clipboard history$/i,'show my clipboard history'],[/^(?:turn on |start |open )?(?:the )?live captions$/i,'turn on captions'],
  [/^(?:update|upgrade) (?:my |the |this )?(?:pc|computer|laptop|system)$/i,'check for updates'],
  [/^(turn on|turn off|switch on|switch off|show|hide|enable|disable|toggle) (?:the )?(?:subtitles|subs|closed captions|cc)$/i,'click subtitles'],
  [/^(?:navigate |take me |bring me )?to (?:the )?settings$|^how (?:do|can) i get to (?:the )?settings$/i,'open settings'],
  [/^(?:is|are) (?:the |my )?(?:battery|laptop battery|(?:laptop|pc|computer)(?:'s)? battery) (?:low|running low|almost empty|dying|full|charged|charging|ok|okay)$/i,'how much battery is left'],
  [/^(?:the |my )?(printer|sound|display|mouse|keyboard|privacy|notification|bluetooth|wi-?fi|network|battery|storage|language|camera|microphone) settings$/i,'open $1 settings'],
  // Ways to a place.
  [/^(?:take|drive|navigate|get) me (home|to work)$|^(?:(?:show me |get )?(?:the )?(?:directions|route|way|traffic) )(home|to work)$/i,(all,a,b)=>'directions to '+(a||b).replace(/^to /i,'')],
  // Things to look at.
  [/^(?:(?:show|find|get|give)(?: me)? |look up |i want to see |can i see )?(?:some |a few |a )?(?:pictures?|images?|photos?|pics?) of (?!(?:me|us|my|our|mine|this|that|it|him|her|them|the (?:screen|page|window|family|kids))\b)(.{2,80})$/i,'search images for $1'],
  [/^find (?:me )?(?:a |some )?(recipes?|ideas?|tips|instructions|directions) (for|to|on) (.+)$/i,'search for $1 $2 $3'],
  [/^(?:watch|put on|show me) (?!(?:for|out|my|this|that|it|some|a few)\b)(.+) on youtube$/i,'play $1 on youtube'],
  [/^how many ([a-z]+) (?:is|are|in) (\d+(?:\.\d+)?) ([a-z]+)$/i,'how much is $2 $3 in $1'],
  // "Turn on Spotify", "switch off Chrome": kept only when it is an app Talby knows.
  [/^(?:turn|switch) on (?:the |my )?(.+)$/i,'open $1'],[/^(?:turn|switch) off (?:the |my )?(.+)$/i,'close $1'],
  [new RegExp('^('+WHEN+'),? remind me (?:to |that |about )?(.+)$','i'),(all,when,what)=>when.trim()?'remind me to '+what+' '+when.trim():all]
];
// Said this way, the request already routes somewhere else (an uninstall page, a window called "tab i shut"),
// so it is reworded before anything reads it.
const FIRST=[
  [/^(?:give me|start|do|run) (?:an? )?([\w-]+)[ -](second|minute|hour) (?:countdown|timer)[.!?]*$/i,'set a timer for $1 $2s'],
  [/^shut (?:it all|everything) down (in .+?)[.!?]*$/i,'shut down $1'],
  [/^get rid of (?:the |my )?(.+?) window([.!?]*)$/i,'close $1$2'],
  [/^(?:bring back|reopen|restore) (?:the |that )?tab (?:that )?i (?:just )?(?:shut|closed)[.!?]*$/i,'reopen closed tab'],
  // Wordings that did something else than asked (CAT-A555): “kill the audio” closed a window, “move on to another tune” moved a file.
  [/^(?:(?:please )?(?:kill|cut) (?:the )?(?:audio|sound)|no sound,? please|i need silence(?: right now)?)([.!]*)$/i,'mute$1'],
  [/^(?:move on|skip|jump) (?:on )?to (?:another|the next) (?:tune|song|track)([.!]*)$/i,'next song$1'],
  [/^capture what (?:i'm|i am|im) (?:seeing|looking at)([.!]*)$/i,'take a screenshot$1'],
  [/^(bring up|open|start|launch) (?:the )?(notepad|calculator|paint) thing(?:y|ie)?([.!]*)$/i,'open $2$3'],
  [/^(?:highlight|select) (?:the )?(?:entire|whole) (?:thing|lot)([.!]*)$/i,'select all$1'],
  [/^duplicate (?:the |my )?selection(?: (?:to|into) (?:the )?(?:memory|clipboard))?([.!]*)$/i,'copy$1'],
  [/^show me (?:my )?downloaded (?:files|stuff)([.!]*)$/i,'open downloads$1'],
  [/^(?:switch|change|go) to (?:the )?(?:night|dark) (?:look|theme)([.!]*)$/i,'turn on dark mode$1']
];
const readFirst=text=>FIRST.reduce((out,[from,to])=>out.replace(from,to),text);

function otherWords(text){
  if(typeof text!=='string'||text.length>200)return null;
  const clean=text.trim().replace(/[’‘]/g,"'").replace(/[.!?]+$/,'').replace(/\s+/g,' ');let out=clean;
  const wrong=COMPLAINTS.find(([from])=>from.test(clean));if(wrong)return wrong[1]===clean.toLowerCase()?null:wrong[1];
  for(const [from,to] of RULES)out=out.replace(from,to);
  return out!==clean?out:null;
}
module.exports={otherWords,readFirst};
