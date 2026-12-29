'use strict';
// Everyday ways to steer what Talby shows on the screen (CAT-A319): "hide the highlight", "next step", "click number four",
// "zoom in twice", "how do I get to the export menu". Checked before the general rules, which used to read these as a window
// to minimize, a song to skip or a place on a map. Each phrase becomes a command Talby already has; nothing new can run.
const {MAX_REPEAT}=require('./key-press.cjs');
const UNIT={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19};
const TENS={twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90};
// "four" → 4, "twenty one" → 21, "7" → 7; anything else → null.
function spokenNumber(words){
  const w=String(words||'').trim().replace(/-/g,' ');
  if(/^\d{1,2}$/.test(w))return Number(w)||null;
  if(UNIT[w])return UNIT[w];
  const [tens,unit,...rest]=w.split(' ');
  if(!TENS[tens]||rest.length)return null;
  return unit===undefined?TENS[tens]:UNIT[unit]<10?TENS[tens]+UNIT[unit]:null;
}
// While the numbers are on the screen, the number alone is enough: "seven", "number seven". A word said on its own can only be
// one of them, so "to" and "for" are the numbers they sound like. Anything longer is an ordinary request.
const SOUNDS={won:1,to:2,too:2,for:4,fore:4,ate:8};
function spokenPick(text,count){
  const s=String(text||'').toLowerCase().replace(/[.!?,]+$/,'').replace(/^(?:number|the number) /,'').trim(),n=SOUNDS[s]||spokenNumber(s);
  return n&&n<=count?n:null;
}
const MARK='(?:highlight(?:s|ing)?|circles?|arrows?|rings?|pointers?|overlay)';
const HIDE=new RegExp(`^(?:hide|clear|stop showing|turn off|get rid of) (?:the |that |this |your )?${MARK}$|^stop (?:highlighting|pointing|circling)(?: (?:it|that|this|things))?$|^(?:stop|end|quit|cancel) (?:guiding me|the guide|the tour|the walkthrough)$`);
const LESSON=/^(?:show me how to|guide me through|walk me through|how do i) (?:sav(?:e|ing) (?:(?:it|this|that|a file|this file|the file) )?(?:as|to) (?:an? )?pdf|export(?:ing)? (?:(?:it|this|that|a file|this file|the file) )?(?:as|to) (?:an? )?pdf)$/;
// "Tick remember me", "uncheck subscribe": the state to end in, so a box that is already right is left alone (CAT-A326).
// "Check" and "turn on" mean many other things, so they need the word for the control.
const NTH={first:1,second:2,third:3,fourth:4,fifth:5};
const NOT_A_BOX=/^(?:it|that|this|these|those|them|all|everything|off\b.*|.*\b(?:mail|in|search|text|post|letter|chat|drop|dialog|lunch|light|lights|bluetooth|wi-?fi|airplane|dark|night|focus)(?: mode)?)$/;
function parseTick(s){
  const m=s.match(/^(tick|untick|uncheck|check|turn on|turn off|switch on|switch off|enable|disable)(?: the)?(?: (first|second|third|fourth|fifth))? (.{2,60}?)( (?:check ?box|tick ?box|toggle|box|switch|option))?$/);
  if(!m||NOT_A_BOX.test(m[3])||/^(?:check ?box|tick ?box|box)$/.test(m[3]))return null;
  const clear=/^(?:un)?tick$|^uncheck$/.test(m[1]),kind=(m[4]||'').trim();
  if(!clear&&!(m[1]==='check'?/box$/:/^(?:check ?box|tick ?box|toggle)$/).test(kind))return null;
  return {type:'click',name:m[3],want:/^un|off$|^disable$/.test(m[1])?'off':'on',...(m[2]?{pick:NTH[m[2]]}:{})};
}
function parseScreenControl(text){
  const s=String(text||'').toLowerCase().replace(/[’‘]/g,"'").replace(/[.!?]+$/,'').replace(/\s+/g,' ').trim()
    .replace(/^(?:hey |ok |okay )?(?:talby|tolby)[,!]?\s*/,'').replace(/^(?:please |can you |could you )/,'').replace(/ please$/,'');
  if(!s||s.length>120)return null;
  let m;
  // A dialog is waiting: its answer alone is enough.
  if(/^(?:don't|do not) save(?: (?:it|this|that|changes|the changes))?$/.test(s))return {type:'click',name:"don't save"};
  if((m=s.match(/^(?:press|say|answer|choose) (yes|no|ok|okay)(?: (?:to|in|on) (?:it|this|that|the (?:dialog(?:ue)?(?: box)?|pop-?up|message|question)))?$/)))return {type:'click',name:m[1]==='okay'?'ok':m[1]};
  if(/^(?:cancel|leave) (?:the|this|that) (?:dialog(?:ue)?(?: box)?|pop-?up)$/.test(s))return {type:'keys',combo:'escape',repeat:1};
  if(/^what can i (?:click|press)(?: here| on)?$|^(?:what|which) (?:buttons|controls) (?:are there|are here|can i (?:click|press))$|^what are my (?:options|choices) here$/.test(s))return {type:'numbers',op:'show'};
  if((m=s.match(/^(?:click|tap|press)(?: on)? in(?:side)? (?:the )?(.{2,40}?) (?:box|field|bar|text ?box)$|^(?:go to|jump to|focus(?: on)?|put (?:the|my) cursor in) (?:the )?(.{2,40}?) (?:search bar|box|field|text ?box)$/))&&!/^(?:drop|in|mail|chat|check|tick|text)$/.test(m[1]||m[2]))return {type:'click',name:m[1]||m[2]};
  // "Go to the search box" arrives here as "open the search box".
  if((m=s.match(/^open the (search|find|message|comment|reply|email|name|subject) (?:bar|box|field)$/)))return {type:'click',name:m[1]};
  if((m=s.match(/^(?:open|expand|show|click|drop down) (?:the )?(.{2,40}?) (?:drop-?down|drop down|combo ?box)(?: (?:menu|list))?$/)))return {type:'click',name:m[1],part:'dropdown'};
  {const seek=require('./scroll-until.cjs').parseScrollUntil(s);if(seek)return seek;}
  if((m=s.match(/^which button (saves|sends|prints|exports|deletes|closes|shares) (?:this|it|that)$/)))return {type:'numbers',op:'find',query:m[1].replace(/s$/,'')};
  if(/^(?:go to|open|focus|focus on|click|click in|select) (?:the )?address bar$/.test(s))return {type:'keys',combo:'ctrl+l',repeat:1};
  if((m=s.match(/^(?:press |hit )?tab (?:(once|twice)|(\d{1,2}|[a-z]+) times)$/))){const n=m[1]?(m[1]==='once'?1:2):spokenNumber(m[2]);if(n&&n<=MAX_REPEAT)return {type:'keys',combo:'tab',repeat:n};}
  // Small ways to scroll that people say without thinking.
  if((m=s.match(/^scroll(?: (up|down))? (?:just )?(?:a (?:little|tiny|small)(?: bit)?|slightly|slowly|gently)(?: (up|down))?$/)))return {type:'keys',scroll:m[1]||m[2]||'down',repeat:1};
  if((m=s.match(/^scroll(?: (up|down))? (?:fast|faster|quickly|a lot|way|far)(?: (up|down))?$/)))return {type:'keys',scroll:m[1]||m[2]||'down',repeat:10};
  if(/^(?:go |scroll |take me )?(?:all the way )?back (?:up )?to the top(?: of (?:the|this) page)?$|^(?:open|switch to|focus) (?:the )?top$/.test(s))return {type:'keys',combo:'ctrl+home',repeat:1};
  if((m=s.match(/^open the (second|third|fourth|fifth|last) (?:search )?(?:result|link)(?: for me)?$/))&&m[1]!=='last')return {type:'click',name:'link',pick:NTH[m[1]]};
  if(/^(?:reject|refuse|decline|deny) (?:all |the |all the )?cookies$/.test(s))return {type:'click',name:'reject all'};
  if((m=s.match(/^find (?:the )?(?:words? |text |phrase )?(.{2,60}?) (?:on|in) (?:this|the) (?:page|document|file)$/))&&!/^(?:price|email|address|phone|date|total|answer|number|link)\b/.test(m[1]))return {type:'plan',steps:[{type:'keys',combo:'ctrl+f',repeat:1},{type:'keys',text:m[1],repeat:1},{type:'keys',combo:'enter',repeat:1}]};
  if(/^(?:find|search)(?: (?:on|in) (?:this|the) (?:page|document|file))$|^find on page$/.test(s))return {type:'keys',combo:'ctrl+f',repeat:1};
  if(/^(?:go to |open )?(?:the )?next match$/.test(s))return {type:'keys',combo:'f3',repeat:1};
  if(HIDE.test(s))return {type:'numbers',op:'hide'};
  {const move=require('./caret-move.cjs').parseCaretMove(s);if(move)return move;}
  {const tidy=require('./tidy-lines.cjs').parseTidy(s);if(tidy)return tidy;}
  {const words=require('./point-words.cjs').parsePointWords(s)||require('./point-things.cjs').parsePointThings(s)||require('./select-words.cjs').parseSelectWords(s);if(words)return words;}
  {const tick=parseTick(s)||require('./pointer-click.cjs').parsePointerClick(s);if(tick)return tick;}
  if(/^(?:save|export|download) (?:(?:it|this|that|this page|the page) )?(?:as|to) (?:an? )?pdf$/.test(s))return {type:'browser-capture',mode:'pdf'};
  if((m=s.match(/^(?:click|tap|press)(?: on)? (number )?([a-z0-9 -]{1,14})$/))){
    // "Press seven" may mean the key, so a bare number needs "click" or "tap".
    const n=spokenNumber(m[2]);if(n&&(m[1]||!s.startsWith('press')))return {type:'numbers',op:'click',number:n};
  }
  if((m=s.match(/^hit (?:the )?(.{2,40}?)(?: button)?$/))&&/^(?:send|save|ok|okay|yes|no|next|back|done|cancel|submit|apply|continue|close|accept|reply|share|post|publish|delete|login|log in|sign in|sign up|join|play|pause)$/.test(m[1]))return {type:'click',name:m[1]};
  if(/^(?:click|tap|press)(?: on)? the x(?: button)?$/.test(s))return {type:'click',name:'close'};
  if((m=s.match(/^(?:click|tap)(?: on)? (?:the )?(.{2,60}?)(?: button)? for me$/)))return {type:'click',name:m[1]};
  if((m=s.match(/^(?:open|show) the (file|edit|view|insert|format|tools|help|window|options|more) menu$/)))return {type:'click',name:m[1]};
  if(/^(?:go to |open |show |show me )?(?:the )?next step$/.test(s))return {type:'numbers',op:'advance'};
  if(/^(?:go to |open |show |show me )?(?:the )?previous step$|^(?:go )?back (?:a|one) step$/.test(s))return {type:'numbers',op:'previous'};
  if(/^(?:walk me through|show me around|give me a tour of) (?:this|the) (?:window|app|program|screen)$/.test(s))return {type:'numbers',op:'tour'};
  if(LESSON.test(s))return {type:'numbers',op:'guide',query:/export/.test(s)?'file to export':'file to save as'};
  if((m=s.match(/^how (?:do|can) i (?:get to|open|find|reach) (?:the )?(.{2,40}?) (?:menu|button|tab|panel|toolbar|sidebar|icon)$/))&&!/^(?:start|context|new|browser|chrome|power|quick settings)$/.test(m[1]))return {type:'numbers',op:'find',query:m[1]};
  if((m=s.match(/^zoom (in|out)(?: on (?:this|the) page)? (?:(once|twice)|(\d{1,2}|[a-z]+) (?:times|steps))$/))){
    const n=m[2]?(m[2]==='once'?1:2):spokenNumber(m[3]);if(!n)return null;
    if(n>MAX_REPEAT)return {type:'clarify',message:`I can zoom up to ${MAX_REPEAT} steps at once.`};
    return {type:'keys',combo:m[1]==='in'?'ctrl+plus':'ctrl+minus',repeat:n};
  }
  if(/^(?:reopen|restore|bring back|open) (?:the )?(?:last )?tab (?:that )?i (?:just )?closed$|^undo (?:close|closing) (?:the |that )?tab$|^(?:reopen|restore|bring back) (?:that|the|my|the last|my last|the previous|the closed) tab$/.test(s))return {type:'keys',combo:'ctrl+shift+t',repeat:1};
  if(/^(?:what|which) (?:app|window|program) (?:is this|am i in|am i using)$|^what(?:'s| is) this (?:app|program)(?: called)?$/.test(s))return {type:'help',topic:'screen-ask',question:'Say in one sentence which app this is and what it is showing.'};
  if(/^(?:summari[sz]e|sum up) what (?:i'm|i am) (?:looking at|seeing)$/.test(s))return {type:'help',topic:'screen-ask',question:'Summarize what is on this screen in plain words.'};
  if(/^what(?:'s| does| is) (?:this|that) (?:error|warning|message)(?: message)? (?:mean|say|saying)$/.test(s))return {type:'help',topic:'point',ask:'explain'};
  if((m=s.match(/^translate (?:what(?:'s| is) on )?(?:this|my|the) (?:window|screen)(?: (?:in)?to ([a-z]{3,20}))?$/)))return {type:'help',topic:'screen-ask',question:`Translate the words on this screen into ${m[1]?m[1][0].toUpperCase()+m[1].slice(1):'English'}.`};
  if(/^(?:add up|sum|total) (?:these|those) (?:numbers|figures|amounts|prices)$|^what(?:'s| is) the total (?:here|of (?:these|those)(?: numbers)?)$/.test(s))return {type:'help',topic:'screen-math',op:'sum'};
  if(/^did (?:(?:it|that|this|(?:the|my) (?:file|document|note|changes?)) save|(?:it|that|this|(?:the|my) (?:e-?mail|message|reply)) send)$/.test(s))return {type:'help',topic:'receipts',op:'worked'};
  if(/^(?:switch|flip) back$|^(?:switch|go|flip|jump) back to (?:what i was doing|where i was)$|^(?:switch|go|change|jump) (?:back )?to (?:the |my )?(?:previous|last|other) (?:window|app|program)$/.test(s))return {type:'window',op:'focus',app:'previous window'};
  if(/^(?:switch|change) tabs?$/.test(s))return {type:'keys',combo:'ctrl+tab',repeat:1};
  if(/^turn the page$/.test(s))return {type:'keys',combo:'page down',repeat:1};
  if((m=s.match(/^undo (?:it |that )?(?:(twice)|(two|three|four|five|[2-5]) times)$/)))return {type:'undo',count:m[1]?2:spokenNumber(m[2])};
  if((m=s.match(/^(?:highlight|circle|underline|point (?:to|at)) the words? ["“]?(.{2,50}?)["”]?$/)))return {type:'numbers',op:'find',query:m[1]};
  if((m=s.match(/^(?:go|open|jump|scroll|skip)(?: to)? (?:the )?(top|start|beginning|bottom|end) of (?:the |this |my )?(?:document|file|page|list|email|article)$/)))return {type:'keys',combo:/bottom|end/.test(m[1])?'ctrl+end':'ctrl+home',repeat:1};
  if((m=s.match(/^keep (?:on )?scrolling(?: (up|down))?$|^scroll (?:some |a bit |a little )?more$/)))return {type:'keys',scroll:m[1]||'down',repeat:5};
  // Presentations: Page Up and Page Down turn slides in PowerPoint, Google Slides and PDF viewers alike.
  if((m=s.match(/^(?:go to |open |show )?(?:the )?(next|previous|last) slide$|^(?:go )?back (?:a|one) slide$/)))return {type:'keys',combo:m[1]==='next'?'page down':'page up',repeat:1};
  if((m=s.match(/^(pause|resume) (?:this|the) (?:video|clip|movie)$/)))return {type:'media',key:m[1]==='pause'?'pause':'play'};
  // A popup or dialog is part of a window, never an app to close; Escape is the way out that chooses nothing.
  if(/^(?:close|dismiss|hide|get rid of|exit) (?:this|that|the|these|those) (?:(?:annoying|stupid|dumb) )?(?:pop[- ]?ups?|dialog(?:ue)?(?: box)?|message box|overlay menu|menu)$/.test(s))return {type:'keys',combo:'escape',repeat:1};
  if((m=s.match(/^(?:open|follow) (?:the )?(first|second|third|fourth|fifth) link(?: on (?:this|the) page)?$/)))return {type:'click',name:'link',pick:{first:1,second:2,third:3,fourth:4,fifth:5}[m[1]]};
  if(/^how (?:do|can) i print (?:this|it|this page|this document)$/.test(s))return {type:'numbers',op:'guide',query:'file to print'};
  if((m=s.match(/^drag (?:this|the) window to the (left|right|center|middle)(?: side)?$/)))return {type:'desktop-position',index:'current',position:m[1]==='middle'?'center':m[1]};
  return null;
}
function tickReply(r,want,app){
  const box=r.kind==='CheckBox',done=box?(want==='on'?'ticked':'unticked'):(want==='on'?'switched on':'switched off');
  if(r.unchanged)return {message:`“${r.clicked}” was already ${done} in ${app}, so I left it.`,kind:'window',evidence:{state:'unchanged',method:'uia-read'}};
  if(!r.verified)return {message:`I pressed “${r.clicked}” in ${app}, but it still isn’t ${done}. The app may be waiting for something else first.`,kind:'window',evidence:{state:'handoff',method:'uia-invoke'}};
  return {message:`${done[0].toUpperCase()+done.slice(1)} “${r.clicked}” in ${app}.`,kind:'window',evidence:{state:'verified',method:'uia-read-back'}};
}
module.exports={parseScreenControl,tickReply,spokenNumber,spokenPick};
