'use strict';
const {rx}=require('./rx.cjs');
const fold=text=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
// Shared request grammar for every local tool. Only leading request syntax is
// rewritten; note bodies, search queries, negations and quoted instructions remain data.
// One request is normalised by several parsers; the result depends only on the text, so the
// last few are remembered (a pure string-to-string cache, 32 entries).
const NORMALIZED=new Map();
function normalizeRequest(raw){
  if(typeof raw!=='string')return normalizeRequestOnce(raw);
  const hit=NORMALIZED.get(raw);if(hit!==undefined)return hit;
  const out=normalizeRequestOnce(raw);if(NORMALIZED.size>=32)NORMALIZED.delete(NORMALIZED.keys().next().value);NORMALIZED.set(raw,out);return out;
}
function normalizeRequestOnce(raw){
  let clean=raw.normalize('NFC').trim().replace(/^(?:(?:hey|hi|hei|yo|hello|ok|okay)[,\s]+talb[yi](?=$|[.,:\s])|(?:hey|hi)[,\s]+taubay(?=[,:])|γει[αά]\s+τ[αά]λμπι(?=$|[.,:\s]))[.,:\s]*/i,'');
  // Greek speech recognition ends a question with ";" (the Greek question mark): "Τι ώρα είναι;".
  if(/[\u0370-\u03ff]/.test(clean))clean=clean.replace(/\s*[;\u037e]+$/,'');
  // The name alone before a command: "Talby open Notepad", "Talby, what time is it". Without a comma
  // it is dropped only before a command word, so "Talby is great" stays as written.
  clean=clean.replace(/^(?:talb[yi]|τ[αά]λμπι)(?:[,:.!]\s*|\s+(?=(?:open|launch|start|set|play|pause|resume|mute|unmute|turn|close|take|lock|skip|stop|cancel|what|what's|how|remind|show|search|find|add|make|put|volume|next|previous|minimi[sz]e|maximi[sz]e|switch|go|ανοιξε|άνοιξε|βαλε|βάλε|κλεισε|κλείσε|παιξε|παίξε|τι|δυναμωσε|δυνάμωσε|χαμηλωσε|χαμήλωσε|θυμισε|θύμισε|could|can|would|will|please|i)(?![\p{L}])))/iu,'');
  // A greeting with no name before the request: "Hey, could you…", "Hi, open…". Only with a comma, or right before a
  // polite opener, so "Hey Jude" or "Hello world" as a search stays whole.
  clean=clean.replace(/^(?:hey|hi|hello|yo)(?:[,!.]+\s*|\s+(?=(?:could|can|would|will|please)\s))(?=\S)/i,'');
  // Speech recognizers split brand names: "you tube", "g mail", "face book".
  clean=clean.replace(/(?<![\p{L}])(you tube|g mail|face book|linked in|net flix|tik tok|drop box|power point|one note|out look|what's app|whats app|chat gpt|chat g p t|spot ify|insta gram)(?![\p{L}])/giu,m=>({'you tube':'YouTube','g mail':'Gmail','face book':'Facebook','linked in':'LinkedIn','net flix':'Netflix','tik tok':'TikTok','drop box':'Dropbox','power point':'PowerPoint','one note':'OneNote','out look':'Outlook',"what's app":'WhatsApp','whats app':'WhatsApp','chat gpt':'ChatGPT','chat g p t':'ChatGPT','spot ify':'Spotify','insta gram':'Instagram'})[m.toLowerCase()]||m);
  // Speech recognition can keep a false start before the corrected verb.
  // Require a comma and the same verb so quoted, conditional or negated
  // prefixes cannot turn into authorization for a different action.
  clean=clean.replace(/^(setting,\s*(?=set\s)|opening,\s*(?=open\s)|starting,\s*(?=start\s)|playing,\s*(?=play\s))/i,'');
  // Spoken fillers before the request ("Ok,", "Okay so", "Um", "Εντάξει,") carry no meaning. Words that can
  // start a real command ("right click", "well-known") are dropped only when a comma follows them.
  for(let i=0;i<4;i++){
    const filler=fold(clean).match(/^(?:(?:ok(?:ay)?|o\.k\.|alright|all right|so|ενταξει|οκ|λοιπον|καλα)(?:[,.!]+\s*|\s+)|(?:um+|uh+|erm+|hmm+|εμ+|εεε*)(?:[,.!]+\s*|\s+)|(?:right|well|ε)[,.!]+\s*)(?=\S)/);
    if(!filler)break;clean=clean.slice(filler[0].length).trimStart();
  }
  // "Let's open Notepad", "I wanna watch YouTube", "I need a calculator": the wish around the request carries no meaning.
  {const f=fold(clean).replace(/[’]/g,"'"),V='(?:open|launch|start|play|go|search|find|check|look|watch|listen|set|turn|close|mute|take|call|see|send|write|use)';
    const lead=f.match(rx("^(?:let'?s|let us|i (?:wanna|want to|would like to|'d like to|need to|have to|gotta))\\s+(?=(?:to\\s+)?"+V+"\\b)"));
    if(lead)clean=clean.slice(lead[0].length).replace(/^to\s+/i,'');
    const need=f.match(/^i (?:need|want|would like) (?:to use )?(?:a |an |the |my )?(calculator|notepad|browser|timer|stopwatch|calendar)$/);
    if(need)clean=(/^(?:timer|stopwatch)$/.test(need[1])?'start a ':'open ')+need[1];
    const watch=fold(clean).match(/^(?:watch|go on|go onto|go to)\s+(youtube|netflix|twitch|spotify)$/);
    if(watch)clean='open '+watch[1];}
  let gerundAllowed=false;
  for(let i=0;i<5;i++){
    const prefix=fold(clean).match(/^(?:(?:okay|ok)[,\s]+(?:so\s+)?now|(?:please|kindly|now|go ahead and|just)|would you mind|(?:can|could|would|will) you(?: please| kindly| possibly)?|(?:i (?:want|need)|i would like|i['’]d like)(?: you)? to|(?:i (?:want|need)|i would like|i['’]d like)|can i have|(?:μπορεις|θα μπορουσες) να(?: μου)?|(?:θελω|θα ηθελα) να(?: μου)?|σε παρακαλω|(?:θελω|χρειαζομαι))[,:\s]+/);
    if(!prefix)break;if(prefix[0].startsWith('would you mind'))gerundAllowed=true;clean=clean.slice(prefix[0].length).trimStart();
  }
  // "Can you like open Chrome": a spoken "like" before a command verb carries no meaning.
  clean=clean.replace(/^like\s+(?=(?:open|launch|start|set|play|pause|turn|close|take|lock|mute|skip|show|make|put)\s)/i,'');
  if(gerundAllowed){const forms={focusing:'focus',moving:'move',placing:'place',putting:'put',splitting:'split',maximizing:'maximize',inspecting:'inspect',opening:'open',setting:'set',starting:'start',making:'make',creating:'create',reading:'read',choosing:'choose',selecting:'select',attaching:'attach',analyzing:'analyze',analysing:'analyse',summarizing:'summarize',saving:'save',exporting:'export',downloading:'download',muting:'mute',stopping:'stop',searching:'search',reminding:'remind',taking:'take',showing:'show',adding:'add',locking:'lock',closing:'close',pausing:'pause',playing:'play',turning:'turn',finding:'find',minimizing:'minimize',minimising:'minimise',launching:'launch',skipping:'skip',unmuting:'unmute',cancelling:'cancel',canceling:'cancel',checking:'check',writing:'write',translating:'translate'};const form=fold(clean).match(/^(\w+)\s+/);if(form&&Object.hasOwn(forms,form[1]))clean=forms[form[1]]+' '+clean.slice(form[0].length);}
  const leading=[[/^μετακινησεις(?=\s)/,'μετακίνησε'],[/^εστιασεις(?=\s)/,'εστίασε'],[/^ελεγξεις(?=\s)/,'έλεγξε'],[/^χωρισεις(?=\s)/,'χώρισε'],[/^μεγιστοποιησεις(?=\s)/,'μεγιστοποίησε'],[/^(?:(?:i (?:want|would like|'d like|wanna) to|i wanna|let me|let's|lets) )?listen to\s+(?!(?:me|you|this|that|it|him|her|them|what|how|why)\b)(?=\S)/i,'Play '],[/^(?:take me to|bring up|pull up|go to|visit|open up|fire up|boot up|load up)\s+/i,'Open '],[/^put on\s+(?!(?:an?|the|my)?\s*(?:timer|reminder|alarm|note|coat|jacket|shoes|weight)\b)(?=\S)/i,'Play '],
    [/^πατησεις(?=\s)/,'πάτησε'],[/^κυλησεις(?=\s)/,'κύλησε'],[/^δειξεις(?=\s)/,'δείξε'],[/^εμφανισεις(?=\s)/,'εμφάνισε'],[/^ανοιξεις(?=\s)/,'άνοιξε'],[/^βαλεις(?=\s)/,'βάλε'],[/^διαβασεις(?=\s)/,'διάβασε'],[/^φτιαξεις(?=\s)/,'φτιάξε'],[/^αναλυσεις(?=\s)/,'ανάλυσε'],[/^δημιουργησεις(?=\s)/,'δημιούργησε'],[/^αποθηκευσεις(?=\s)/,'αποθήκευσε'],[/^γραψεις(?=\s)/,'γράψε'],[/^κανεις(?=\s)/,'κάνε'],[/^κλεισεις(?=\s)/,'κλείσε'],[/^ακυρωσεις(?=\s)/,'ακύρωσε']];
  for(const [pattern,replacement] of leading){const match=fold(clean).match(pattern);if(match){clean=replacement+clean.slice(match[0].length);break;}}
  // Spoken politeness after a direct device command ("open Spotify now", "mute it please") carries no
  // meaning. Only after these verbs, so a search query or a question keeps its last word.
  const device=/^(?:open|launch|start|set|play|pause|resume|mute|unmute|turn|close|minimi[sz]e|maximi[sz]e|take|lock|skip|stop|cancel|make)\s|^(?:volume|brightness|screenshot|next|previous|mute|unmute|pause|timer)\b/i.test(clean);
  // Other commands ("create a folder called X", "remind me…", "search the web for…", "show my timers") lose only
  // plain courtesy ("please", "for me", "thanks"), never "now", which can belong to a reminder or a query.
  const command=device||/^(?:create|add|remind|show|read|search|find|look up|define|tell me|give me|what does \S+(?: \S+)? mean|morning briefing|daily briefing)\b/i.test(clean);
  if(command){
    const polite='for me|please|thanks|thank you(?: so much| very much)?|thanks a lot|many thanks|cheers|if you can|if you could|if possible|when you get a chance|when you can|real quick|quickly|asap|would you|will you|ok(?:ay)?';
    const courtesy=rx(`[,\\s]+(?:${device?'right now|now|':''}${polite})[.!?]*$`,'i');
    for(let i=0;i<4;i++){const tail=clean.match(courtesy);// "Play Thank You" is a song: a verb that needs a thing is never left alone.
      if(!tail||tail.index<4||/(?:^|\s)(?:play|search(?: for)?|find|look up)$/i.test(clean.slice(0,tail.index).trim()))break;clean=clean.slice(0,tail.index);}
    // A spoken command's closing "." or "?" is not part of a folder name, a search or a reminder.
    clean=clean.replace(/(?<=[\p{L}\p{N})\]"'’])[.!?]+$/u,'');
  }
  return clean;
}

// Shared by the desktop and text gateway. A question starter keeps literal
// examples and requests for instructions out of the action classifier.
function actionRequest(clean){
  return /^(?:(?:open|launch|start|set|stop|cancel|split|divide|move|focus|click|press|type|scroll|send|email|schedule|book|buy|order|pay|post|publish|install|uninstall|delete|remove|download|upload|play|pause|resume|mute|turn off|write|save|create|read|attach|export|select)\b|(?:ανοιξε|εκκινησε|ξεκινα|χωρισε|μετακινησε|εστιασε|πατησε|κυλησε|στειλε|αγορασε|πληρωσε|διαγραψε|σβησε|παιξε|σταματα|κλεισε|ακυρωσε|διαβασε|επισυναψε|γραψε|αποθηκευσε|δημιουργησε|κατεβασε|ανεβασε|βαλε|φτιαξε|κανε)(?:\s|$))/.test(clean);
}
// Writing requests ("Write a quick message…", "Γράψε μου ένα email…") ask for text in the chat.
// Talby drafts it and never sends it, so they skip the step planner and go straight to an answer.
// Any "Write/draft/compose a/an/one … " that no local action claimed is text for the chat ("Write a
// one-sentence strategy for learning to cook"), unless it names a place outside the chat to write into.
const OPEN_WRITING=/^(?:please\s+)?(?:write|draft|compose)\s+(?:me\s+)?(?:an?|one|two|three|a few|some)\s/i;
const WRITE_TARGET=/\b(?:in|into|to|on)\s+(?:the\s+|my\s+|a\s+)?(?:notepad|word|excel|file|folder|desktop|document|clipboard|chrome|browser|tab|page|field|box|form|app)\b|\b(?:file|folder)\s+(?:called|named)\b/i;
function writingRequest(text){
  const clean=normalizeRequest(text),folded=fold(clean);
  if(OPEN_WRITING.test(clean)&&!WRITE_TARGET.test(clean))return true;
  return /^(?:please\s+)?(?:write|draft|compose|generate|create|prepare|come up with|give me)\s+(?:me\s+)?(?:(?:an?|the|some|my|this)\s+)?(?:(?:quick|short|brief|professional|formal|friendly|polite|casual|funny|catchy|detailed|realistic|project|team|weekly|monthly|linkedin|twitter|x|facebook|instagram|social(?: media)?|press|product|launch|company)\s+){0,3}(?:emails?|messages?|notes?|poems?|story|stories|outlines?|summary|summaries|texts?|letters?|announcements?|posts?|tweets?|captions?|bios?|descriptions?|replies|reply|responses?|agendas?|roadmaps?|slogans?|headlines?|speech|toast|invitations?|apology|cover letter|intro(?:duction)?|update|press release|faq)\b/i.test(clean)||
    /^(?:γραψε|συνταξε|ετοιμασε|γραψτε|φτιαξε)(?: μου)? (?:(?:ενα|μια|το|την|ενα συντομο|ενα μικρο|μια συντομη|μια επαγγελματικη|ενα επαγγελματικο) )?(?:email|e-mail|μηνυμα|ποιημα|ιστορια|γραμμα|κειμενο|περιληψη|σχεδιο|ανακοινωση|αναρτηση|περιγραμμα|ατζεντα|απαντηση|προσκληση|λεζαντα|ομιλια|χρονοδιαγραμμα|οδικο χαρτη)/.test(folded);
}
function explicitAction(text){
  const clean=fold(normalizeRequest(text));
  if(/^(?:explain|why|how|what|who|where|which|tell me|describe|compare|translate|write code|εξηγησε|γιατι|πως|τι |ποιος|μεταφρασε)\b|^(?:read me|tell me|give me) (?:a |an |another )?(?:joke|story|poem|riddle|quote|fun fact|fact)s?\b|^(?:[“"'‘]|do not|don['’]t|never|μην?\s)/i.test(clean))return false;
  return actionRequest(clean);
}
function textRequirements(text){
  const normalized=fold(text);
  const direct=fold(normalizeRequest(text));
  const simple=/^(?:what (?:is|are|does)|define)\s|^τι ειναι\s/.test(direct);
  const historical=/\b(?:in|as of) (?:19|20)\d{2}\b/.test(direct);
  if(!historical&&(/^(?:research|search the web|find (?:recent|current|latest))\b|^(?:ερευνησε|ψαξε στο διαδικτυο)(?:\s|$)/.test(direct)||
      /^(?:what|who|how)\b.*\b(?:latest|today|right now|currently)\b|^(?:τι|ποιος|πως)\s.*(?:σημερα|αυτη τη στιγμη)/.test(normalized))){
    return {category:'research',quality:'high',required:['text','webSearch']};
  }
  if(simple)return {category:'conversation',quality:'standard',required:['text']};
  if(/^(?:debug|fix|review|implement|write|generate|refactor)\b.*\b(?:code|function|query|script|bug|class|program|python|javascript|sql)\b|^(?:διορθωσε|γραψε)\s.*(?:κωδικ|προγραμμα)/.test(direct))return {category:'coding',quality:'high',required:['text']};
  if(!/^(?:write|draft|compose|generate|translate|summari[sz]e|list)\b/.test(direct)&&
     (/^(?:prove|reason about|design|analy[sz]e|compare|solve|evaluate|explain why|develop a plan)\b|^(?:αποδειξε|συγκρινε|επιλυσε|αξιολογησε)(?:\s|$)/.test(direct)||
      /\b(?:step by step|formal proof|trade[- ]offs|technical comparison)\b/.test(normalized))){
    return {category:/^(?:develop a plan|design)\b/.test(direct)?'planning':'reasoning',quality:'high',required:['text']};
  }
  if(/^(?:summari[sz]e|summarise|extract)\b/.test(direct))return {category:'summarization',quality:'standard',required:['text']};
  return {category:'conversation',quality:'standard',required:['text']};
}
module.exports={normalizeRequest,explicitAction,textRequirements,writingRequest};
