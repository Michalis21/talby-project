'use strict';
const {clockTime}=require('./clock.cjs');
const {rx}=require('./rx.cjs');
// Keys and scrolling for the app in front: "press Enter", "scroll down", "save this file",
// "zoom in", "go back". The same everyday controls Windows Voice Access offers, without
// turning on a separate mode. Only a fixed list of keys and shortcuts is allowed: nothing
// here can sign out, close Windows, switch users or open the Task Manager. The system
// helper re-checks that the same window is still in front and refuses password managers
// and sign-in screens before it presses anything.

const MAX_REPEAT=20;
// Virtual-key codes the helper accepts. Names are what people say.
const KEYS=Object.freeze({
  enter:0x0D,escape:0x1B,tab:0x09,space:0x20,backspace:0x08,delete:0x2E,home:0x24,end:0x23,
  'page up':0x21,'page down':0x22,up:0x26,down:0x28,left:0x25,right:0x27,
  ...Object.fromEntries(Array.from({length:12},(_,i)=>['f'+(i+1),0x70+i])),
  ...Object.fromEntries([...'abcdefghijklmnopqrstuvwxyz'].map(c=>[c,c.toUpperCase().charCodeAt(0)])),
  ...Object.fromEntries([...'0123456789'].map(c=>[c,c.charCodeAt(0)])),
  plus:0xBB,minus:0xBD,
});
const MODIFIERS=Object.freeze({ctrl:0x11,shift:0x10,alt:0x12});
// Shortcuts that act on Windows itself rather than the app in front are never sent.
const FORBIDDEN=new Set(['alt+f4','ctrl+alt+delete','ctrl+shift+escape','alt+tab','ctrl+alt+tab','alt+escape','alt+space']);
const KEY_WORDS=[[/^(?:enter|return)(?: key)?$/,'enter'],[/^(?:escape|esc)(?: key)?$/,'escape'],[/^tab(?: key)?$/,'tab'],[/^(?:space|spacebar|space bar)$/,'space'],[/^(?:backspace|back space)$/,'backspace'],[/^(?:delete|del)(?: key)?$/,'delete'],[/^home(?: key)?$/,'home'],[/^end(?: key)?$/,'end'],[/^page ?up$/,'page up'],[/^page ?down$/,'page down'],[/^(?:the )?(up|down|left|right)(?: arrow)?(?: key)?$/,null],[/^f ?([1-9]|1[0-2])$/,null],[/^([a-z0-9])$/,null],[/^(?:plus|equals)$/,'plus'],[/^(?:minus|dash|hyphen)$/,'minus']];
const MOD_WORDS={ctrl:'ctrl',control:'ctrl',shift:'shift',alt:'alt'};
const COUNT_WORDS={once:1,twice:2,'two times':2,'three times':3,'four times':4,'five times':5,'ten times':10};

function keyName(word){
  for(const [re,name] of KEY_WORDS){const m=word.match(re);if(!m)continue;if(name)return name;return re.source.startsWith('^f')?'f'+m[1]:m[1];}
  return null;
}
// "ctrl s", "control+shift+t", "alt left arrow" → {mods:['ctrl'],key:'s'}
function parseCombo(text){
  const parts=text.replace(/\s*\+\s*/g,' ').trim().split(/\s+/),mods=[];
  while(parts.length>1&&MOD_WORDS[parts[0]]){const m=MOD_WORDS[parts.shift()];if(!mods.includes(m))mods.push(m);}
  const key=keyName(parts.join(' '));
  if(!key)return null;
  return {mods:['ctrl','shift','alt'].filter(m=>mods.includes(m)),key};
}
const comboName=({mods,key})=>[...mods,key].join('+');

