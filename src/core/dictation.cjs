'use strict';
// Dictation: speech becomes text typed into the app the person is already using.
// This module is pure text processing plus a small session state machine. It never
// touches the clipboard and never runs a command: dictated words are data only.
// Typing happens through the system helper, which re-checks the target window.

const MAX_TEXT=4000;
const MAX_DICTIONARY=200;

// Filler words removed in Clean mode. Only stand-alone hesitation sounds: words that
// can carry meaning ("like", "so", "well", "ας πούμε") are left alone.
const FILLERS={
  en:['um+','uh+','uhm+','umm+','erm+','er+','ah+','hmm+','mm+','mhm'],
  el:['ε+','εμ+','εεμ+','χμ+','μμ+','ααα+'],
};

// Spoken punctuation. Keys are matched as whole words after case folding.
const PUNCTUATION=[
  {words:['new paragraph','νέα παράγραφος','νεα παραγραφος'],mark:'\n\n'},
  {words:['new line','next line','νέα γραμμή','νεα γραμμη','αλλαγή γραμμής','αλλαγη γραμμης'],mark:'\n'},
  {words:['question mark'],mark:'?'},
  // Greek writes its question mark as ";".
  {words:['ερωτηματικό','ερωτηματικο'],mark:';'},
  {words:['exclamation mark','exclamation point','θαυμαστικό','θαυμαστικο'],mark:'!'},
  {words:['full stop','period','τελεία','τελεια'],mark:'.'},
  {words:['semicolon','semi colon'],mark:';'},
  {words:['άνω κάτω τελεία','ανω κατω τελεια','colon'],mark:':'},
  {words:['comma','κόμμα','κομμα'],mark:','},
];

// Correction markers: "on Thursday, actually Friday" keeps "Friday".
const CORRECTION_MARKERS=['actually','sorry','no','i mean','i meant','or rather','rather','εννοώ','εννοω','όχι','οχι','συγγνώμη','συγγνωμη','συγνώμη','συγνωμη','δηλαδή όχι'];
// Whole-sentence retractions. "Delete the last sentence" counts only when it ends a
// sentence or the dictation, so "delete the last sentence of the contract" stays text.
const LAST_SENTENCE='(?:delete|remove|erase|scratch) (?:the |that )?last sentence|(?:σβήσε|σβησε|διάγραψε|διαγραψε) την τελευταία πρόταση|(?:σβήσε|σβησε|διάγραψε|διαγραψε) την τελευταια προταση';
// Retractions. "Scratch that" and "strike that" are almost never prose, so they count at the end
// of any clause: "The numbers look bad scratch that." Phrases people also say to each other
// ("delete that", "forget that") count only as a clause of their own: at the start or after a
// comma or sentence end. Either way the phrase must end the clause (punctuation or the end), so
// "please delete that file", "scratch that idea" and "I told him to forget that." stay text.
const STRONG_RETRACT='scratch that|strike that|σβήσε το|σβησε το';
const WEAK_RETRACT='delete that|forget that|διάγραψε το|διαγραψε το|ξέχνα το|ξεχνα το';
const RETRACT=new RegExp(`(?:(?:^|[,.;!?]\\s*|\\s)(?:${STRONG_RETRACT})|(?:^|[,.;!?]\\s*)(?:${WEAK_RETRACT}))(?:[.!,]|\\s*$)(?=\\s|$)|(?:^|[\\s,.;!?])(?:${LAST_SENTENCE})(?:[.!]|\\s*$)(?=\\s|$)`,'iu');

const ORDINALS={
  en:[['first','firstly','number one'],['second','secondly','number two'],['third','thirdly','number three'],['fourth','number four'],['fifth','number five'],['sixth','number six'],['seventh','number seven'],['eighth','number eight'],['ninth','number nine']],
  el:[['πρώτον','πρωτον','νούμερο ένα','νουμερο ενα'],['δεύτερον','δευτερον','νούμερο δύο','νουμερο δυο'],['τρίτον','τριτον','νούμερο τρία','νουμερο τρια'],['τέταρτον','τεταρτον'],['πέμπτον','πεμπτον']],
};
const BULLET=/(?:^|\s)(?:bullet point|bullet|κουκκίδα|κουκκιδα)[,:]?\s+/giu;

