/* Tolby brief card: Pip and one-tap chips under a morning brief or evening wrap. Pure; the chips just say what you could say. */
window.TalbyBriefCard=(function(){
  const BRIEF=/^[^\n]{1,40}’s (morning brief|evening wrap)\b/;
  const DONE=/^[^\n]{1,40}’s tidy-up is done\b/;
  const isDone=text=>DONE.test(String(text||''));
  // Two “not useful” in a row: a gentle offer to go quiet (one tap).
  const QUIET=/can be quiet for a while\. Say “([^”]{1,40}), quiet for 2 hours”\./;
  const isQuietOffer=text=>QUIET.test(String(text||''));
  // “Scheduled:\n1. …”: what Tolby is watching, with one tap to stop each (the same “Stop watching …” you could say).
  const isList=text=>/^Scheduled:\n\d+\. /.test(String(text||''));
  function stopChips(text){
    const out=[];for(const line of String(text).split('\n').slice(1)){
      const m=/^\d+\. (.+)$/.exec(line);if(!m)continue;const t=m[1];let say='',label='';
      let f=/^watching your (\w+) folder for new files$/.exec(t);
      if(f){say='Stop watching '+f[1];label='Stop: '+f[1]+' folder';}
      else if((f=/^following news on (.{2,60}) \((?:every hour|once a day)\)$/.exec(t))){say='Stop following '+f[1];label='Stop: '+f[1].slice(0,26);}
      else if((f=/^watching (\S+)/.exec(t))){say='Stop watching '+f[1];label='Stop: '+f[1].replace(/^https?:\/\//,'').slice(0,26);}
      else if((f=/^“([^”]{2,80})”/.exec(t))){say='Stop scheduled task '+f[1];label='Stop: '+f[1].slice(0,26);}
      if(say&&say.length<=200)out.push({icon:'hush',label,say});
      if(out.length>=3)break;}
    return out;
  }
  // The week recap (“Your week, from what Talby keeps on this PC”): jump to the log, the receipts, or what you missed.
  const isRecap=text=>/^Your week, from what Talby keeps on this PC:/.test(String(text||''));
  // “What did I miss?”: “X noticed 2 things:” gets the doing, the first thing's own words, and “forget number 1” as one-tap chips.
  const isMissed=text=>/^[^\n]{1,40} noticed \d+ things?:\n1\. /.test(String(text||''));
  function missedChips(text){
    const out=[],t=String(text);let m=/Say “([^”]{2,40}, do them)”/.exec(t);
    if(m)out.push({icon:'check',label:'Do them',say:m[1]});
    m=/^1\. [^\n]*? Say “([^”]{2,80})”\./m.exec(t);
    if(m&&!/do them|forget number/.test(m[1]))out.push({icon:'eye',label:m[1].length>28?m[1].slice(0,27)+'…':m[1],say:m[1]});
    m=/Say “([^”]{2,40}, forget number 1)”/.exec(t);
    if(m)out.push({icon:'hush',label:'Forget number 1',say:m[1],quiet:true});
    return out.slice(0,3);
  }
  // A topic you follow: where it stands when you start, then one card per new story.
  const TOPIC=/^(?:News on (.{2,60}), which you follow:\n1\. \[|Following (.{2,60}?)\. (?:Where it stands today:|Nothing ))/;
  const topicOf=text=>{const m=TOPIC.exec(String(text||''));return m?m[1]||m[2]:'';};
  const isTopic=text=>!!topicOf(text);
  const isTopicStart=text=>isTopic(text)&&/^Following /.test(String(text));
  // “Tolby held back 2 things today:”: Pip asleep, with one tap to see them now.
  const isNext=text=>/^(?:Next: |Nothing timed is coming up\. )[^\n]{3,300}$/.test(String(text||''));
  const isIntro=text=>/^Meet [^\n]{1,40}, the one that notices things for you:\n/.test(String(text||''));
  const isKnows=text=>/^What [^\n]{1,40} keeps about you, all on this PC:\n/.test(String(text||''));
  const isHeld=text=>/^[^\n]{1,40} held back \d+ things? today:\n1\. /.test(String(text||''));
  // What a screen reader hears for the group of chips under each kind of Tolby answer.
  function cardLabel(text){const t=String(text||'');
    return isTopic(t)?'More on this topic':isNext(t)?'Next up actions':isIntro(t)?'Try Tolby now':isKnows(t)?'Review or forget what Tolby keeps':isDone(t)?'Undo or see receipts':isQuietOffer(t)?'Quiet time options':isHeld(t)?'See or quiet what Tolby held back':isList(t)?'Stop a watch':isRecap(t)?'Week recap actions':isMissed(t)?'Act on what Tolby noticed':isEvening(t)?'Evening wrap quick replies':'Quick replies';}
  const isBrief=text=>BRIEF.test(String(text||''))||isTopic(text)||isNext(text)||isIntro(text)||isKnows(text)||isHeld(text)||isDone(text)||isQuietOffer(text)||isList(text)||isRecap(text)||(isMissed(text)&&missedChips(text).length>0);
  // Pip greets the morning brief with a found shell and settles for the evening wrap (head tucked), so the card feels like the time of day.
  const isEvening=text=>/^[^\n]{1,40}’s evening wrap\b/.test(String(text||''));
  function chipsFor(text){
    const t=String(text||''),chips=[];
    if(!isBrief(t))return chips;
    // After “Tolby, do them”: take it back, or see the proof. Pip nods with a tick.
    if(isQuietOffer(t)){const n=QUIET.exec(t)[1];return [{icon:'moon',label:'Quiet for 2 hours',say:n+', quiet for 2 hours'},{icon:'moon',label:'Quiet until tomorrow',say:n+', quiet until tomorrow'}];}
    if(isTopic(t)){const n=topicOf(t);return [{icon:'eye',label:'All the latest',say:'What’s the latest on '+n},{icon:'why',label:'What’s waiting?',say:'Tolby, what’s waiting?'},{icon:'hush',label:'Stop following',say:'Stop following '+n,quiet:true}];}
    if(isNext(t))return [{icon:'check',label:'Start 25 min focus',say:'Start a 25 minute focus session'}].concat(/task/.test(t)?[{icon:'eye',label:'What should I do next?',say:'What should I do next?'}]:[]);
    if(isIntro(t))return [{icon:'check',label:'Brief me now',say:'Tolby, brief me now'},{icon:'eye',label:'What did I miss?',say:'What did I miss?'},{icon:'why',label:'What do you know about me?',say:'Tolby, what do you know about me?'},{icon:'hush',label:'Show Tolby’s rules',say:'Show Tolby’s rules'}];
    if(isKnows(t))return [{icon:'hush',label:'Forget my habits',say:'Tolby, forget my habits'},{icon:'why',label:'Show Tolby’s rules',say:'Show Tolby’s rules'},{icon:'eye',label:'Show Tolby’s log',say:'Show Tolby’s log'}];
    if(isHeld(t))return [{icon:'eye',label:'Show them now',say:'What did I miss?'},{icon:'moon',label:'Quiet for 2 hours',say:'Tolby, quiet for 2 hours'}];
    if(isMissed(t))return missedChips(t);
    if(isRecap(t))return [{icon:'eye',label:'Show Tolby’s log',say:'Show Tolby’s log'},{icon:'check',label:'Show my receipts',say:'Show my receipts'},{icon:'why',label:'What did I miss?',say:'What did I miss?'}];
    if(isList(t))return stopChips(t);
    if(isDone(t))return [{icon:'undo',label:'Undo that',say:'Undo that'},{icon:'check',label:'Show my receipts',say:'Show my receipts'}];
    if(/Say “Move them to tomorrow”/.test(t))chips.push({icon:'moon',label:'Move them to tomorrow',say:'Move them to tomorrow'});
    if(/• Follow-up:/.test(t))chips.push({icon:'check',label:'Do the follow-ups',say:'Tolby, do them'});
    if(/• Email: /.test(t))chips.push({icon:'mail',label:'Who emailed?',say:'Any unread email?'});
    chips.push({icon:'eye',label:'What did I miss?',say:'What did I miss?'});
    chips.push({icon:'why',label:'Why this?',say:'Why did you tell me that'});
    // Three actions at most, and the quiet “Not useful” always stays (it is how Tolby learns when to speak).
    return [...chips.slice(0,3),{icon:'hush',label:'Not useful',say:'That wasn’t useful',quiet:true}];
  }
  // "Closest things I can do: “A” or “B”." under a refusal: one tap says the nearest command that works (never a dead end).
  function tryChips(text){
    const m=/Closest things I can do: ([^\n]+?)\.?$/m.exec(String(text||''));
    return m?[...m[1].matchAll(/“([^”]{2,80})”/g)].map(x=>({label:x[1],say:x[1]})).slice(0,3):[];
  }
  // Under “3 unread emails: • Ann: Invoice …”: one tap to be reminded to reply to the first two senders in two hours. On this PC; nothing is sent.
  function mailChips(text){
    const t=String(text||'');if(!/^\d+ unread emails?\b[^\n]*:\n/.test(t)||!/Talby read only sender, subject and date/.test(t))return [];
    const out=[],seen=new Set();
    for(const m of t.matchAll(/^• ([^:\n]{1,60}): /gm)){
      const who=m[1].replace(/[^\p{L}\p{N} .@'-]/gu,'').replace(/\s+/g,' ').trim().slice(0,30);
      if(!who||seen.has(who.toLowerCase()))continue;seen.add(who.toLowerCase());
      out.push({icon:'mail',label:'Reply to '+who+' later',say:'Remind me to reply to '+who+' in 2 hours'});
      if(out.length>=2)break;
    }
    return out;
  }
  // "Saved “work mode”: Chrome, Notepad. …" from Save my open apps: a card with the apps and one tap to start them.
  function workspace(text){
    const m=/^Saved “([^”]{3,60})”: ([^.\n]{2,200})\.[^\n]*Say “Start [^”]+” any time to open them together/.exec(String(text||''));
    return m?{name:m[1],apps:m[2].split(/,\s*/).map(x=>x.trim()).filter(Boolean).slice(0,6)}:null;
  }
  return {cardLabel,isTopic,isTopicStart,topicOf,isNext,isIntro,isKnows,isHeld,isMissed,isRecap,isList,isQuietOffer,isDone,isBrief,isEvening,chipsFor,tryChips,mailChips,workspace};
})();