// Everyday names for shortcuts. Each maps to the standard Windows shortcut.
const NAMED=[
  [/^(?:scratch|delete|undo) that(?: last (?:word|sentence|line))?$/,{mods:['ctrl'],key:'z'},'Scratch that'],
  [/^cut(?: (?:it|that|this|the selection|the selected text))?$/,{mods:['ctrl'],key:'x'},'Cut'],
  [/^copy(?: (?:the selection|the selected text|selection))?$/,{mods:['ctrl'],key:'c'},'Copy'],
  [/^(?:make (?:it|that|this) |turn (?:it|that|this) )?bold(?: (?:it|that|this))?$/,{mods:['ctrl'],key:'b'},'Bold'],
  [/^(?:make (?:it|that|this) |turn (?:it|that|this) )?italic(?:s)?(?: (?:it|that|this))?$/,{mods:['ctrl'],key:'i'},'Italic'],
  [/^(?:make (?:it|that|this) |turn (?:it|that|this) )?underline(?:d)?(?: (?:it|that|this))?$/,{mods:['ctrl'],key:'u'},'Underline'],
  [/^undo (?:the )?typing$/,{mods:['ctrl'],key:'z'},'Undo typing'],
  [/^delete (?:that|the last|the previous) word$/,{mods:['ctrl'],key:'backspace'},'Delete the last word'],
  [/^(?:insert |add |start )?(?:a )?new (?:line|paragraph)$/,{mods:[],key:'enter'},'New line'],
  [/^save(?: (?:this|it|that)|(?: (?:this|the|my) (?:file|document|page|work|changes)))?(?: now)?$/,{mods:['ctrl'],key:'s'},'Save'],
  [/^print(?: (?:this|it|that|(?:this|the) (?:page|document|file|email)))?$/,{mods:['ctrl'],key:'p'},'Print'],
  [/^select (?:all|everything)(?: (?:the |of the )?text)?$/,{mods:['ctrl'],key:'a'},'Select all'],
  [/^paste(?: (?:it|that|this|what i copied))?(?: (?:in )?here| in)?$/,{mods:['ctrl'],key:'v'},'Paste'],
  [/^(?:refresh|reload)(?: (?:the|this) page)?$/,{mods:[],key:'f5'},'Refresh'],
  [/^(?:hard|force) (?:refresh|reload)(?: (?:the|this) page)?$|^(?:refresh|reload)(?: (?:the|this) page)? without (?:the )?cache$/,{mods:['ctrl','shift'],key:'r'},'Hard refresh'],
  [/^(?:full ?screen (?:the )?video|make (?:the )?video full ?screen)$/,{mods:[],key:'f11'},'Full screen'],
  [/^(?:go |make it |turn on |enter |switch to )?full ?screen(?: mode)?$|^(?:exit|leave|stop|turn off|close) full ?screen(?: mode)?$/,{mods:[],key:'f11'},'Full screen'],
  [/^(?:view|show|open) (?:the )?(?:page )?source(?: code)?(?: of (?:this|the) page)?$|^view source$/,{mods:['ctrl'],key:'u'},'View page source'],
  [/^find(?: something)? (?:on|in) (?:this|the) (?:page|document|window)$|^search (?:in|on) (?:this|the) page$/,{mods:['ctrl'],key:'f'},'Find on page'],
  [/^go back(?: a page)?$|^(?:previous|last) page$/,{mods:['alt'],key:'left'},'Back'],
  [/^go forward(?: a page)?$/,{mods:['alt'],key:'right'},'Forward'],
  [/^close (?:(?:this|the|current|my) )?tab$/,{mods:['ctrl'],key:'w'},'Close the tab'],
  [/^(?:open |make |start )?(?:a |another )?new (?:browser )?window$/,{mods:['ctrl'],key:'n'},'New window'],
  [/^(?:reopen|restore|bring back) (?:the )?(?:last )?closed tab$/,{mods:['ctrl','shift'],key:'t'},'Reopen the closed tab'],
  [/^zoom in(?: (?:a bit|more))?$|^make (?:this|the page|it|everything) bigger$/,{mods:['ctrl'],key:'plus'},'Zoom in'],
  [/^zoom out(?: (?:a bit|more))?$|^make (?:this|the page|it|everything) smaller$/,{mods:['ctrl'],key:'minus'},'Zoom out'],
  [/^(?:reset (?:the )?zoom|zoom (?:to )?(?:100(?:%| percent)?|normal|actual size))$/,{mods:['ctrl'],key:'0'},'Reset zoom'],
  [/^(?:find|search) (?:on|in) (?:this|the) (?:page|document)$/,{mods:['ctrl'],key:'f'},'Find on page'],
  [/^(?:go to|jump to|scroll to) (?:the )?(?:top|start|beginning)(?: of (?:the|this) page)?$/,{mods:['ctrl'],key:'home'},'Go to the top'],
  [/^(?:go to|jump to|scroll to) (?:the )?(?:bottom|end)(?: of (?:the|this) page)?$/,{mods:['ctrl'],key:'end'},'Go to the bottom'],
  [/^(?:bookmark|favou?rite) (?:this|the) (?:page|site|tab)$|^add (?:this|the) (?:page|site|tab) to (?:my )?(?:bookmarks|favou?rites)$/,{mods:['ctrl'],key:'d'},'Bookmark this page'],
  [/^(?:open )?(?:an? )?(?:new )?(?:incognito|private|inprivate)(?: browsing)? (?:window|tab|mode)$|^go incognito$|^(?:start|turn on) (?:incognito|private browsing)(?: mode)?$/,{mods:['ctrl','shift'],key:'n'},'New private window'],
  [/^paste (?:it |this |that )?(?:as |in )?(?:plain|unformatted|clean) text$|^paste (?:it |this |that )?without (?:the )?formatting$/,{mods:['ctrl','shift'],key:'v'},'Paste as plain text'],
  // Browser tabs and pages: the same shortcuts every browser has. Clearing history only opens the dialog; nothing is deleted.
  [/^(?:go to |switch to |move to |show |open )?(?:the )?next tab$/,{mods:['ctrl'],key:'tab'},'Next tab'],
  [/^(?:go to |switch to |move to |show |open )?(?:the )?(?:previous|prior|last used) tab$|^(?:go|switch|move) back a tab$/,{mods:['ctrl','shift'],key:'tab'},'Previous tab'],
  [/^(?:open |make |start )?(?:a |another )?new tab (?:in|on) (?:chrome|the browser|my browser|edge|firefox)$/,{mods:['ctrl'],key:'t'},'New tab'],
  [/^(?:show|open|bring up)(?: me)?(?: my| the)? (?:browsing |browser |chrome )?history(?: page)?$/,{mods:['ctrl'],key:'h'},'Open history'],
  [/^(?:clear|delete|erase|wipe) (?:my |the )?(?:browsing |browser |chrome )?history$/,{mods:['ctrl','shift'],key:'delete'},'Clear browsing data (a dialog opens; nothing is deleted until you confirm)'],
  [/^(?:show|open|bring up)(?: me)?(?: my| the)? downloads (?:page|list)$|^(?:show|open|bring up)(?: me)?(?: my| the)? (?:chrome |browser )?downloads in (?:chrome|the browser)$/,{mods:['ctrl'],key:'j'},'Open downloads'],
  [/^(?:go to|switch to|open|show) (?:the )?tab (?:number )?([1-8])$|^(?:go to|switch to|open|show|select|jump to) (?:the )?(first|second|third|fourth|fifth|sixth|seventh|eighth) tab$/,'tabn',null],
  [/^(?:go to|switch to|jump to) (?:the )?last tab$/,{mods:['ctrl'],key:'9'},'Last tab'],
  [/^page (up|down)$/,null,null],
];