const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
// \b is ASCII-only in JS; Greek needs explicit Unicode letter boundaries.
const L='\\p{L}\\p{N}';
const word=w=>new RegExp(`(?<![${L}])${w}(?![${L}])`,'giu');

function removeFillers(text,changes){
  const all=[...FILLERS.en,...FILLERS.el].map(f=>f.replace(/\+$/,'+')).join('|');
  const re=new RegExp(`(^|[\\s,.;!?])(?:${all})(?![${L}])[,.]?(?=\\s|$|[,.;!?])`,'giu');
  let out=text,prev;
  // An all-capital word is an abbreviation, not a hesitation: "the ER was busy".
  do{prev=out;out=out.replace(re,(m,lead)=>{const token=m.slice(lead.length).replace(/[,.]$/,'');if(token.length>=2&&token===token.toLocaleUpperCase()&&token!==token.toLocaleLowerCase())return m;changes.fillers++;return lead;});}while(out!==prev);
  return out;
}

function applyRetractions(text,changes){
  let out=text;
  for(let guard=0;guard<10;guard++){
    const m=RETRACT.exec(out);if(!m)break;
    const at=m.index+(m[0].match(/^[\s,.;!?]/)?1:0);
    const before=out.slice(0,at).replace(/[\s,]+$/,'');
    // "at five, scratch that, six": a short fix after a comma replaces the same number of
    // words, like "actually". Longer text after the retraction restarts the sentence.
    const rest=out.slice(m.index+m[0].length),fix=/^\s*([^.!?\n]*?)\s*(?=[.!?\n]|$)/u.exec(rest)[1].replace(/^[,\s]+/,'');
    const fixWords=fix?fix.split(/\s+/):[],sentence=before.split(/(?<=[.!?])\s+|\n/).pop();
    if(m[0].startsWith(',')&&fixWords.length>=1&&fixWords.length<=3&&sentence.split(/\s+/).length>fixWords.length){
      // When the fix starts with a word from the end of the sentence ("at five ... at six"),
      // replace from that word, so "there" in "be there at five" is kept.
      const words=before.split(' '),first=fixWords[0].toLowerCase(),tail=Math.max(words.length-sentence.split(/\s+/).length,words.length-6);
      let from=-1;for(let i=words.length-1;i>=tail&&i>=0;i--)if(words[i].toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')===first.replace(/[^\p{L}\p{N}]/gu,'')){from=i;break;}
      if(from<0)from=words.length-fixWords.length;
      out=(words.slice(0,from).join(' ')+' '+rest.replace(/^[,\s]+/,'')).trim();changes.corrections++;continue;
    }
    // Drop the sentence that was being spoken when the retraction came.
    const cut=Math.max(before.lastIndexOf('. '),before.lastIndexOf('? '),before.lastIndexOf('! '),before.lastIndexOf('\n'));
    const kept=cut>=0?before.slice(0,cut+1):'';
    out=(kept+' '+out.slice(m.index+m[0].length)).trim();
    changes.corrections++;
  }
  return out;
}

// "X, actually Y" where Y is one to three words that close the clause: Y replaces
// the same number of words immediately before the marker. Without a comma or
// dash before the marker nothing changes ("I actually liked it" stays).
const NOT_REPLACEMENT=/^(?:really|truly|honestly|seriously|literally|basically|totally|absolutely|definitely|anyway|anyways|though|too|also|again|please|thanks|thank you|of course|for real|right|you know|like|whatever|πραγματικα|πραγματικά|ειλικρινα|ειλικρινά|σοβαρα|σοβαρά|παντως|πάντως|ευχαριστω|ευχαριστώ)$/iu;
function applyCorrections(text,changes){
  const markers=CORRECTION_MARKERS.map(esc).sort((a,b)=>b.length-a.length).join('|');
  const re=new RegExp(`([${L}'’]+(?:\\s+[${L}'’]+){0,6})\\s*[,—–-]\\s*(?:${markers})(?:\\s*,)?\\s+([${L}'’:]+(?:\\s+[${L}'’:]+){0,2})(?=\\s*(?:[.!?;,]|$|\\n))`,'giu');
  return text.replace(re,(match,before,replacement)=>{
    const words=before.split(/\s+/),count=replacement.split(/\s+/).length;
    // Keep at least one word of context so "No, thanks" at a start is untouched.
    if(words.length<=count)return match;
    // "Thanks so much, I mean really" adds emphasis; it does not replace "much".
    if(NOT_REPLACEMENT.test(replacement.trim()))return match;
    // "no" as a marker only when it is set off on both sides: "Thursday, no, Friday".
    if(/,\s*no\s+[^,]/iu.test(match)&&!/,\s*no\s*,/iu.test(match))return match;
    changes.corrections++;
    // Line the fix up with what it replaces: "bought 3, no, 4 apples" swaps the number only,
    // "to Anna, sorry, to Maria" swaps from the shared word.
    const fixWords=replacement.split(/\s+/),norm=w=>w.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
    if(/^\p{N}/u.test(fixWords[0])&&/^\p{N}/u.test(words.at(-1)))return words.slice(0,-1).join(' ')+' '+replacement;
    for(let i=words.length-1;i>=Math.max(1,words.length-count-2);i--)if(norm(words[i])===norm(fixWords[0])&&fixWords.length>1)return words.slice(0,i).join(' ')+' '+replacement;
    return words.slice(0,words.length-count).join(' ')+' '+replacement;
  });
}

const NOUN_BEFORE_PERIOD=/(?:^|\s)(?:trial|grace|waiting|cooling[ -]off|cooling|notice|probation|probationary|billing|holding|sample|transition|transitional|rest|study|reporting|payment|school|class|free|introductory|honeymoon|warranty|refund|return|lunch|dry|menstrual|time|test|testing|review|lock[ -]in|lockup|lock|vesting|contract|subscription|evaluation|recovery|adjustment|historical|geological|baroque|renaissance|victorian|summer|winter|spring|autumn|fall|exam|exams|election|campaign|budget|fiscal|tax|accounting|calendar|quiet|blackout|cooldown|lead|lag|orbital|rental|loan|interest|grace)$/iu;
function applyPunctuation(text,changes){
  let out=text;
  for(const {words,mark} of PUNCTUATION){
    for(const w of words){
      // Recognizers often add their own punctuation around a spoken mark: "Hello comma, how".
      const re=new RegExp(`\\s*[,.]?\\s*(?<![${L}])${esc(w)}(?![${L}])[.,!?]?`,'giu');
      out=out.replace(re,(m,offset,whole)=>{
        const before=whole.slice(0,offset).trimEnd();
        // "a comma", "the period" and "the period of time" are words, not marks.
        if(/(?:^|\s)(?:a|an|the|this|that|ένα|ένας|μία|μια|το|η|ο)$/iu.test(before))return m;
        // Possessives and counting words make it a noun too: "my period", "her exclamation point", "one comma".
        // (English only: Greek possessives follow the noun, and "γεια σου κόμμα" is a real mark.)
        if(!mark.includes('\n')&&/(?:^|\s)(?:my|your|his|her|our|their|its|one|any|each|every|no|which|what|another)$/iu.test(before))return m;
        const after=whole.slice(offset+m.length);
        if(mark==='.'&&/^period$/i.test(w)&&/^\s+(?:of|in|for|when|between|from)\b/i.test(after))return m;
        // "trial period", "grace period", "colon surgery": compound nouns, not marks.
        if(mark==='.'&&/^period$/i.test(w)&&NOUN_BEFORE_PERIOD.test(before))return m;
        if(/^[ \t]+(?:is|was|were|are|ends|ended|lasts|lasted|starts|started|begins|began|expires|expired|runs|ran|will|would|has|had|key|keys|button|sign|symbol|cancer|surgery|health|cleanse|screening|pain)\b/i.test(after)&&/^(?:period|colon|comma|full stop|semicolon|semi colon|question mark|exclamation mark|exclamation point)$/i.test(w))return m;
        if(!before&&!mark.includes('\n'))return m;
        changes.punctuation++;
        return mark.includes('\n')?mark:mark+' ';
      });
    }
  }
  return out;
}

function applyLists(text,language,changes){
  let out=text;
  const sets=language==='el'?[...ORDINALS.el.map((x,i)=>[...x,...(ORDINALS.en[i]||[])])]:ORDINALS.en.map((x,i)=>[...x,...(ORDINALS.el[i]||[])]);
  const positions=[];let from=0;
  for(let i=0;i<sets.length;i++){
    const re=new RegExp(`(?:^|[\\s,.;:])(${sets[i].map(esc).join('|')})(?![${L}])[,:.]?\\s+`,'giu');
    re.lastIndex=from;let found=null,m;
    // "the first time", "at first", "every second" are words, not list markers.
    while((m=re.exec(out))){if(m.index<from)continue;const lead=out.slice(0,m.index+(m[0].match(/^[\s,.;:]/)?1:0));if(/(?:^|\s)(?:the|a|an|my|our|your|his|her|their|its|this|that|at|for|every|each|το|η|ο|την|τον|στο|στην|για)\s*$/iu.test(lead))continue;found=m;break;}
    if(!found)break;
    positions.push({start:found.index+(found[0].match(/^[\s,.;:]/)?1:0),end:found.index+found[0].length});from=found.index+found[0].length;
  }
  if(positions.length>=2){
    const intro=out.slice(0,positions[0].start).trim().replace(/[,]$/,':');
    const items=positions.map((p,i)=>out.slice(p.end,positions[i+1]?.start??out.length).trim().replace(/[,;]+$/,'').replace(/(?:\s+(?:and|και))$/iu,'').replace(/[,;]+$/,''));
    out=(intro?(/[:.!?]$/.test(intro)?intro:intro+':')+'\n':'')+items.map((item,i)=>`${i+1}. ${capitalizeFirst(item)}`).join('\n');
    changes.list=true;
  }
  // "The bullet point was wrong": after a determiner it is a word, not a spoken bullet.
  const bulletWord=/(?:^|\s)(?:the|a|an|this|that|my|your|his|her|our|their|its|each|every|one|first|last|next|το|η|μια|μία)\s+(?:bullet point|bullet|κουκκίδα|κουκκιδα)(?![\p{L}])/iu.test(out);
  if(!bulletWord&&BULLET.test(out)){
    BULLET.lastIndex=0;
    const parts=out.split(BULLET).map(s=>s.trim()).filter(Boolean);
    const startsWithBullet=/^\s*(?:bullet point|bullet|κουκκίδα|κουκκιδα)/iu.test(out);
    const intro=startsWithBullet?'':parts.shift();
    if(parts.length>=1){out=(intro?intro.replace(/[,]$/,':')+(/[:.!?]$/.test(intro)?'':':')+'\n':'')+parts.map(p=>'- '+capitalizeFirst(p.replace(/[,;]+$/,''))).join('\n');changes.list=true;}
  }
  BULLET.lastIndex=0;
  return out;
}

function capitalizeFirst(s){return s.replace(/^(\s*)(\p{Ll})/u,(m,a,b)=>a+b.toLocaleUpperCase());}

function tidy(text){
  return text
    .replace(/[ \t]+/g,' ')
    .replace(/ *\n */g,'\n')
    .replace(/\n{3,}/g,'\n\n')
    .replace(/\s+([,.;:!?])/g,'$1')
    .replace(/([,;:])(?=[^\s\d\n/])/gu,'$1 ')
    // A missing space after a sentence end ("done.Next") is added, but a full stop
    // inside a word is left: "talby.app", "p.m.", "e.g." and "2.5" stay as written.
    .replace(/([!?])(?=\p{L})/gu,'$1 ')
    .replace(/(\p{Ll}{2,})\.(?=\p{Lu}\p{Ll})/gu,'$1. ')
    .replace(/([,;:!?])\1+/g,'$1')
    .replace(/(?<!\.)\.\.(?!\.)/g,'.')
    .replace(/,([.!?])/g,'$1')
    .replace(/^[\s,.;:]+/,'')
    .replace(/[ ,]+$/,'')
    .replace(/(^|[.!?]\s+|\n)(\p{Ll})/gu,(m,a,b,offset,whole)=>{
      // No capital after an abbreviation or a trailing-off "...": "5 p.m. tomorrow", "e.g. apples", "wait... what".
      if(/^\.\s/.test(a)&&(ABBREVIATION_END.test(whole.slice(0,offset+1))||whole.slice(Math.max(0,offset-2),offset+1)==='...'))return m;
      return a+b.toLocaleUpperCase();
    })
    .trim();
}
const ABBREVIATION_END=/(?:(?<![\p{L}])(?:\p{L}\.){2,}|(?<![\p{L}])(?:etc|vs|approx|incl|cf|κλπ)\.)$/iu;

function normalizeDictionary(entries){
  if(!Array.isArray(entries))return [];
  const out=[];
  for(const entry of entries.slice(0,MAX_DICTIONARY)){
    const write=typeof entry==='string'?entry:entry?.write;
    const heard=typeof entry==='string'?[]:Array.isArray(entry?.heard)?entry.heard:typeof entry?.heard==='string'?[entry.heard]:[];
    if(typeof write!=='string')continue;
    const w=write.trim();if(!w||w.length>60||/[\n\r\t<>]/.test(w))continue;
    out.push({write:w,heard:heard.filter(h=>typeof h==='string'&&h.trim()&&h.length<=60).map(h=>h.trim()).slice(0,8)});
  }
  return out;
}

function applyDictionary(text,dictionary,changes){
  let out=text;
  for(const {write,heard} of dictionary){
    for(const h of [...heard,write]){
      const re=new RegExp(`(?<![${L}])${esc(h).replace(/\s+/g,'[\\s-]+')}(?![${L}])`,'giu');
      out=out.replace(re,m=>{if(m!==write)changes.dictionary++;return write;});
    }
    // A one-word name with inner capitals or digits ("ChatGPT", "GitHub", "iPhone", "R2D2") also
    // matches when the recognizer splits it: "chat gpt", "chat g p t", "git hub", "i phone".
    if(/^[\p{L}\p{N}]{3,40}$/u.test(write)&&/\p{Ll}\p{Lu}|\p{Lu}{2}|\p{L}\p{N}|\p{N}\p{L}/u.test(write)){
      const loose=new RegExp(`(?<![${L}])${[...write].map(esc).join('[\\s-]?')}(?![${L}])`,'giu');
      out=out.replace(loose,m=>{if(m!==write){changes.dictionary++;return write;}return m;});
    }
  }
  return out;
}

// Clean mode: fast, deterministic, no model. Returns the text to type and what changed.
// App-aware style. The target window's process name (and, for browsers, its title)
// picks how finished text is shaped. Styles only remove; they never add words.
//   chat:     one-line messages lose the closing full stop, like people type in chats.
//   terminal: commands lose the closing full stop and the automatic capital letter.
//   prose:    everything else, unchanged.
const CHAT_APPS=new Set(['slack','discord','whatsapp','telegram','signal','teams','ms-teams','msteams','messenger','skype','element','viber','zoom']);
const TERMINAL_APPS=new Set(['windowsterminal','cmd','powershell','pwsh','wsl','bash','conhost','openconsole','mintty','alacritty','wezterm-gui','putty','kitty','hyper','warp']);
const BROWSER_APPS=new Set(['chrome','msedge','firefox','brave','opera','vivaldi','arc','iexplore']);
const CHAT_TITLES=/(?:^|[\s\-–—|])(?:slack|discord|whatsapp|telegram|messenger|microsoft teams|google chat|signal)\s*$/iu;
function dictationStyle(target){
  if(!target||typeof target!=='object')return 'prose';
  const app=typeof target.app==='string'?target.app.toLowerCase().replace(/\.exe$/,''):'';
  if(CHAT_APPS.has(app))return 'chat';
  if(TERMINAL_APPS.has(app))return 'terminal';
  // A browser tab is chat only when its title ends with the chat service's name,
  // so a news article that mentions Slack stays prose.
  if(BROWSER_APPS.has(app)&&typeof target.title==='string'){
    const title=target.title.replace(/\s*[-–—]\s*(?:google chrome|microsoft edge|mozilla firefox|brave|opera|vivaldi)\s*$/iu,'').replace(/^\(\d+\)\s*/,'');
    if(CHAT_TITLES.test(title))return 'chat';
  }
  return 'prose';
}
// A closing full stop that belongs to an abbreviation ("p.m.", "etc.") or an
// ellipsis is part of the words and stays.
const KEEP_STOP=/(?:\.\.|…|(?<![\p{L}])(?:\p{L}\.){2,}|(?<![\p{L}])(?:etc|vs|inc|ltd|co|jr|sr|dr|mr|mrs|ms|st|approx|κλπ|κ\.λπ|π\.χ|μ\.μ|π\.μ)\.)$/iu;
function applyStyle(text,style,changes){
  if(style!=='chat'&&style!=='terminal')return text;
  let out=text;
  // Only one-line, one-sentence text: a paragraph with several sentences keeps its stops.
  const single=!/\n/.test(out)&&!/[.!?;](?=\s+\S)/u.test(out);
  if(single&&/\.$/.test(out)&&!KEEP_STOP.test(out)){out=out.slice(0,-1);changes.style=style;}
  if(style==='terminal'&&single){
    // Lower the capital the recognizer adds at the start: "Git status" becomes
    // "git status". All-capital words such as "README" and a lone "I" stay as spoken.
    const m=/^(\p{Lu})(\p{Ll}*)(?=[\s]|$)/u.exec(out);
    if(m&&m[2].length>0&&!/^I$/.test(m[0])){out=m[1].toLocaleLowerCase()+out.slice(1);changes.style=style;}
  }
  return out;
}

// Snippets: "insert my email intro snippet" types the saved text instead of the words.
// Only the whole dictation counts, and only a name that exactly matches a saved snippet,
// so ordinary sentences that mention a snippet are typed as spoken.
const SNIPPET_CUE=/^(?:please\s+)?(?:insert|paste|type|add|use|put|drop in|βάλε|βαλε|γράψε|γραψε|επικόλλησε|επικολλησε)\s+(?:in\s+)?(?:my\s+|the\s+|το\s+|τη\s+|την\s+)?(?:snippet\s+)?(.{1,80}?)(?:\s+snippet)?\s*[.!]?$/iu;
const foldName=s=>s.normalize('NFC').toLowerCase().replace(/[“”"'’.!?,]/g,'').replace(/\s+/g,' ').trim();
function expandSnippet(text,snippets){
  if(typeof text!=='string'||!Array.isArray(snippets)||!snippets.length||text.length>120||/\n/.test(text))return null;
  const m=SNIPPET_CUE.exec(text.trim());if(!m)return null;
  const asked=foldName(m[1]).replace(/^(?:snippet|σνίπετ)\s+/u,'');if(!asked)return null;
  const found=snippets.find(s=>s&&typeof s.name==='string'&&typeof s.text==='string'&&s.text&&foldName(s.name)===asked);
  return found?{name:found.name,text:found.text.normalize('NFC').replace(/\r\n?/g,'\n').slice(0,MAX_TEXT)}:null;
}

// Spoken addresses: "google dot com" becomes "google.com" and "anna at gmail dot com"
// becomes "anna@gmail.com". Only a known ending counts as a web address, and "at"
// becomes "@" only for a known mail provider or a handle with a dot, digit or
// underscore, so "look at example dot com" stays "look at example.com".
const TLDS='com|org|net|io|gr|co|app|dev|edu|gov|uk|eu|de|fr|it|es|nl|ai|me|info|biz|us|ca|au|tv|cy';
const SECOND_TLDS='uk|gr|au|nz|za|jp|br|cy';
const MAIL_PROVIDERS=new Set(['gmail','googlemail','outlook','hotmail','live','msn','yahoo','ymail','icloud','me','proton','protonmail','pm','aol','gmx','yandex','zoho','mail','otenet','windowslive']);
const NOT_LABEL=new Set(['the','a','an','this','that','and','or','of','to','in','on','at','for','with','my','your','our','their','his','her','its','is','was','be','new','old','big']);
const NOT_HANDLE=new Set(['met','sent','reply','contact','reach','reached','write','me','you','him','her','us','them','it','look','looking','looked','meet','meeting','see','seen','check','visit','go','stay','work','working','arrive','arrived','arriving','available','find','found','here','there','sign','signed','apply','online','info','more','find','buy','shop','team','office','support','sales','home','school','someone','anyone','people','everyone','stuff','things','be','is','are','was','were','am','been','but','and','or','not','so','just','only','also','still','even','i','we','they','she','he']);
const ADDRESS_WORD='[a-z0-9][a-z0-9-]{0,62}';
const SPOKEN_DOMAIN=`(?:${ADDRESS_WORD} dot )+(?:${TLDS})(?: dot (?:${SECOND_TLDS}))?`;
function applyAddresses(text,language,changes){
  // Addresses are spoken in English even inside Greek dictation, and the patterns only match Latin letters.
  if(!/ dot | at /i.test(text))return text;
  const domainOf=spoken=>spoken.toLowerCase().split(' dot ').join('.');
  const firstLabel=spoken=>spoken.toLowerCase().split(/ dot |\./)[0];
  // The recognizer often writes the domain itself ("anna at gmail.com"); both forms count.
  const anyDomain=`(?:${SPOKEN_DOMAIN}|${ADDRESS_WORD}(?:\\.${ADDRESS_WORD})*\\.(?:${TLDS}))`;
  let out=text.replace(new RegExp(`(?<![\\p{L}\\p{N}@.])(${ADDRESS_WORD}(?: dot ${ADDRESS_WORD})*|[a-z0-9][a-z0-9._+-]{0,63}) at (${anyDomain})(?![\\p{L}\\p{N}]|\\.[\\p{L}\\p{N}])`,'giu'),(m,local,domain)=>{
    const handle=local.toLowerCase().split(' dot ').join('.');
    if(NOT_HANDLE.has(handle))return m;
    if(!MAIL_PROVIDERS.has(firstLabel(domain))&&!/[._0-9]/.test(handle))return m;
    changes.addresses=(changes.addresses||0)+1;
    return handle+'@'+domainOf(domain);
  });
  out=out.replace(new RegExp(`(?<![\\p{L}\\p{N}@.])(${SPOKEN_DOMAIN})(?![\\p{L}\\p{N}])`,'giu'),(m,domain)=>{
    if(NOT_LABEL.has(firstLabel(domain)))return m;
    changes.addresses=(changes.addresses||0)+1;
    return domainOf(domain);
  });
  return out;
}

function cleanDictation(input,{language='en',dictionary=[],style='prose',context=[]}={}){
  const changes={fillers:0,corrections:0,punctuation:0,dictionary:0,context:0,list:false,style:null,addresses:0};
  if(typeof input!=='string')return {text:'',changes};
  let text=input.normalize('NFC').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').slice(0,MAX_TEXT*2);
  text=removeFillers(text,changes);
  text=applyRetractions(text,changes);
  text=applyPunctuation(text,changes);
  text=applyCorrections(text,changes);
  text=applyLists(text,language,changes);
  text=applyDictionary(text,normalizeDictionary(dictionary),changes);
  // Names on screen in the app being typed into (core/dictation-context.cjs); the person's own dictionary wins.
  if(Array.isArray(context)&&context.length)text=require('./dictation-context.cjs').applyContext(text,context,changes);
  text=applyAddresses(text,language,changes);
  text=tidy(text);
  // Sentence capitals never change a name that starts in lower case on purpose: "iPhone", "eBay".
  for(const write of [...normalizeDictionary(dictionary).map(e=>e.write),...(Array.isArray(context)?context:[])]){
    if(typeof write!=='string'||!/^\p{Ll}/u.test(write)||!/\p{Lu}/u.test(write))continue;
    const capital=write[0].toLocaleUpperCase()+write.slice(1);
    text=text.replace(new RegExp(`(?<![${L}])${esc(capital)}(?![${L}])`,'gu'),write);
  }
  text=applyStyle(text,style,changes);
  return {text:text.slice(0,MAX_TEXT),changes};
}

function wordCount(text){return (text.match(new RegExp(`[${L}]+(?:['’][${L}]+)?`,'gu'))||[]).length;}

// One dictation at a time. The session remembers which window was in front when
// the hotkey was pressed, so text never lands in a window the person switched to.
class DictationSession {
  constructor({now=Date.now,maxAgeMs=150000}={}){this.now=now;this.maxAgeMs=maxAgeMs;this.current=null;this.last=null;}
  get active(){if(this.current&&this.now()-this.current.startedAt>this.maxAgeMs)this.current=null;return !!this.current;}
  // mode 'dictate' types the words; mode 'write' asks AI to write what was described, then types that.
  begin({target,language,mode='dictate'}={}){
    if(!target||typeof target.handle!=='string'||!Number.isInteger(target.pid))throw new Error(mode==='write'?'Click into the text field you want Talby to write in, then press the Write shortcut.':'Click into the text field you want to dictate into, then press the dictation shortcut.');
    if(!['dictate','write'].includes(mode))throw new Error('Choose dictate or write.');
    this.current={target:{handle:target.handle,pid:target.pid,started:target.started,className:target.className,title:target.title,app:target.app},language:language||null,mode,startedAt:this.now(),utterance:null,held:false};
    return this.current;
  }
  attach(utteranceId){if(this.current&&!this.current.utterance)this.current.utterance=utteranceId;}
  owns(utteranceId){return this.active&&(this.current.utterance===null||this.current.utterance===utteranceId);}
  take(){const c=this.current;this.current=null;return c;}
  cancel(){this.current=null;}
  remember(text){this.last={text,at:this.now()};}
  // The words a rewrite replaced, so the pill can offer them back (kept in memory only).
  rememberOriginal(text){this.original={text,at:this.now()};}
}

function describeResult({typed,text,target,snippet,style}){
  const words=wordCount(text);
  const where=target?.app||target?.title||'the active app';
  if(!typed)return `Nothing was typed into ${where}.`;
  if(snippet)return `Typed your “${snippet}” snippet into ${where}.`;
  const note=style==='chat'?' Chat style: no closing full stop.':style==='terminal'?' Command style: no closing full stop or capital.':'';
  return `Typed ${words} ${words===1?'word':'words'} into ${where}.${note}`;
}

// A new line typed into a terminal presses Enter there, which runs whatever is on the line.
// Talby types at most one line into a terminal and never a line break, so text it typed is
// never run without the person pressing Enter themselves (SEC-005: AI-written text or a
// prompt-injected answer can't run commands).
function terminalTypingError(text,target){
  if(dictationStyle(target)!=='terminal'||!/[\r\n]/.test(String(text??'')))return null;
  return 'Talby types only one line into a terminal, because a new line there would run it as a command. Nothing was typed.';
}
module.exports={cleanDictation,DictationSession,normalizeDictionary,wordCount,describeResult,dictationStyle,expandSnippet,terminalTypingError,MAX_TEXT};
