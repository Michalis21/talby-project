'use strict';
const {rx}=require('./rx.cjs');

const {parseIntent,resolveSpotifyFollowup,isSelfCorrected}=require('./intent.cjs');
const {resolveSearchFollowup}=require('./search-open.cjs');
const {inspectLocalPlan,analyticsWorkflowGap}=require('./plans.cjs');
const {actionContract,validateAction}=require('./action-registry.cjs');
const {fixTypos}=require('./typo-fix.cjs');
const {otherWords,readFirst}=require('./other-words.cjs');
const WINDOWS_TOOLS=/^open (?:task manager|device manager|file explorer|live captions)$/i;
const guessedApp=app=>!!app&&app!=='this'&&!!require('./window-control.cjs').processesFor(app).guess;
const NOT_ACTIONS=new Set(['ai','blocked','clarify','plan','start-app','power']);
const {explicitAction,normalizeRequest,textRequirements,writingRequest}=require('./command-request.cjs');const {fromGreeklish}=require('./greeklish.cjs');
const {calculationRequest}=require('./calculator.cjs');
const {quickAnswer}=require('./quick-answers.cjs');
const {clipboardPrompt}=require('./clipboard-tools.cjs');
const {parseCorrection,correctRequest}=require('./corrections.cjs');
const {playerFollowup}=require('./player-followup.cjs');
const localManifest=require('../local-ai-manifest.json');
const {normalizeMode,normalizeManualRoute,advancedTask}=require('./intelligence-modes.cjs');

const localTextModel=Object.freeze({
  provider:'on-device',identifier:localManifest.model.name,
  capabilities:Object.freeze(['text','streaming']),
  inputBytes:8000,maxOutput:384,privacy:'on-device',
  cost:'no-provider-charge',reasoningTier:'standard',
  measuredLatencyMs:null,measuredReliability:null
});

function clarify(message,kind='command'){
  return {type:'clarify',message,clarification:{kind}};
}

function blocked(reason,message){
  return {type:'blocked',reason,message};
}