// Input: accent-free lower case, as intent.cjs passes it.
// "Type hello world", 'Type "Dear Anna,"': literal text typed into the app in front (Skydive types
// for you too). Case is kept, so this reads the request as written, not the folded form.
// Quotes around the text are removed; "type of …" and questions about typing are not commands.
const MAX_TYPE=2000;
const SPOKEN_PUNCT=/\s+(comma|period|full stop|question mark|exclamation (?:mark|point))\b/gi;
function spokenPunctuation(text){
  return text.replace(SPOKEN_PUNCT,(_,w)=>({comma:',',period:'.','full stop':'.','question mark':'?'})[w.toLowerCase()]||'!').replace(/\s+(?=[,.?!])/g,'');
}
function parseTypeCommand(raw){
  if(typeof raw!=='string')return null;
  const s=raw.trim().replace(/^(?:please |can you |could you )/i,'').replace(/ please$/i,'');
  // "Write dear John comma": a short dictated line with spoken punctuation is typed, not drafted.
  {const w=/^write ([\s\S]{1,200})$/i.exec(s);if(w&&SPOKEN_PUNCT.test(w[1])){SPOKEN_PUNCT.lastIndex=0;return {type:'keys',text:spokenPunctuation(w[1]),repeat:1};}SPOKEN_PUNCT.lastIndex=0;}
  const m=/^(?:type|type out|type in|write out|enter the text|dictate|insert(?= (?:today['’]?s |the (?:current )?)(?:date|time)\b)) (?!of\b|a (?:letter|message|email|note|reply|story|poem)\b|an? (?:email|essay)\b|something\b|faster\b|slower\b)([\s\S]{1,2000})$/i.exec(s);if(!m)return null;
  let text=m[1].trim();
  const quoted=/^["“](.+)["”]$/s.exec(text);if(quoted)text=quoted[1];else text=text.replace(/[.!]$/,'');
  if(!text||/^(?:it|this|that|here|for me)$/i.test(text))return null;
  // "Type today's date" means the date, not those two words; in quotes it stays as said.
  if(!quoted&&/^(?:today['’]?s |the |the current |the exact )(?:date|time)(?: and time)?$/i.test(text)){const now=new Date(),day=now.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'}),time=clockTime(now);text=/date and time$/i.test(text)?`${day}, ${time}`:/time$/i.test(text)?time:day;}
  if(!quoted)text=spokenPunctuation(text);
  return {type:'keys',text,repeat:1};
}
function parseKeyCommand(input){
  if(typeof input!=='string')return null;
  let s=input.replace(/[.!?]+$/,'').replace(/\s+/g,' ').trim().replace(/^(?:please )/,'').replace(/ please$/,'');
  let m;
  // Scrolling
  // Greek is kept for the advertised example only: "κύλισε προς τα κάτω".
  if((m=s.match(/^(?:κυλισε|κυλησε)(?: (?:προς τα|πιο))? (κατω|πανω)$/)))return {type:'keys',scroll:m[1]==='κατω'?'down':'up',repeat:3};
  if((m=s.match(/^(?:scroll|go)(?: the page| this page| it)? (up|down)(?: (a (?:bit|little)|a lot|more|(\d{1,2}) times))?$/))){
    const amount=m[2]?/bit|little/.test(m[2])?1:/lot/.test(m[2])?10:m[3]?Math.min(Number(m[3]),MAX_REPEAT):3:3;
    return {type:'keys',scroll:m[1],repeat:amount};
  }
  for(const [re,combo] of NAMED){
    if((m=s.match(re))){
      if(combo==='tabn'){const n=m[1]||({first:1,second:2,third:3,fourth:4,fifth:5,sixth:6,seventh:7,eighth:8})[m[2]];return {type:'keys',combo:'ctrl+'+n,repeat:1};}
      if(!combo)return {type:'keys',combo:'page '+m[1],repeat:1};
      return {type:'keys',combo:comboName(combo),repeat:1};
    }
  }
  // "press enter", "hit ctrl s", "press tab three times", "press the down arrow 5 times"
  if((m=s.match(/^(?:press|hit|tap|push|type the|use)(?: the)? (.+?)(?: key| keys| button)?(?: (once|twice|two times|three times|four times|five times|ten times|(\d{1,2}) times))?$/))){
    const combo=parseCombo(m[1].replace(/ key$/,''));
    if(!combo)return null;
    const repeat=m[3]?Number(m[3]):COUNT_WORDS[m[2]]||1;
    if(repeat<1||repeat>MAX_REPEAT)return {type:'clarify',message:`I can press a key up to ${MAX_REPEAT} times at once.`};
    if(FORBIDDEN.has(comboName(combo)))return {type:'clarify',message:'Talby doesn’t press shortcuts that control Windows itself. Say “close Chrome” or “switch to Chrome” instead.'};
    // A lone letter or digit is typing, not a shortcut: "press a" would type "a". Dictation does that.
    if(!combo.mods.length&&/^[a-z0-9]$/.test(combo.key))return null;
    return {type:'keys',combo:comboName(combo),repeat};
  }
  return null;
}

// "Click Save", "press the Send button", "tap OK", "click Save 2" / "click the second Save".
const ORDINAL={first:1,second:2,third:3,fourth:4,fifth:5,'1st':1,'2nd':2,'3rd':3};
const KINDS='button|link|tab|checkbox|check box|menu item|menu|option|item|icon|box|πλήκτρο|κουμπι';
function parseClickCommand(input){
  if(typeof input!=='string')return null;
  const s=input.replace(/[.!?]+$/,'').replace(/\s+/g,' ').trim().replace(/^(?:please )/,'').replace(/ please$/,'');
  {const r=rx(`^(right|double)[ -]?(?:click|tap)(?: on)?(?: the)?(?: (first|second|third|fourth|fifth|1st|2nd|3rd))? (.+?)(?: (?:${KINDS}))?$`).exec(s);
   if(r){const name=r[3].replace(/^["“]|["”]$/g,'').trim();
     if(!name||name.length>80||/^(?:it|that|this|here|there|me|all|everything)$/.test(name))return null;
     return {type:'click',name,how:r[1],...(ORDINAL[r[2]]?{pick:ORDINAL[r[2]]}:{})};}}
  // Screen chores said as a goal: they click the button with that name (by name, or by sight), never a guess elsewhere.
  {const g=s.match(/^(?:accept|agree to|allow)(?: all| the)?(?: cookies?)?(?: and continue)?$/)&&/cookie/.test(s)?'accept':
     /^(?:go to |open |show )?(?:the )?next(?: page)?$/.test(s)&&/page/.test(s)?'next':
     /^(?:go to |open |show )?(?:the )?(?:previous|prev) page$/.test(s)?'previous':
     /^(?:submit|send)(?: the| this)? (?:form|application|request)$/.test(s)?'submit':null;
   if(g)return {type:'click',name:g};}
  {const c=s.match(/^(check|tick|toggle|uncheck|untick)(?: the)?(?: (first|second|third|fourth|fifth|1st|2nd|3rd))? (?:check ?box|box)$/);
   if(c)return {type:'click',name:'checkbox',...(c[1]==='toggle'?{}:{want:c[1].startsWith('un')?'off':'on'}),...(ORDINAL[c[2]]?{pick:ORDINAL[c[2]]}:{})};}
  let m=s.match(rx(`^(?:click|tap|hit|press|push|select)(?: on)?(?: the)?(?: (first|second|third|fourth|fifth|1st|2nd|3rd))? (.+?)(?: (?:${KINDS}))?(?: ([1-9]))?$`));
  let greek=false;
  if(!m){m=s.match(/^(?:πατα|πατησε|κανε κλικ (?:στο|στη|στην))(?: (?:το|τη|την))?(?: κουμπι)? (.+)$/);greek=!!m;}
  if(!m)return null;
  const name=(greek?m[1]:m[2]).replace(/^["“]|["”]$/g,'').trim(),pick=greek?undefined:(m[3]?Number(m[3]):ORDINAL[m[1]]);
  const press=/^(?:press|push|hit)\b/.test(s);
  // "press enter" and other keys belong to key presses; "press play" alone is a media key elsewhere.
  if(press&&!rx(`(?: (?:${KINDS}))$`).test(s.replace(/ [1-9]$/,'')))return null;
  if(!name||name.length>80||/^(?:it|that|this|here|there|me|control \d+|item \d+|all|everything)$/.test(name))return null;
  if(/\b(?:window \d|current window|link (?:number )?\d|result)\b/.test(name))return null;
  return {type:'click',name,...(pick?{pick}:{})};
}
// "Show numbers" / "hide numbers" / "click 7" (after numbers are shown).
function parseNumbersCommand(input){
  if(typeof input!=='string')return null;
  const s=input.replace(/[.!?]+$/,'').replace(/\s+/g,' ').trim().replace(/^(?:please )/,'');let m;
  if(/^(?:show|display)(?: me)? (?:the )?numbers(?: here| on (?:this|the) (?:window|app|screen))?$|^number (?:the )?(?:buttons|controls)$|^δειξε (?:τους )?αριθμους$/.test(s))return {type:'numbers',op:'show'};
  if(/^(?:hide|close|remove|clear|stop showing) (?:the )?numbers$|^κρυψε (?:τους )?αριθμους$/.test(s))return {type:'numbers',op:'hide'};
  if(/^(?:show me around (?:this|the) (?:window|app)|give me a tour of this (?:window|app)|ξεναγησε με στο παραθυρο)$/.test(s))return {type:'numbers',op:'tour'};
  if(s==='what can i click here')return {type:'numbers',op:'show'};
  if(/^(?:stop|end|close|hide) (?:the )?guide$|^σταματα τον οδηγο$/.test(s))return {type:'numbers',op:'hide'};
  if(/^(?:next guide step|continue (?:the )?guide|επομενο βημα οδηγου)$/.test(s))return {type:'numbers',op:'advance'};
  if(/^(?:previous guide step|go back one guide step|προηγουμενο βημα οδηγου)$/.test(s))return {type:'numbers',op:'previous'};
  // Only names of controls enter the guide. It cannot run any of the steps.
  const lesson=s.match(/^(?:show me how to|guide me through|walk me through) (print(?:ing)?|sav(?:e|ing) as|export(?:ing)?|open(?:ing)? settings)$/);
  if(lesson){
    const target=lesson[1].replace(/ing$/,'').replace('saving as','save as');
    return {type:'numbers',op:'guide',query:target.endsWith('settings')?'menu to settings':'file to '+target};
  }
  if((m=s.match(/^(?:guide me from|walk me from) (.{1,80})$/))&&m[1].includes(' to '))return {type:'numbers',op:'guide',query:m[1]};
  if((m=s.match(/^(?:show me |point (?:at|to) |circle |highlight )(?:the )?(?:button|icon|field|box|control|tab|menu|link)? ?(next to|beside|left of|right of|above|below|under|after|before) (?:the )?(.{1,50}?)(?: (?:button|menu|icon|tab|field|box))?$/))){
    const w=m[1],near=/left|before/.test(w)?'left':/right|next|beside|after/.test(w)?(/^right of/.test(w)?'right':'next'):/above/.test(w)?'above':'below';
    return {type:'numbers',op:'find',query:m[2],near};}
  if((m=s.match(/^(?:circle|box|ring|draw (?:an? )?(?:arrow|circle|ring|box|line)(?: (?:to|around|under|at))?|put (?:a |an )?(?:ring|circle|box|arrow)(?: (?:around|on|at))?|draw (?:a )?line under|point out|point (?:at|to)|underline|cross out) (?:the )?(.{1,60}?)(?: button| menu| icon| tab)?(?: here)?$/)))return {type:'numbers',op:'find',query:m[1]};
  // A dry run: see where a click would land, with nothing pressed.
  if((m=s.match(/^(?:(?:just )?show me where (?:you(?:['’]d| would| will)|to) (?:click|tap|press)|where (?:would|will) you (?:click|tap|press))(?: on)? (?:the )?(.{1,50}?)(?: (?:button|menu|icon|tab|option|link))?$/i)))return {type:'numbers',op:'find',query:m[1]};
  if((m=s.match(/^show me where (?:the )?(.{1,50}?) (?:button|menu|icon|tab|option|link|field|setting)(?: is)?$/)))return {type:'numbers',op:'find',query:m[1]};
  // "Where's the share button?", "Show me how to share this in this app": point at it, don't click.
  const find=parseFindCommand(s);if(find)return find;
  if((m=s.match(/^highlight (?:the )?(.{1,60})$/)))return {type:'numbers',op:'find',query:m[1]};
  if((m=s.match(/^(?:(?:click|tap|press)(?: on)?(?: number)?|number) (\d{1,2})$|^(?:πατα|πατησε) (?:τον )?(?:αριθμο )?(\d{1,2})$/)))return {type:'numbers',op:'click',number:Number(m[1]||m[2])};
  return null;
}
const CONTROL='(?:button|menu|tab|link|icon|option|setting|switch|toggle|checkbox|check box|field|box|control)s?';
const HERE='(?: (?:here|on (?:this|the|my) (?:screen|window|page)|in (?:this|the) (?:app|window|program|page)))';
function parseFindCommand(s){
  const t=s.replace(/^(?:can you |could you |please )/,'').replace(/ please$/,'');let m;
  m=t.match(rx(`^(?:where(?:'s| is| are)|show me where|find|point (?:me )?(?:to|at)|highlight|show me) (?:the |a |an )?(.{1,60}?) ${CONTROL}(?: is| are)?${HERE}?$`))
    ||t.match(rx(`^(?:where(?:'s| is| are)|show me where|point (?:me )?(?:to|at)|highlight) (?:the |a |an )?(.{1,60}?)(?: is| are)?${HERE}$`))
    ||t.match(rx(`^(?:show|tell) me how (?:to|do i|can i) (.{2,80}?)${HERE}$`))
    ||t.match(rx(`^where(?:'s| is| are) (?:the |a |an )?(.{1,50}? (?:bar|box|field|panel|pane|toolbar|sidebar|ribbon|dropdown|checkbox|toggle|switch|slider))(?: is| are)?${HERE}?$`))
    ||t.match(rx(`^where (?:do|can|should) i (?:click|press|tap) (?:to |for |on |the |an? )*(?:to )?(.{2,50}?)${HERE}?$`))
    ||t.match(rx(`^where (?:do|can|should) i (?:find|look for|go) (?:to |for |on |the |an? )*(.{1,40}? (?:option|options|button|menu|tab|link|icon|setting|settings|field|bar|toolbar))${HERE}?$`))
    ||t.match(/^(?:δειξε μου|που ειναι) (?:το |τη |την )?(?:κουμπι )(.{1,60})$/);
  if(!m)return null;
  let query=m[1].replace(/^(?:the|a|an|my) /,'').replace(/^(?:the|a|an|my)$/,'').trim();
  if(!query)query=(t.match(rx(`(${CONTROL})(?: is| are)?${HERE}?$`))||[])[1]||'';
  query=query.replace(/^to /,'').replace(/^(.{2,}?) (?:option|options|button|menu|tab|link|icon)$/,'$1');
  return query&&query.length<=80?{type:'numbers',op:'find',query}:null;
}
function validateNumbersStep(step){
  if(!step||step.type!=='numbers')return null;
  if(!['show','hide','click','find','guide','advance','previous','tour','seek'].includes(step.op))throw new Error('Choose show, hide or click a number.');
  const keys=Object.keys(step).filter(k=>!['type','op'].includes(k));
  if(step.op==='guide'){
    if(keys.length!==1||keys[0]!=='query')throw new Error('Invalid guide request.');
    require('./control-guide.cjs').labels(step.query);
    return {type:'numbers',op:'guide',query:step.query};
  }
  if(step.op==='seek'){if(typeof step.query!=='string'||!step.query.trim()||step.query.length>80||/[\n\r<>]/.test(step.query)||keys.some(k=>!['query','way'].includes(k))||step.way!==undefined&&!['up','down'].includes(step.way))throw new Error('Say the words to scroll to.');return {type:'numbers',op:'seek',query:step.query.trim(),...(step.way?{way:step.way}:{})};}
  if(step.op==='find'){if(typeof step.query!=='string'||!step.query.trim()||step.query.length>80||/[\n\r<>]/.test(step.query)||keys.some(k=>!['query','near'].includes(k))||(step.near!==undefined&&!['right','left','above','below','next'].includes(step.near)))throw new Error('Say what you’re looking for.');return {type:'numbers',op:'find',query:step.query.trim(),...(step.near?{near:step.near}:{})};}
  if(step.op==='click'){if(!Number.isInteger(step.number)||step.number<1||step.number>99||keys.some(k=>k!=='number'))throw new Error('Choose a number from 1 to 99.');return {type:'numbers',op:'click',number:step.number};}
  if(keys.length)throw new Error('Invalid request.');return {type:'numbers',op:step.op};
}
function validateClickStep(step){
  if(!step||step.type!=='click')return null;
  const keys=Object.keys(step).filter(k=>k!=='type');
  if(typeof step.name!=='string'||!step.name.trim()||step.name.length>80||keys.some(k=>!['name','pick','how','want','at','part','unit','until','edit','put','side','every'].includes(k)))throw new Error('Say the name of the button to click.');
  if(step.pick!==undefined&&!(Number.isInteger(step.pick)&&step.pick>=1&&step.pick<=9))throw new Error('Choose 1 to 9.');
  if(step.how!==undefined&&!['right','double','select'].includes(step.how))throw new Error('Choose right or double click.');
  if(step.at!==undefined&&(step.at!=='pointer'||step.want||step.pick))throw new Error('Point at the spot with the mouse.');
  if(step.part!==undefined&&(!['field','dropdown'].includes(step.part)||step.want||step.at||step.how))throw new Error('Choose a text box or a dropdown.');
  if((step.unit!==undefined||step.until!==undefined)&&step.how!=='select'||step.how==='select'&&(step.pick||step.at&&!step.unit&&!step.until))throw new Error('Say which text to select.');
  if(step.unit!==undefined&&(!['word','line','sentence','paragraph'].includes(step.unit)||!step.at||step.until!==undefined))throw new Error('Choose a line, sentence or paragraph.');
  if(step.edit==='tidy'){if(step.how!=='select'||step.name!=='the selection'||!require('./tidy-lines.cjs').OPS.includes(step.put)||['unit','until','at','side','every','pick','want','part'].some(k=>step[k]!==undefined))throw new Error('Say how to tidy the selected text.');}
  else if(step.edit!==undefined&&(!['replace','delete','rewrite','insert','form','caret'].includes(step.edit)||step.edit==='rewrite'&&(!step.unit||step.unit==='word')||step.how!=='select'||step.until!==undefined||['replace','rewrite','insert','form'].includes(step.edit)!==(step.put!==undefined)||step.edit==='form'&&!['upper','lower','title','quotes','brackets'].includes(step.put)||['insert','caret'].includes(step.edit)!==(step.side!==undefined)))throw new Error('Say what to change.');
  if(step.side!==undefined&&!['before','after'].includes(step.side)||step.every!==undefined&&(step.every!==true||step.at||!['replace','delete'].includes(step.edit)))throw new Error('Say where to change it.');
  if(step.put!==undefined&&(!step.edit||typeof step.put!=='string'||!step.put.trim()||step.put.length>200||/[\u0000-\u001f\u007f]/.test(step.put)))throw new Error('Say the new words, up to 200 characters.');
  if(step.until!==undefined&&(typeof step.until!=='string'||!step.until.trim()||step.until.length>80||/[\n\r<>]/.test(step.until)))throw new Error('Say the last words to select.');
  if(step.want!==undefined&&!['on','off'].includes(step.want))throw new Error('Choose on or off.');
  return {type:'click',name:step.name.trim(),...(step.at?{at:step.at}:{}),...(step.part?{part:step.part}:{}),...(step.want?{want:step.want}:{}),...(step.how?{how:step.how}:{}),...(step.unit?{unit:step.unit}:{}),...(step.until?{until:step.until.trim()}:{}),...(step.edit?{edit:step.edit}:{}),...(step.put?{put:step.put.trim()}:{}),...(step.side?{side:step.side}:{}),...(step.every?{every:true}:{}),...(step.pick?{pick:step.pick}:{})};
}

function validateKeyStep(step){
  if(!step||step.type!=='keys')return null;
  const keys=Object.keys(step).filter(k=>k!=='type');
  if(!Number.isInteger(step.repeat)||step.repeat<1||step.repeat>MAX_REPEAT)throw new Error(`Choose 1 to ${MAX_REPEAT} presses.`);
  if(step.text!==undefined){
    if(typeof step.text!=='string'||!step.text.trim()||step.text.length>MAX_TYPE||/[\u0000-\u0008\u000b-\u001f\u007f]/.test(step.text)||keys.some(k=>!['text','repeat'].includes(k))||step.repeat!==1)throw new Error('Say the words to type, up to 2,000 characters.');
    return {type:'keys',text:step.text,repeat:1};
  }
  if(step.scroll!==undefined){
    if(!['up','down'].includes(step.scroll)||keys.some(k=>!['scroll','repeat'].includes(k)))throw new Error('Choose to scroll up or down.');
    return {type:'keys',scroll:step.scroll,repeat:step.repeat};
  }
  if(typeof step.combo!=='string'||keys.some(k=>!['combo','repeat'].includes(k)))throw new Error('Choose a key to press.');
  const parts=step.combo.split('+'),key=parts.pop();
  if(!Object.hasOwn(KEYS,key)||parts.some(p=>!Object.hasOwn(MODIFIERS,p))||new Set(parts).size!==parts.length||FORBIDDEN.has(step.combo))throw new Error('That key can’t be pressed.');
  if(!parts.length&&/^[a-z0-9]$/.test(key))throw new Error('That key can’t be pressed.');
  return {type:'keys',combo:step.combo,repeat:step.repeat};
}

// The helper packet: modifiers first, then the key. Only codes from the lists above.
function keyCodes(step){
  const a=validateKeyStep(step);if(a.scroll||a.text)return null;
  const parts=a.combo.split('+'),key=parts.pop();
  // Modifiers travel as a bitmask (1 Ctrl, 2 Shift, 4 Alt): the helper maps it to its own key codes.
  return {mods:parts.reduce((m,p)=>m|({ctrl:1,shift:2,alt:4})[p],0),key:KEYS[key]};
}
const pretty=combo=>combo.split('+').map(p=>({ctrl:'Ctrl',shift:'Shift',alt:'Alt',plus:'+',minus:'−','page up':'Page Up','page down':'Page Down'})[p]||(p.length===1?p.toUpperCase():p[0].toUpperCase()+p.slice(1))).join('+');
function describeKeys(step){
  const a=validateKeyStep(step);
  if(a.scroll)return `Scroll ${a.scroll}`;
  if(a.text)return `Type “${a.text.length>40?a.text.slice(0,39)+'…':a.text}”`;
  return `Press ${pretty(a.combo)}${a.repeat>1?` ${a.repeat} times`:''}`;
}

// Ranks the controls of the app in front for "show me how to …": words of the request
// (and a few everyday synonyms) against each control's name. Returns up to `max` items.
const STOP=new Set('a an the this that these those it its my me i to do can how in on of for with and or here app window page screen program please'.split(' '));
const SYNONYMS={share:['send','invite'],send:['share'],settings:['options','preferences','gear'],options:['settings','preferences'],preferences:['settings','options'],delete:['remove','trash','bin'],remove:['delete'],search:['find'],find:['search'],new:['create','add','compose'],create:['new','add'],add:['new','insert','create'],print:['printer'],save:['download'],download:['save'],close:['exit'],undo:['revert'],reply:['respond'],bold:['strong'],picture:['image','photo','insert'],image:['picture','photo'],font:['text'],zoom:['magnify'],help:['support']};
const stem=w=>w.replace(/(?:ing|ed|es|s)$/,'')||w;
function rankControls(items,query,max=3){
  const fold=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const words=fold(query).split(/[^\p{L}\p{N}]+/u).filter(w=>w&&!STOP.has(w));if(!words.length)return [];
  const wanted=new Map();for(const w of words){wanted.set(stem(w),1);for(const s of SYNONYMS[w]||SYNONYMS[stem(w)]||[])if(!wanted.has(stem(s)))wanted.set(stem(s),0.6);}
  const scored=[];
  (Array.isArray(items)?items:[]).forEach((item,index)=>{
    const name=fold(item?.name);if(!name)return;const parts=name.split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(stem);if(!parts.length||parts.length>12)return;
    let score=0;for(const p of new Set(parts))score+=wanted.get(p)||0;
    if(!score)return;
    if(name===fold(query))score+=2;
    scored.push({item,index,score:score/Math.sqrt(parts.length)});
  });
  return scored.sort((a,b)=>b.score-a.score||a.index-b.index).slice(0,max).map(s=>s.item);
}
module.exports={parseTypeCommand,MAX_TYPE,rankControls,parseFindCommand,parseNumbersCommand,validateNumbersStep,parseClickCommand,validateClickStep,parseKeyCommand,validateKeyStep,keyCodes,describeKeys,KEYS,MODIFIERS,MAX_REPEAT};