function standaloneOpen(text){
  // A single final request may follow harmless dictation context. Negated,
  // quoted or conditional sentences never grant authority to act here.
  if(/^(?:do not|don't|never|if |unless |how |why |explain|quote|translate|tell me|[“"'])/i.test(text)||
     /\b(?:do not|don['’]t|never|if|unless|shouldn['’]t)\b|[“”"]/i.test(text))return null;
  const last=text.match(/[,.;]\s*(?:but\s+)(.*)$/i);
  if(!last)return null;
  const context=text.slice(0,last.index);
  if(/\b(?:open|launch|start|set|create|delete|move|close|read|send|play)\b/i.test(context)&&
     !/^(?:ok(?:ay)?[, ]+)?i understand how you (?:can['’]t|cannot)\b[^.;]+$/i.test(context))return null;
  const tail=normalizeRequest(last[1]);
  if(!/^open\s/i.test(tail))return null;
  const action=parseIntent(tail);
  return action.type==='app'?action:null;
}

// "Find a playlist for studying", "Search for music to focus to": a music search, played in the
// person's player (asked once, then remembered) instead of an AI answer about playlists.
const MUSIC_NOUN='(?:playlists?|mix(?:es|tape)?|radio station|(?:some |a few )?(?:music|songs|tracks|tunes|albums?))';
const MUSIC_FIND=rx('^(?:(?:can|could) you\\s+|please\\s+)?(?:find|search(?: for)?|look for|look up|get|recommend|suggest|put on)\\s+(?:me\\s+)?(?:a\\s+|an\\s+|some\\s+|good\\s+)?((?:[\\w&\'-]+\\s+){0,3}?'+MUSIC_NOUN+'(?:\\s+(?:for|to|while|like|by|from|with|that)\\s+.{2,120})?)$','i');
const COPIED=/\s*\b(?:(?:from|of|using|based on|out of)\s+)?(?:what i(?: just| have)? copied|the (?:text|notes|transcript) i(?: just)? copied|the copied (?:text|notes|transcript)|(?:my|the) clipboard)\b/i;
function musicSearch(text){
  const clean=normalizeRequest(text).replace(/[.!?]+$/,'').trim();
  if(/\s(?:on|in|with)\s+(?:spotify|you ?tube)$/i.test(clean))return null;
  const m=MUSIC_FIND.exec(clean);if(!m)return null;
  // A file or folder is not music: "find my music folder", "search songs.xlsx".
  if(/\b(?:folder|files?|\.\w{2,4})\b|\bmy (?:music|songs)\b/i.test(clean))return null;
  const query=m[1].replace(/^(?:some|a few)\s+/i,'').trim();
  return {type:'clarify',message:'Which player should I use? Say “Spotify” or “YouTube”.',clarification:{kind:'player',slots:{request:('Play '+query).slice(0,300)}}};
}

const STOP=new Set('the a an to of on in my me for and or please can you i it is this that with at from do some'.split(' '));
function nearestCommands(clean,limit=2){
  const words=String(clean||'').toLowerCase().match(/[a-z]{4,}/g)?.filter(w=>!STOP.has(w))||[];
  if(!words.length)return [];
  let list;try{list=require('../ui/commands.json');}catch{return [];}
  return list.map(c=>{const hay=new Set(((c.title+' '+c.example).toLowerCase().match(/[a-z]{3,}/g)||[]).filter(w=>!STOP.has(w)));
      const score=words.reduce((n,w)=>n+(hay.has(w)||w.length>=5&&[...hay].some(h=>h.length>=5&&(h.startsWith(w.slice(0,5))))?1:0),0);return {example:c.example,score};})
    .filter(c=>c.score>=2||c.score===1&&words.length===1).sort((a,b)=>b.score-a.score).slice(0,limit).map(c=>c.example);
}

// "email anna about lunch" / "send a message to george on whatsapp saying hi" become a drafting question for the AI.
function messageDraft(clean){
  const t=String(clean||'').trim().replace(/[.!?]+$/,'');
  const via='(?:e-?mail|mail|text|sms|message|msg|whats ?app|telegram|messenger|dm)';
  let m=rx('^(?:please )?(?:send|write|compose|shoot)(?: an?)?(?: quick| short)? '+via+'(?: message)? to ([a-z][a-z .\'-]{0,30}?)(?: (?:on|via|through|in) (whats ?app|telegram|messenger|e-?mail|sms))?(?: (?:about|saying|that says|that|to say|telling (?:him|her|them))\\s*(.+))?$','i').exec(t);
  let channel=m&&(m[2]||t.match(rx('\\b'+via+'\\b','i'))[0]),who=m&&m[1],body=m&&m[3];
  if(!m){
    m=/^(?:please )?(e-?mail|mail|text|whats ?app|telegram|message|dm) (my (?:landlord|boss|mom|mum|dad|mother|father|wife|husband|friend|teacher|manager|team|sister|brother|partner|doctor|colleague|client|girlfriend|boyfriend|son|daughter)|[a-z][a-z'-]{1,20})(?: (?:on (whats ?app|telegram|messenger))?)?(?:\s*(?:about|saying|that|to say|:)?\s+(.+))?$/i.exec(t);
    if(!m||/^(?:me|my|us|them|him|her|it|this|that|the|a|an|everyone|all)$/i.test(m[2]))return null;
    channel=m[3]||m[1];who=m[2];body=m[4];
  }
  const kind=/mail/i.test(channel)?'email':'short message';
  if(!body||!body.trim())return {type:'clarify',message:`What should the ${kind} to ${who.trim()} say? Tell me in a few words, like “${kind==='email'?'Email':'Text'} ${who.trim()} that I’m running late”. I’ll write it and you send it. Talby never sends messages for you.`,clarification:{kind:'command'}};
  const prompt=`Write ${kind==='email'?'an email':'a short message'} to ${who.trim()}: ${body.trim()}. Keep it brief, friendly and ready to send. Reply with only the ${kind} text.`;
  return {type:'ai',text:prompt,fromWrite:true,draftOf:kind};
}

// "Could you please open Notepad for me?" -> "open Notepad". Only used as a retry when the request as written was not understood.
function stripPolite(text){
  let t=String(text||'').trim();
  for(let i=0;i<3;i++){
    const before=t;
    t=t.replace(/^(?:hey |hi |ok |okay )?(?:talby[,:]?\s+)?(?:(?:can|could|would|will) you(?: (?:please|maybe|possibly|just|kindly|quickly))*|(?:yo|um|uh|so|well|okay so)|please|maybe|kindly|i(?:'d| would) like you to|i want you to|i need you to|go ahead and|just)[,\s]+/i,'')
      .replace(/[\s,]*(?:\b(?:please|pls|plz|thanks|thank you|for me|if you can|if you don'?t mind|right now|now))?[\s.!?]*$/i,'').trim();
    if(t===before)break;
  }
  return t.length>=2&&t.length<=200&&!/(?:^|\s)(?:play|search(?: for)?|google|find|look up)$/i.test(t)?t:'';
}

const {takenBack}=require('./take-back.cjs');
function interpretRequestCore(text,{messages=[],now=Date.now(),pending=false,preparedPlan,readClipboard}={}){
  if(preparedPlan)return {type:'plan',steps:preparedPlan.map(validateAction)};
  // "No, I meant Discord" re-reads the previous request with the correction.
  const previous=[...messages].reverse().find(m=>m?.role==='user'&&typeof m.text==='string');
  if(previous&&parseCorrection(text)){const fixed=correctRequest(text,previous.text,parseIntent,{isAction:i=>i&&!['ai','clarify','cancel','help','preference','calculation','blocked','plan','listen'].includes(i.type)});if(fixed)return fixed.intent;}
  // "Just the first one" after a list answer: answered from that list on the PC (CAT-A313).
  if(messages.length){const lf=require('./list-followup.cjs'),want=lf.parseListFollowup(text);if(want){const list=lf.lastListAnswer(messages),res=list&&lf.answerFollowup(want,list);if(res)return {type:'help',topic:'note-answer',message:res.message};}}
  if(messages.length){const lf=require('./list-followup.cjs'),want=lf.parsePartFollowup(text);if(want){const last=lf.lastAnswer(messages),res=last&&lf.answerPart(want,last);if(res)return {type:'help',topic:'note-answer',message:res.message};}}
  // "Is Bluetooth on?", then "turn it off": the same thing, not whatever is playing (CAT-A384).
  // "Do that every morning" (CAT-A412) and "a bit more" (CAT-A413) read the request just before.
  if(previous&&!pending){
    const read=words=>interpretRequest(words,{now}),said=messages.filter(m=>m?.role==='user'&&typeof m.text==='string').slice(-12).map(m=>m.text);
    // "Open Chrome", then "And Excel too": only what changes needs saying (CAT-A629).
    const carried=require('./carry-over.cjs').parseCarryOver(text,said.at(-1)===text?said.slice(0,-1):said,read);if(carried)return carried.type==='calculation'?carried:validateAction(carried);
    const follow=require('./do-that.cjs').parseDoThat(text,previous.text,read)||require('./nudge-more.cjs').parseNudge(text,said,read);
    if(follow)return follow.type==='help'||follow.type==='clarify'?follow:validateAction(follow);
  }
  if(previous&&!pending){const same=require('./pc-state.cjs').stateFollowup(text,previous.text,parseIntent);if(same)return same;}
  // "Add up what I copied" (CAT-A633).
  if(!pending){const sum=require('./sum-it.cjs').parseSum(text,readClipboard);if(sum)return sum;}
  // "Search for what I copied", "open the link I copied", "google this" (CAT-A631).
  if(!pending){const copied=require('./copied.cjs').parseCopied(text,readClipboard);if(copied)return copied.type==='clarify'?copied:copied.type==='help'?copied:validateAction(copied);}
  const exact=require('./exact-zoom.cjs').exactZoom(text);
  if(exact){if(exact.message)return {type:'clarify',message:exact.message};text=exact.text;}
  let intent=parseIntent(text);
  {const refined=require('./search-refine.cjs').refine(text,intent,messages,parseIntent);if(refined)return refined;}
  // Everyday words for Tolby and the calendar: “What’s next?”, “Leave me alone until 3”, “How’s my week looking?” (CAT-A406).
  if(!pending&&['ai','blocked','timer-list'].includes(intent.type)){const said=require('./tolby-everyday.cjs').everyday(text,{messages,now});if(said){const again=typeof said==='string'?parseIntent(said):said.type==='clarify'?said:validateAction(said);if(!['ai','blocked'].includes(again.type))return again;}}
  // "Restart Chrome": close it, then open it again (a plain two-step plan, no new permissions).
  if(intent.type==='ai'){
    const again=/^(?:please )?(?:restart|relaunch|reopen|refresh)(?: the)? ([a-z0-9][a-z0-9 .+-]{1,30}?)(?: app)?[.!]?$/i.exec(text.trim());
    if(again&&!/^(?:computer|pc|laptop|windows|machine|page|tab|it|this|that)$/i.test(again[1])){
      const re=interpretRequest('close '+again[1]+' then open '+again[1],{now});
      if(re?.type==='plan'&&re.steps.length===2&&re.steps[0].type==='window'&&re.steps[1].type==='app')return re;
    }
  }
  // "Next window" is not a music command: Alt+Tab is never pressed for you, so name the app instead.
  if(/^(?:please )?(?:next|previous|other|switch|change)(?: the)? window$|^switch windows$|^alt tab$/i.test(text.trim().replace(/[.!?]+$/,'')))
    return {type:'clarify',message:'Which window? Say “Switch to Chrome” or “Switch to Notepad”. I never press Alt+Tab for you, so nothing jumps to the wrong place.',clarification:{kind:'command'}};
  {const edit=require('./select-words.cjs').parseEditWords(text);if(edit)return validateAction(edit);}
  {const picked=require('./select-words.cjs').parseSelectThen(text);if(picked)return {type:'plan',steps:picked.steps.map(validateAction)};}
  {const field=require('./field-type.cjs').parseFieldType(text);if(field)return {type:'plan',steps:field.steps.map(validateAction)};}
  {const said=text.trim().replace(/[.!?]+$/,'').replace(/^(?:(?:hey |ok |okay )?talby[,:]?\s+)?(?:please |can you |could you )?/i,'').replace(/ (?:please|now)$/i,'');
    // Two things here can sleep, and one of them may hold unsaved work.
    if(/^(?:go to sleep|sleep|go to bed|take a nap)$/i.test(said))return {type:'clarify',message:'The PC or me? Say “Put the PC to sleep”, or “Stop listening” to turn my microphone off.',clarification:{kind:'command'}};
    if(/^(?:close|shut) (?:all|every)(?: of)?(?: the| my)?(?: (?:open|browser|chrome))? tabs?$/i.test(said))return {type:'clarify',message:'I don’t close every tab at once, because a half-written form would be lost. Say “Close this tab”, or “Close Chrome” for the whole window.',clarification:{kind:'command'}};}
  // "Type my name in the first field" is not text to type: Talby types exactly what follows, after you click the field.
  if(/^(?:please )?(?:type|write|enter|fill in|put)\b.{1,80}\b(?:in|into|on) (?:the |this |that )?(?:first |second |next |last |search |name |email |password )?(?:field|box|form|input|textbox|text box)$/i.test(text.trim().replace(/[.!?]+$/,'')))
    return {type:'clarify',message:'I type exactly the words you say. Click the field first, like “Click the search box”, then say “Type” and the words.',clarification:{kind:'command'}};
  if(/^(?:please )?(?:delete|remove|erase) (?:my |the )?(?:last|latest|newest|most recent) note$/i.test(text.trim().replace(/[.!?]+$/,'')))
    return {type:'clarify',message:'I don’t delete notes for you, so nothing is lost by mistake. Say “Open my notes” and remove the line yourself.',clarification:{kind:'command'}};
  {const rm=/^(?:please )?(?:remove|delete|take) (.{2,60}?) (?:from|off) (?:my |the )?(?:to ?do |todo |task |shopping |grocery )?list$/i.exec(text.trim().replace(/[.!?]+$/,''));
   if(rm)return {type:'clarify',message:`I can tick it off instead: say “Mark ${rm[1].trim()} as done”. I don’t delete list items, so nothing disappears by mistake.`,clarification:{kind:'command'}};}
  if(/^(?:please )?(?:clear|empty|wipe|delete|erase) (?:my |the )?(?:to ?do |todo |task |shopping |grocery )?list$/i.test(text.trim().replace(/[.!?]+$/,'')))
    return {type:'clarify',message:'I don’t wipe a list in one go, so nothing is lost by mistake. Say “Mark milk as done” for one item, or open the list to clear it yourself.',clarification:{kind:'command'}};
  // Explorer's sort order is a view setting Talby does not drive: open the folder and say how.
  {const so=/^(?:please )?(?:sort|order|arrange) (?:my |the )?(downloads|documents|desktop|pictures|files)(?: folder)? by (date|name|size)$/i.exec(text.trim().replace(/[.!?]+$/,''));
   if(so)return {type:'clarify',message:`I don’t change how File Explorer sorts. Say “Open my ${so[1].toLowerCase()==='files'?'documents':so[1].toLowerCase()}”, then click the ${so[2].toLowerCase()==='date'?'Date modified':so[2][0].toUpperCase()+so[2].slice(1).toLowerCase()} column header. Click it again to flip the order.`,clarification:{kind:'command'}};}
  if(/^(?:please )?(?:start |set |make )?(?:an? |my )?(?:egg|boiled egg) timer$/i.test(text.trim().replace(/[.!?]+$/,'')))
    return {type:'clarify',message:'How runny? Say “Set a timer for 6 minutes” for a soft yolk, 9 for firm, or 11 for hard.',clarification:{kind:'timer'}};
  {const mm=/^(?:please )?remind me (?:to |about )(.+?) every (\d{1,3}|half an?|a few) ?(?:minutes?|mins?)$/i.exec(text.trim().replace(/[.!?]+$/,''))||/^(?:please )?(?:every|each) (\d{1,3}) ?(?:minutes?|mins?),? remind me (?:to |about )(.+)$/i.exec(text.trim().replace(/[.!?]+$/,''));
   if(mm)return {type:'clarify',message:'Repeating reminders ring every hour or more, between 08:00 and 22:00, so they never nag. Say “Remind me to '+(/^\d/.test(mm[1])?mm[2]:mm[1]).replace(/[“”"]/g,'').slice(0,60)+' every hour” for the closest, or “Set a timer for '+((/^\d/.test(mm[2])?mm[2]:/^\d/.test(mm[1])?mm[1]:'30'))+' minutes” for a single nudge.',clarification:{kind:'command'}};}
  {const tt=text.trim().replace(/[.!?]+$/,'');
   {const m=/^(?:please )?(capitali[sz]e|uppercase|lowercase|title case|make (?:it|that|this) (?:upper ?case|lower ?case|capitals?))(?: (?:that|this|it|the (?:selection|selected text)))?$/i.exec(tt);
    if(m)return validateAction({type:'click',name:'the selection',how:'select',edit:'tidy',put:/lower/i.test(m[1])?'lower':/^(?:cap|title)/i.test(m[1])?'title':'upper'});}
   const rp=/^(?:please )?(?:find and )?replace (?:(?:all|every)(?: the)? )?(.{1,60}?) with (.{1,60})$/i.exec(tt);
   if(rp)return {type:'clarify',message:'Find and replace is Ctrl+H in Word, Notepad and most editors. Say “Press Ctrl+H”, then “Type '+rp[1]+'”, press Tab, and “Type '+rp[2]+'”. I stay out of the replace button so nothing is changed all at once.',clarification:{kind:'command'}};}
  {const about=require('./about-talby.cjs').parseAbout(text);
   if(about){let version='';try{version=require('../../package.json').version||'';}catch{}return {type:'clarify',message:require('./about-talby.cjs').aboutAnswer(about,{version}),clarification:{kind:'command'}};}}
  // Calendar changes: Talby reads the calendar and adds events, it does not edit or cancel existing ones.
  if(/^(?:please )?(?:cancel|move|reschedule|postpone|delete|remove|change|push back) (?:my |the |that |this )?(?:\S+ ){0,3}?(?:meeting|appointment|event|call)s?(?: (?:to|until|for|on|at|from) .{1,30}| (?:today|tomorrow|tonight))?$/i.test(text.trim().replace(/[.!?]+$/,'')))
    return {type:'clarify',message:'I can read your calendar and add events, but I can’t change or cancel one yet, so nothing moves by mistake. Say “What’s on my calendar” to see it, then change it in your calendar app.',clarification:{kind:'command'}};
  // Position words other than a number ("the last link") would be searched on screen as the word "last": say what works instead.
  if(/^(?:please )?(?:click|press|tap|open) (?:on )?(?:the )?(?:last|bottom|top|middle|first) (?:link|button|tab|item|option|icon)$/i.test(text.trim().replace(/[.!?]+$/,''))&&intent.type==='click'&&intent.name==='last')
    return {type:'clarify',message:'I find things by the words on them. Say “Click” and the words you can see, like “Click Pricing”. “Click the second button” works too.',clarification:{kind:'command'}};
  // Filling in personal details is never guessed: Talby only types words you say.
  if(/^(?:please )?(?:fill (?:in|out)|enter|complete) (?:my |the )?(?:email|e-mail|name|address|phone(?: number)?|password|card(?: number| details)?|details|form)(?: for me)?$/i.test(text.trim().replace(/[.!?]+$/,'')))
    return {type:'clarify',message:'I don’t fill in personal details by myself. Click the field first, like “Click the email box”, then say “Type” and the words.',clarification:{kind:'command'}};
  // “Open the other one” has no earlier choice to point at: say so instead of launching an app called “other one”.
  if(/^(?:please )?(?:open|launch|start|switch to|go to) (?:the )?(?:other|another|different|same|previous|last) one$/i.test(text.trim().replace(/[.!?]+$/,'')))
    return {type:'clarify',message:'Tell me the name, like “Open Chrome” or “Switch to Notepad”. Say “What’s open?” to see your windows.',clarification:{kind:'command'}};
  // "Select all and copy" / "copy everything": two shortcuts in the app in front.
  if(/^(?:please )?(?:select (?:all|everything)(?: (?:and|then) copy(?: it| that| all)?)?|copy (?:all|everything)(?: on (?:this|the) page)?)$/i.test(text.trim().replace(/[.!?]+$/,''))&&/copy|everything|all and/i.test(text)&&!/^(?:please )?select (?:all|everything)$/i.test(text.trim().replace(/[.!?]+$/,'')))
    return {type:'plan',steps:[{type:'keys',combo:'ctrl+a',repeat:1},{type:'keys',combo:'ctrl+c',repeat:1}]};
  // "Copy the URL": select the address bar, then copy it. Two shortcuts in the browser in front.
  if(/^(?:please )?copy (?:the |this |current )?(?:page |web ?site )?(?:url|link|address)(?: (?:of|to|for) (?:this|the) (?:page|site|website)| to (?:the )?clipboard)?$/i.test(text.trim().replace(/[.!?]+$/,'')))
    return {type:'plan',steps:[{type:'keys',combo:'ctrl+l',repeat:1},{type:'keys',combo:'ctrl+c',repeat:1}]};
  // Deleting is never done silently, and there is no undo for a bin that is emptied: point to the safe path.
  {const d=/^(?:please )?(?:delete|remove|erase|trash)\s+(?:the |my )?(?:(?:file|folder|document)s? (?:named |called )?|(?:file|folder)\s+)?(?:named |called )?(.{2,60})$/i.exec(text.trim().replace(/[.!?]+$/,''));const fileish=d&&(/^(?:please )?(?:delete|remove|erase|trash)\s+(?:the |my )?(?:files?|folders?|documents?)\b|\b(?:named|called)\b|\.[a-z0-9]{2,4}$/i.test(text.trim().replace(/[.!?]+$/,'')));
   if(fileish&&!/\b(?:tab|window|app|everything|all|history|cookies|cache|text|that|this|it|word|line|sentence|reminder|alarm|timer|note|task|event|meeting)\b/i.test(d[1]))
    return {type:'clarify',message:`I don’t delete files for you, so nothing disappears by mistake. I can find it so you can press Delete yourself: say “Find files named ${d[1].trim()}”.`,clarification:{kind:'command'}};}
  if(/^(?:please )?(?:mute|unmute) (?:this|the|my|that) (?:tab|site|page|video)$/i.test(text.trim().replace(/[.!?]+$/,'')))
    return {type:'clarify',message:'Chrome has no keyboard shortcut for muting one tab. Right-click the tab and choose “Mute site”. To silence everything, say “Mute”.',clarification:{kind:'command'}};
  // Another monitor. "The left screen" is the screen on that side, not a side of this one.
  {const w=/^(?:please )?(?:move|send|put|throw|push|shift|drag|get|show)\s+(?:the |my )?(this|it|that|.{2,40}?)(?:\s+window)?\s+(?:to|onto|on|over to)\s+(?:my |the )?(other|second|2nd|next|left|right|left-hand|right-hand|external|another|primary|main|first|big|tv)\s+(?:monitor|screen|display|tv)$/i.exec(text.trim().replace(/[.!?]+$/,'').replace(/\s+(?:please|now)$/i,''));
   if(w&&!/\b(?:this|that|it)\b.+/i.test(w[1])||w&&/^(?:this|that|it)$/i.test(w[1])){const to=/^left/i.test(w[2])?'left':/^(?:primary|main|first)$/i.test(w[2])?'main':/^right/i.test(w[2])?'right':'other',current=/^(?:this|it|that|window)$/i.test(w[1]);
    if(current||!guessedApp(w[1]))return {type:'window',op:'screen',to,...(current?{target:'current'}:{app:w[1].trim()})};}}
  // Music transport goes to Spotify right after Spotify was opened, otherwise to the active media session.
  if(intent.type==='media'){const spotify=resolveSpotifyFollowup(text,messages,now);if(spotify)return spotify;}
  // “Open the first result” right after a search opens that search’s top result.
  if(intent.type==='clarify'&&intent.clarification?.kind==='search-open'){const top=resolveSearchFollowup(intent,messages,parseIntent,now);if(top)return top;}
  // "Translate what I copied" becomes an ordinary question carrying the copied text, read only now.
  if(intent.type==='clipboard-ask')intent=typeof readClipboard==='function'?clipboardPrompt(intent,readClipboard()):{type:'clarify',message:'Talby can’t read the clipboard here.',clarification:{kind:'command'}};
  // "Create meeting notes from what I copied as a Word document": the file is written from the copied text.
  if(intent.type==='deliverable'&&COPIED.test(intent.topic)){
    const copied=typeof readClipboard==='function'?readClipboard():'';
    if(typeof copied!=='string'||!copied.trim())return {type:'clarify',message:'Nothing is copied. Copy the notes or transcript first, then ask again.',clarification:{kind:'command'}};
    if(copied.length>12000)return {type:'clarify',message:`The copied text is ${copied.length.toLocaleString('en-US')} characters. I can work with up to 12,000 at a time. Copy a shorter part.`,clarification:{kind:'command'}};
    intent={...intent,topic:intent.topic.replace(COPIED,'').replace(/^(?:create|make|write|draft|turn)\s+(?:me\s+)?/i,'').replace(/\s+(?:into|as)$/i,'').trim(),source:copied};
  }
  if(intent.type==='ai'&&intent.fromClipboard)return intent;
  if(pending&&intent.type==='ai')return intent;
  if(intent.type==='ai'){
    // The spoken form too: "Talby, what time is it?", "Okay, what's 12 times 7".
    const spoken=normalizeRequest(text);
    const calculation=calculationRequest(text)||quickAnswer(text,{now:new Date(now)})||(spoken!==text.trim()?calculationRequest(spoken)||quickAnswer(spoken,{now:new Date(now)}):null);
    if(calculation)return calculation;
    // Politeness and punctuation around a command ("snap this window left please", "organize my desktop?"): read the plain request.
    {const plain=stripPolite(text);if(plain&&plain!==text.trim()){const again=interpretRequest(plain,{now,messages,pending,readClipboard});if(again&&!['ai','blocked'].includes(again.type))return again;}}
    // The same request in other people's words ("shut Chrome", "screenshot this").
    {const plain=otherWords(text);if(plain){const again=interpretRequest(plain,{now});if(again&&(!NOT_ACTIONS.has(again.type)||again.type==='start-app'&&WINDOWS_TOOLS.test(plain)||again.type==='clarify'&&(/^(Before dawn|What should the email)/.test(again.message)||again.clarification?.kind==='desktop-split'))&&!(again.type==='window'&&guessedApp(again.app)))return again;}}
    // Typed typos ("opne chrome", "set a timmer"): accepted only when the corrected words become a real local action.
    {const fixed=fixTypos(text);if(fixed){const again=interpretRequest(fixed,{now});if(again&&!['ai','blocked','clarify','plan'].includes(again.type))return again;}}
    // Greeklish ("anoixe to spotify"): re-read in Greek, keeping only a real local action.
    const greek=fromGreeklish(text);
    if(greek){const again=interpretRequest(greek,{now});if(again&&!['ai','blocked','clarify'].includes(again.type))return again;}
  }
  const gap=analyticsWorkflowGap(text);
  if(gap&&['ai','clarify'].includes(intent.type))return blocked('integration-unavailable',gap);
  // "Open Spotify, no, Chrome" is one corrected request, never a two-step plan.
  if(isSelfCorrected(intent))return intent;
  // "Rehearse: open Spotify and set a timer" is one rehearsal of the whole request; splitting it first would lose the word Rehearse.
  {const rehearsal=require('./rehearse.cjs').parseRehearse(text);if(rehearsal)return rehearsal;}
  // "Tell me when this says Done, then set a timer" is one watch with a follow-up, not a two-step plan.
  if(intent.type==='help'&&intent.topic==='screen-watch')return intent;
  const compound=inspectLocalPlan(text,intent);
  // "Tick the terms and conditions box" is one box whose name has an "and" in it.
  if(compound?.failedStep&&intent.type==='click'&&intent.want&&/(?:box|toggle|switch|option)[.!?]*$/i.test(text.trim()))return intent;
  // Shutting down, restarting or sleeping ends everything else, so it is only ever asked for on its own.
  if(compound?.steps?.some(step=>step.type==='power'))return blocked('power-in-plan','Ask for shut down, restart or sleep on its own, after the other steps. No steps ran.');
  if(compound?.steps)return {type:'plan',steps:compound.steps};
  if(compound?.reason==='share-browser-after-handoff')return blocked('incomplete-workflow',
    'A browser handoff cannot choose a shared Chrome tab. Open the page, share or select it in Talby, then ask me to read or use that tab. No steps ran.');
  if(compound?.reason==='interactive-guide')return blocked('incomplete-workflow',
    'Ask for the guide on its own. You control each step. No actions ran.');
  if(compound?.failedStep)return blocked('incomplete-workflow',
    'Step '+compound.failedStep+' needs a supported action or more detail. No steps ran. Use Explore commands to check what Talby can do.');
  if(intent.type==='search'&&!intent.site){const music=musicSearch(text);if(music)return music;}
  if(['blocked','clarify','start-app'].includes(intent.type)&&!pending){const plain=otherWords(text);if(plain){const again=interpretRequest(plain,{now});if(again&&!NOT_ACTIONS.has(again.type)&&!(again.type==='window'&&guessedApp(again.app)))return again;}}
  if(intent.type==='blocked'){const fixed=fixTypos(text);if(fixed){const again=interpretRequest(fixed,{now});if(again&&!['ai','blocked','clarify','plan'].includes(again.type))return again;}}
  if(intent.type!=='ai')return intent;
  const technical=textRequirements(text);
  if(technical.quality==='high')return intent;
  const qualified=resolveSpotifyFollowup(text,messages,now)||standaloneOpen(text);
  if(qualified)return qualified;
  const clean=normalizeRequest(text);
  const folded=clean.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  // Transport phrases without a named player ask which player, in both languages.
  // Timers, alarms and the stopwatch are not players: "pause the timer" never asks for Spotify.
  const music=musicSearch(text);
  if(music)return music;
  const timing=/\b(?:timers?|alarms?|stopwatch|reminders?|countdown)\b|χρονομετρ|ξυπνητηρ|υπενθυμισ/.test(folded);
  if(!timing&&(/^(?:(?:okay|ok)[,:]\s*)?(?:play|resume|pause|skip|next)\b/i.test(clean)||
     /^(?:(?:okay|ok)[,:]\s*)?(?:stop (?:the |my )?(?:music|song|track|playback)|(?:go back to |play )?(?:the )?previous (?:song|track))\b/i.test(clean)||
     /^(?:(?:okay|ok)[,:]\s*)?(?:find|search for|look for|recommend)(?: me)? (?:a |an |some )?(?:(?:good|nice|new|chill|relaxing|upbeat) )?(?:playlists?|music|songs?|albums?)\b/i.test(clean)||
     /^(?:παιξε|παιξε μου|παυσε|επομενο|προηγουμενο)(?:\s|$)|^συνεχισε (?:τη|την) (?:μουσικη|αναπαραγωγη)|^παυση$|^σταματα (?:τη|την|το) (?:μουσικη|τραγουδι|αναπαραγωγη)/.test(folded))){
    // "Play Drake on YouTube" already names the player.
    const player=/\s(?:on|in|with|στο)\s+(you ?tube|γιουτιουμπ|spotify|σποτιφαι)[.!?]*$/i.exec(clean);
    if(player){const joined=playerFollowup(clean.slice(0,player.index),player[1],messages);if(joined)return joined;}
    return {type:'clarify',message:/[\u0370-\u03ff]/.test(clean)?'Σε ποια εφαρμογή; Πες «Spotify» ή «YouTube».':'Which player should I use? Say “Spotify” or “YouTube”.',clarification:{kind:'player',slots:{request:clean.slice(0,300)}}};
  }
  // Requests that need a mail, chat or tab connector Talby doesn't have yet get an honest answer and a
  // way forward, never an AI guess at what your inbox says (ACT-003).
  const missing=connectorGap(clean);if(missing)return blocked('integration-unavailable',missing);
  // Writing requests are questions for the AI: it drafts the text in the chat. Talby never sends it.
  if(writingRequest(text))return intent;
  {const fixed=fixTypos(text);if(fixed){const again=interpretRequest(fixed,{now});if(again&&!['ai','blocked','clarify','plan'].includes(again.type))return again;}}
  // "email anna about lunch", "WhatsApp george hi": Talby never sends for you; it drafts the words and you send them.
  const message=messageDraft(clean);if(message)return message;
  // "install vlc": the Microsoft Store search, where install is one click you make yourself.
  const install=/^(?:please )?(?:install|download|get me)(?: the)? ([a-z0-9][a-z0-9 .+-]{0,40}?)(?: app| for me| on my (?:pc|computer))?[.!]?$/i.exec(clean);
  // “Get me directions to the airport” is not an app to install.
  if(install&&!(/get me/i.test(clean)&&/\b(?:to|for|from|of|about|with|directions)\b/i.test(install[1]))&&!/^(?:it|that|this|them|something|an? .+|(?:ready|set up|setup|started|going|up to speed)(?: .*)?|(?:this|that|the|my) (?:file|page|image|picture|photo|video|pdf|document|link)s?|windows updates?|updates?)$/i.test(install[1])){
    const url='https://apps.microsoft.com/search?query='+encodeURIComponent(install[1].trim().toLowerCase());
    try{return validateAction({type:'address',host:'apps.microsoft.com',url});}catch{/* fall through */}
  }
  if(explicitAction(text)){
    // Never a dead end (CAT-A268): the refusal names the closest things Talby can do right now.
    // A web search always works, so it is always one of the options.
    const close=[...nearestCommands(clean),...(clean.length>=4&&clean.length<=80?['Search the web for '+clean.replace(/[.!?]+$/,'')]:[])].slice(0,3);
    return blocked('unsupported-action','That action is not connected to a Talby tool yet. Or say watch me, do it once, and I’ll do it next time.'+(close.length?' Closest things I can do: '+close.map(c=>'“'+c+'”').join(' or ')+'.':' Open Explore commands for the actions available on this PC.'));
  }
  return intent;
}

// A trailing "please", "thanks" or "?" is not part of a name or target: "switch to Word please" is "switch to Word",
// "rename a.txt to b.txt?" is not a file called "b.txt?". A question stays a question for the AI, with its original words.
// People talk around a request: "Um, …", "Okay, so …", "I want you to …", "… for me, thanks" (CAT-A446).
const LEAD_IN=/^\s*(?:(?:(?:hey |ok |okay )?talby[,:]?\s+)?(?:(?:u+m+|u+h+|uhm+|erm|hmm+)[,.…]*\s+|(?:okay|ok),? so,?\s+|(?:alright|all right),?\s+|(?:yeah|yep),?\s+(?=(?:stop|pause|play|open|close|turn|set|mute|unmute|make|take|what)\b)|i (?:want|need) you to\s+|i(?:'d|’d| would) like you to\s+))+/i;
const TAIL=/(?:,?\s+(?:for me|thanks|thank you|please))+\s*([.?!]*)$/i;
// “now” often means something (“open now”, “join now”), so it is dropped only when nothing else fits.
const NOW=/,?\s+now\s*([.?!]*)$/i;
// Commands that take no name: a trailing “now” was never part of one.
const NAMELESS=new Set(['numbers','help','system','style-save']);
// Here the last words are part of what is wanted: typed, searched, played or saved exactly as said.
const KEEPS_WORDS=/^(?:(?:please|can you|could you|would you) )*(?:type|write|dictate|say|note|take a note|remember|remind|add|send|tell|text|email|message|reply|search|play|ask|look up|google|translate|define|spell|how|what does)\b/i;
const UNSURE=new Set(['ai','clarify','blocked']);
// A word said twice while finding the sentence: "Open, open calculator". Searching and playing need the pause,
// since a title may really repeat the word.
const AGAIN=/^(?:(open|close|launch|start|mute|pause|take|set|turn|find|show|scroll|go|switch)[,.…]*\s+(?=\1\b)|(search|play)[,.…]+\s+(?=\2\b))/i;
const LETS=/^let(?:'|’)?s\s+/i;
// A breath is not a word. The recognizer writes it as a comma, dots or a full stop: “Turn down... Spotify”,
// “Lock my, computer”, “Open. Notepad.” The sentence is read again without the mark only when that helps.
const DOTS=/(?<=[\p{L}\d])\s*(?:\.{2,}|…)(?=\s*[\p{L}\d])/gu;
const COMMA=/(?<=\p{L}),(?=\s+[\p{L}\d])/gu;
// A full stop counts only after a first word or two that cannot be a sentence of their own.
const EARLY_STOP=/^(\s*[\p{L}'’]+(?: [\p{L}'’]+)?)\.(?=\s+[\p{L}\d])/u;
const unpause=said=>said.replace(DOTS,' ').replace(/,(?= dot (?:com|org|net|gr)\b)/gi,'').replace(/\s{2,}/g,' ');
// A breath right after the verb is never part of what follows: “Remind me, to …”, “Search YouTube... for …”.
const LEAD_PAUSE=/^(\s*(?:(?:hey |ok |okay )?talby[,:]? )?(?:remind me(?: to)?|search(?: youtube| google)?(?: for)?|play|type))(?:\s*(?:,|\.{2,}|…))+(?=\s)/i;
// A question back is more use than a shrug.
const heardAs=intent=>!UNSURE.has(intent.type)?2:intent.type==='clarify'?1:0;
// Everyday ways of asking for things this PC already does (CAT-A593).
function everyday(text){
  const t=String(text).replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().replace(/[.!?]+$/,'').toLowerCase();
  if(/^(?:dim (?:everything|it all|the lights)(?:,? .*)?|my eyes (?:hurt|are (?:tired|burning)))$/.test(t))return {type:'system',control:'brightness-down'};
  let m=/^what (?:did i|have i) download(?:ed)? (?:this (?:morning|afternoon|evening)|today|tonight)$/.test(t);
  if(m)return {type:'files',op:'recent',folder:'downloads',days:0};
  if(/^(?:where(?:'s| is) |find )?(?:the |that )?(?:file|document|thing) i was (?:working on|editing) (?:last week|yesterday|the other day|earlier)$/.test(t))return {type:'files',op:'recent',days:7};
  m=/^(?:play|put on) (?:me )?(?:something|some music|music) (?:for (studying|working|sleeping|reading|cooking|the gym|focus)|(relaxing|calm|chill|upbeat|happy))$/.exec(t);
  if(m)return {type:'search',site:'youtube',query:`${m[1]||m[2]} music`};
  return null;
}
// A looser way of saying a command Talby already knows (CAT-A597): it is read as that command.
const SAID_AS=[
  [/^(?:let me see|show me|get me to) (?:the |my )?desktop$/i,'show desktop'],
  [/^open (?:the (?:thing|app|one)|whatever) i (?:use|listen) (?:for|to) (?:my )?music(?: with)?$/i,'open Spotify'],
  [/^(?:my |the )?(?:screen|text|everything)(?: on (?:my|the) screen)? is (?:way )?too small(?: to (?:read|see))?$/i,'open display settings'],
  [/^shut (?:everything|it all) down(?: for (?:the night|tonight|today))?$/i,'shut down the computer'],
];
const saidAs=text=>SAID_AS.find(([re])=>re.test(String(text).replace(/\s+/g,' ').trim().replace(/[.!?]+$/,'')))?.[1]||null;
function interpretRequest(text,options={}){
  // Bare game launches belong to the user. Leave move requests and media to their own routes.
  if(typeof text==='string'&&!options.preparedPlan&&text.length<=400&&!/[\r\n]/.test(text)){
    const command=normalizeRequest(text).replace(/^(?:you now |(?:basically|just|now|please)[, ]+)/i,'').trim();
    // Resolve spoken context before the compound parser splits the request.
    // Carry explicit browser choice through navigation, only for known destinations.
    const browserCommand=command.replace(/^(?:(?:hey )?talby[, ]+)?(?:(?:please|can you|could you|let me) )*/i,'');
    const destination=/^(?:(?:open|launch|start) (?:google )?chrome(?:,? (?:and then|and|then|to)|,)|in (?:google )?chrome,?(?: to)?) (.+)$/i.exec(browserCommand);
    const action=destination?destination[1]:browserCommand;
    const site=/^(?:open|visit|go to|navigate to|take me to) ([\w ]+)[.!?]*$/i.exec(action);
    if(destination&&site&&!/\b(?:then|and|without|except|instead)\b/i.test(site[1])){
      const {parseOpenTarget,WEBSITES}=require('./intent.cjs');
      const target=parseOpenTarget(site[1]+' in chrome');
      if(target?.type==='website'&&target.browser==='chrome'&&Object.hasOwn(WEBSITES,target.target))return target;
    }
    // Talby is already open. Never discard an additional action or a negation.
    const media=command.replace(/^(?:open|launch) (?:talby|spotify),? (?:and then|and|then) /i,'');
    if(/^play /i.test(media)&&!/(?:\b(?:and|then|after|before|except|instead|without|don't|never)\b|[;:])/i.test(media)){
      const track=/^play (?:(?:some )?(?:music|a song|a track) )?(?:in|on) spotify (?:by )?(.+)$/i.exec(media);
      if(track||media!==command){
        const lookup=require('./spotify-command.cjs').parseSpotifyLookup(track?'play '+track[1].replace(/[.!?]+$/,'')+' on Spotify':media);
        if(lookup?.type==='spotify-find'&&lookup.play)return lookup;
      }
    }
    const game=/^(play|start|open) (?:some |a game of |the game )?(chess|sudoku|solitaire|2048|minesweeper|wordle)(?: game)?( online)?(?: (?:in|on|using) (?:google )?chrome)?(?: please)?[.!?]*$/i.exec(action);
    if(game){
      const target=game[2].toLowerCase(),chrome=Boolean(destination)||/\bchrome\b/i.test(action);
      // Preserve direct play as a Metis goal when the user may already be on a board.
      if(!chrome&&!game[3]&&/^play$/i.test(game[1])&&/^play \w+$/i.test(command))return {type:'ai',text};
      return {type:'website',target,url:require('./intent.cjs').WEBSITES[target],...(chrome?{browser:'chrome'}:{})};
    }
  }
  if(typeof text==='string'&&!options.preparedPlan&&text.length<=120){const known=saidAs(text);if(known)text=known;}
  if(typeof text==='string'&&!options.preparedPlan&&text.length<=120){const plain=everyday(text);if(plain)return plain;}
  if(typeof text==='string'&&!options.preparedPlan)text=text.replace(LEAD_PAUSE,'$1');
  const got=interpretWords(text,options);
  if(got?.type==='window'&&got.op==='focus'&&require('./meaning.cjs').calculatorMode(text))return {type:'ai',text};
  if(typeof text!=='string'||options.preparedPlan||text.length>200)return got;
  // Dots are never meant inside a command; words to type or keep may want theirs, so those wait until nothing else fits.
  const dotted=unpause(text);
  if(dotted!==text&&!KEEPS_WORDS.test(dotted)){const better=interpretWords(dotted,options);if(!UNSURE.has(better.type))return better;}
  // A long sentence's commas are its grammar (“Research these options, compare them, and …”), not breaths.
  if(!UNSURE.has(got.type)||text.trim().split(/\s+/).length>12)return got;
  const smooth=dotted.replace(EARLY_STOP,'$1').replace(COMMA,'');
  if(smooth===text)return got;
  const better=interpretWords(smooth,options);
  return heardAs(better)>heardAs(got)?better:got;
}
function interpretWords(text,options={}){
  if(typeof text!=='string'||options.preparedPlan||text.length>200)return interpretSaid(text,options);
  let said=readFirst((text.replace(LEAD_IN,'')||text).replace(AGAIN,''));
  let got=interpretSaid(said,options);
  // "Let's scroll down" is a request; "let's talk about Rome" is for the AI, as said.
  if(UNSURE.has(got.type)&&LETS.test(said)){const rest=said.replace(LETS,''),better=interpretSaid(rest,options);if(!UNSURE.has(better.type)){got=better;said=rest;}}
  for(const tail of [TAIL,NOW]){
    // Words to type that are already in quotes are safe: a “please” after the quotes belongs to Talby.
    if(!tail.test(said)||tail===TAIL&&KEEPS_WORDS.test(said)&&!UNSURE.has(got.type)&&!/["”]\s+(?:into|in)\s/.test(said))continue;
    const short=said.replace(tail,'$1');if(!/[a-z]/i.test(short))continue;
    const better=interpretSaid(short,options);
    // “Click for me” names nothing: ask which one rather than looking for a button called “for me”.
    if(got.type==='click'&&better.type==='blocked')return better;
    if(!UNSURE.has(better.type)&&(tail===TAIL||UNSURE.has(got.type)||NAMELESS.has(better.type)&&better.type!==got.type||got.type==='files'&&better.type!=='files'&&/ now$/i.test(got.query||'')))got=better;
  }
  return got;
}
function interpretSaid(text,options={}){
  if(!options.preparedPlan&&takenBack(text))return {type:'cancel'};
  // “Rewind 2 minutes and 30 seconds” is one move, not two steps; “go to 2:30” is a moment, not an app (CAT-A369).
  if(typeof text==='string'&&text.length<=160){
// "Check the news", "show the time in London", "give me the date": a question, whichever verb it starts with.
    {const ask=/^\s*(?:(?:hey |ok |okay )?talby[,:]?\s+)?(?:please |can you |could you )?(?:check|show|show me|tell me|give me|read me|read|let me see|see|say|look at|look up) (?:the |today'?s )?((?:current |latest )?(?:time|date|day|news|headlines|score)(?: (?:in|for|of|about|on) .{2,60}| (?:today|now|right now))?)[.!?]*\s*$/i.exec(text);
      if(ask){const got=interpretRequest("what's the "+ask[1].replace(/ (?:right )?now$/i,'').replace(/^current /i,''),options);if(got&&!NOT_ACTIONS.has(got.type)&&got.type!=='clarify')return got;}}
        const bare=text.replace(/^\s*(?:(?:hey |ok |okay )?talby[,:]?\s+)?/i,''),seek=require('./media-seek.cjs').parseSeek(bare);if(seek)return seek;
    const pages=/^(?:please )?(?:go|take me) (back|forward) (?:(two|2|three|3|four|4) (?:pages?|times|steps)|(twice))[.!]*$/i.exec(bare.trim());
    if(pages)return {type:'keys',combo:pages[1].toLowerCase()==='back'?'alt+left':'alt+right',repeat:pages[3]?2:{two:2,three:3,four:4}[pages[2].toLowerCase()]||+pages[2]};
    // One wish, not two steps (CAT-A414).
    const cycle=/^(?:please )?(?:turn|switch) (?:the |my )?(wi-?fi|bluetooth) off and (?:then )?(?:turn it )?(?:back )?on(?: again)?[.!]*$/i.exec(bare.trim());if(cycle)return interpretRequest('restart my '+cycle[1],{now:options.now});
    // “Sorry?” asks for it again; “Sorry” is an apology, and is answered like one (CAT-A394).
    if(/^(?:i'?m )?sorry[,.]?(?: what)?\s*\?+$/i.test(bare.trim().replace('’',"'")))return {type:'repeat'};
    const mode=require('./media-modes.cjs').parseMode(bare);if(mode)return mode;
    // Before anything can guess: an emergency gets a number, not a chat (CAT-A377).
    const call=require('./phone-calls.cjs').phoneCall(bare);if(call)return call;
    // "I'm on a call", "Movie time", "Be right back for ten minutes" (CAT-A388).
    const now=require('./situations.cjs').parseSituation(bare,words=>interpretRequest(words,{now:options.now}));if(now)return now;
    const small=require('./eject.cjs').parseEject(bare)||require('./find-mouse.cjs').parseFindMouse(bare);if(small)return small;
    // "My mouse is too fast", "My taskbar disappeared" (CAT-A419).
    const tweak=require('./windows-tweaks.cjs').parseTweak(bare);if(tweak)return validateAction(tweak);
    // "Is the file I just downloaded safe?", "Scan for viruses" (CAT-A442).
    const scan=require('./virus-scan.cjs').parseScan(bare);if(scan)return scan;
    // "Close everything except Chrome and Word" is one wish, not two steps (CAT-A441).
    const only=require('./only-this.cjs').parseOnly(bare,require('./window-control.cjs').processesFor);if(only)return only;
    // "Nobody can hear me", "My laptop is hot", "My disk is full" (CAT-A440).
    const wrong=require('./whats-wrong.cjs').parseWrong(bare);if(wrong)return wrong;
    // "Word is frozen", "Is anything stuck?" (CAT-A410).
    const hang=require('./stuck.cjs').parseStuck(bare);if(hang)return hang;
    const boot=require('./start-up.cjs').parseStartUp(bare);if(boot)return boot;
    // "Open what I just closed", "What did I just close?" (CAT-A399).
    const shut=require('./just-closed.cjs').parseJustClosed(bare);if(shut)return shut;
    const sound=require('./sound-device.cjs').parseSoundDevice(bare);if(sound)return validateAction(sound);
    // "When I open Zoom, pause the music", "Tell me when the battery is full" (CAT-A389).
    const desk=require('./desk-time.cjs').parseDeskTime(bare);if(desk)return desk;
    // "Join my meeting" (CAT-A415).
    const join=require('./join-meeting.cjs').parseJoin(bare);if(join)return validateAction(join);
    // "Remind me when I'm back", "Ten minutes before my meeting", "after lunch" (CAT-A418).
    // "Stop after this song", "Remind me when the movie ends" (CAT-A443).
    const song=require('./after-song.cjs').parseAfter(bare,words=>interpretRequest(words,{now:options.now}));if(song)return song;
    const moment=require('./remind-moment.cjs').parseMoment(bare,words=>interpretRequest(words,{now:options.now}),new Date(options.now??Date.now()));if(moment)return ['timer','calendar'].includes(moment.type)?validateAction(moment):moment;
    // "Open Outlook every weekday at 9", "Every morning, open my news" (CAT-A411).
    const often=require('./every-day.cjs').parseEveryDay(bare,words=>interpretRequest(words,{now:options.now}));if(often)return often;
    const rule=require('./rules.cjs').parseRule(bare,words=>interpretRequest(words,{now:options.now}));if(rule)return rule;
    // "Pause the music in 20 minutes", "Mute for ten minutes" (CAT-A386).
    const wait=require('./later.cjs').parseLater(bare,words=>interpretRequest(words,{now:options.now}));if(wait)return wait.type==='clarify'?wait:wait.type==='plan'?{type:'plan',steps:wait.steps.map(validateAction)}:validateAction(wait);
    // Streaming sites put these on a button.
    const skip=/^(?:please )?skip (?:the |this |that )?(?:(intro|recap|credits)|ads?|advert(?:s|isement)?|commercials?)[.!?]*$/i.exec(bare.trim());
    if(skip)text='click skip'+(skip[1]?' '+skip[1].toLowerCase():'');
  }
  // "Play Coldplay on Spotify, no, on YouTube": only the player changes.
  if(typeof text==='string'&&text.length<=260)text=text.replace(/^(.{0,40}\bplay .{1,120}? on )(?:spotify|youtube),? (?:no|sorry|actually|wait|i mean)[,.]? (?:(?:no|wait|i mean|make it)[,.]? )?(?:on )?(spotify|youtube)([.!]?)$/i,'$1$2$3');
  // Speech recognition and fast typing drop the apostrophe: "whats on my clipboard" means "what's on my clipboard".
  if(typeof text==='string')text=text.replace(/^(\s*(?:(?:hey |ok |okay )?talby[,:]?\s+)?)whats\b/i,"$1what's");
  if(typeof text==='string')text=require('./number-words.cjs').wordsToDigits(text);
  // Everyday short forms: "save this as a pdf" is the page, "take me back" is Back, "take a photo" opens the camera.
  if(typeof text==='string'){
    text=text.replace(/^(\s*(?:(?:hey |ok |okay )?talby[,:]?\s+)?(?:please\s+)?)save (?:this|it|that) as (?:a )?pdf\s*[.!?]*$/i,'$1save this page as pdf')
      .replace(/^(\s*(?:(?:hey |ok |okay )?talby[,:]?\s+)?(?:please\s+)?)take me back\s*[.!?]*$/i,'$1go back')
      .replace(/^(\s*(?:(?:hey |ok |okay )?talby[,:]?\s+)?(?:please\s+)?)take (?:a )?(?:photo|selfie|picture of me)\s*[.!?]*$/i,'$1open the camera');
  }
  // "Apps and features" is one Settings page, so "and" must not split it into two apps.
  if(typeof text==='string')text=text.replace(/\b(?:apps|programs) (?:and|&) features\b/ig,'apps settings');
  // "Open reddit in a new tab": a site always opens as a tab in the browser; "open my latest screenshot" is the newest picture, not an app.
  if(typeof text==='string'){
    text=text.replace(/^(\s*(?:(?:hey |ok |okay )?talby[,:]?\s+)?(?:please\s+)?(?:open|go to|visit|launch|load)\s+)(.{2,60}?)\s+in\s+(?:a\s+|the\s+)?(?:new|another|separate)\s+(?:tab|window)\s*[.!?]*$/i,'$1$2');
    text=text.replace(/^(\s*(?:(?:hey |ok |okay )?talby[,:]?\s+)?(?:please\s+)?)(?:open|show|show me|pull up)\s+(?:me\s+)?(?:the\s+|my\s+)?(?:last|latest|newest|most recent)\s+screenshot\s*[.!?]*$/i,'$1open the newest picture');
  }
  // Words to be typed keep their ending: "type dear sir new line thank you" types "thank you" too.
  if(typeof text==='string'&&!options.preparedPlan&&!/^\s*(?:(?:hey |ok |okay )?talby[,:]?\s+)?(?:please\s+)?(?:type|write|dictate|enter)\b/i.test(text)){
    const tail=/[\s,]*(?:\b(?:please|pls|plz|thanks|thank you))?[\s.!?]*$/i.exec(text);
    if(tail&&tail[0].trim()&&/[?!]|please|pls|plz|thanks|thank you/i.test(tail[0])){
      const bare=text.slice(0,tail.index).trim();
      // "Play Thank You" is a song, not "play" and some manners.
      if(bare.length>=2&&!/(?:^|\s)(?:play|search(?: for)?|google|find|look up)$/i.test(bare)){const inner=interpretRequestCore(bare,options);if(inner.type!=='ai')return inner;}
    }
  }
  return interpretRequestCore(text,options);
}

// Local text input is capped at 8 KB of question and history; longer requests suit cloud.
const LOCAL_INPUT_BYTES=6000;
// Automatic: this PC for quick questions, cloud for hard or long ones.
// Quality priority: cloud whenever available. Fast: a warm on-device model for
// quick questions, otherwise cloud. Cost efficient: like Automatic, with the
// gateway ranking for the lowest expected cost. Local only: never cloud.
// Manual: the chosen model, or On this PC. Without cloud, a hard request is
// attempted on the device and marked lowAccuracy instead of being blocked.
// A request that benefits from a stronger model than the small on-device one.
function isHardRequest(text,requirement=textRequirements(text)){
  return requirement.quality==='high'||advancedTask(text)||Buffer.byteLength(String(text),'utf8')>LOCAL_INPUT_BYTES;
}

function answerRoute(text,account,{mode='auto',localReady=true,localWarm=false,manualRoute=null}={}){
  const requirement=textRequirements(text);
  const routeMode=normalizeMode(mode),manual=routeMode==='manual'?normalizeManualRoute(manualRoute):null;
  const remote=routeMode!=='local'&&account?.configured&&account.signedIn&&account.plans?.[account.usage?.plan]?.cloudAvailable!==false;
  if(requirement.required.includes('webSearch'))return {...requirement,route:'blocked',reason:'research-unavailable',
    message:'Connected web research is unavailable in this build. Say “Search the web for …” to open a search you can review in your browser.'};
  const hard=isHardRequest(text,requirement);
  const local=(reason)=>{
    if(!localReady)return null;
    return {...requirement,route:'answer',model:'local-text',mode:routeMode,reason,...(hard?{lowAccuracy:true}:{})};
  };
  if(routeMode==='local')return local('local-only-mode')||{...requirement,route:'blocked',mode:routeMode,reason:'local-only-unavailable',
    message:'Local only is on, and on-device AI isn’t installed yet. Install it in Settings, or switch to Automatic if you’re happy for Talby to use cloud AI.'};
  if(routeMode==='manual'){
    if(manual==='on-device')return local('manual-on-device')||{...requirement,route:'blocked',mode:routeMode,reason:'manual-unavailable',message:'You chose On this PC, and on-device AI isn’t installed yet. Install it in Settings, or choose another model.'};
    if(manual&&remote)return {...requirement,route:'answer',model:'cloud',mode:routeMode,manualRoute:manual,reason:'manual-model'};
    return {...requirement,route:'blocked',mode:routeMode,reason:'manual-unavailable',message:manual?'The model you chose needs cloud AI. Choose On this PC, or switch back to Automatic.':'Choose a model for Manual in Settings, or switch back to Automatic.'};
  }
  const cloud=remote&&(routeMode==='quality'||hard||!localReady||routeMode==='fast'&&!localWarm);
  if(cloud)return {...requirement,route:'answer',model:'cloud',mode:routeMode,reason:routeMode==='quality'?'quality-mode':hard?'task-needs-cloud':routeMode==='fast'?'fast-mode':'on-device-unavailable'};
  if(hard&&!localReady)return {...requirement,route:'blocked',mode:routeMode,reason:'reasoning-unavailable',
    message:'This one needs more thought. Turn on on-device AI, or ask a shorter, specific question.'};
  // Not installed: the on-device answer path explains the one-time download.
  return local('on-device-text')||{...requirement,route:'answer',model:'local-text',mode:routeMode,reason:'on-device-text'};
}

// These blocks are fixed by setting up an AI, so their message carries the button.
const needsAiSetup=reason=>['reasoning-unavailable','local-only-unavailable','manual-unavailable'].includes(reason);

function previewRoute(text,context={}){
  const intent=interpretRequest(text,context);
  if(intent.type==='ai')return answerRoute(intent.text,context.account,{mode:context.routeMode,localReady:context.localReady!==false,localWarm:context.localWarm===true,manualRoute:context.manualRoute});
  if(intent.type==='plan')return {route:'workflow',types:intent.steps.map(step=>step.type),browser:intent.steps[0].browser};
  if(intent.type==='clarify')return {route:'clarification',kind:intent.clarification?.kind,requested:intent.clarification?.requested};
  if(intent.type==='document-result')return {route:'control',category:'control',reason:'local-control'};
  if(intent.type==='blocked')return {route:'blocked',reason:intent.reason};
  if(['cancel','help','preference','calculation','listen'].includes(intent.type))return {route:'control',type:intent.type};
  return {route:'local',...intent};
}

function routeMetadata(intent,account){
  if(intent.type==='ai')return answerRoute(intent.text,account);
  if(intent.type==='plan')return {route:'workflow',category:'workflow',reason:'validated-local-plan',required:['local-executor',...new Set(intent.steps.flatMap(step=>actionContract(step.type).scopes))]};
  if(intent.type==='clarify')return {route:'clarification',category:'clarification',reason:'missing-input'};
  if(intent.type==='blocked')return {route:'blocked',category:'unsupported-action',reason:intent.reason};
  if(['cancel','help','preference','calculation','listen'].includes(intent.type))return {route:'control',category:'control',reason:'local-control'};
  if(intent.type==='document-result')return {route:'control',category:'control',reason:'local-control'};
  const tool=actionContract(intent.type);
  return {route:'local',category:tool.risk==='high'?'consequential-action':tool.extension,reason:'validated-local-action',required:tool.scopes};
}

const GAP_MAIL='Talby can’t read your email yet, so it won’t guess what’s in it. Say “Open Gmail” or “Open Outlook” to check it yourself, or paste an email here and I’ll summarise it or draft a reply.';
const GAP_CHAT='Talby isn’t connected to Slack or Teams yet, so it won’t guess what was said. Paste the conversation here and I’ll summarise it or pull out the decisions.';
const GAP_TABS='Talby can’t group browser tabs yet. In Talby Chrome it can open, search, read and save pages: say “Search in Chrome for …”.';
function connectorGap(clean){
  const t=String(clean||'').toLowerCase().replace(/[’]/g,"'");
  if(/\b(?:paste|pasted|copied|this text|below|write|draft|compose)\b/.test(t))return '';
  const reading=/\b(?:find|show|search|summari[sz]e|read|check|list|label|archive|forward|prepare|go through|any|latest|last|new|unread|received|got|replied|answer)\b/;
  if(/\b(?:e-?mails?|inbox|gmail|outlook mail)\b/.test(t)&&reading.test(t)&&!/^(?:open|launch|start|go to)\b/.test(t))return GAP_MAIL;
  if(/\bmessages? (?:i(?:'ve)? (?:received|got)|i haven't (?:replied|answered)|from today|today)\b|\b(?:important|unread) messages\b|\blabel (?:these|those|the) messages\b/.test(t))return GAP_MAIL;
  if(/\b(?:slack|teams|discord)\b/.test(t)&&reading.test(t)&&!/^(?:open|launch|start|go to)\b/.test(t))return GAP_CHAT;
  if(/\b(?:latest|last|recent) (?:discussion|conversation|thread) (?:about|on|in)\b/.test(t))return GAP_CHAT;
  if(/\bgroup\b.*\btabs?\b|\btab groups?\b/.test(t))return GAP_TABS;
  return '';
}
module.exports={needsAiSetup,interpretRequest,answerRoute,isHardRequest,previewRoute,routeMetadata,localTextModel};
