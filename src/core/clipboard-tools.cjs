'use strict';
const {quoteUntrusted,dataRule}=require('./untrusted.cjs');
// Clipboard actions the person asks for by voice or text: read what is copied, change
// the copied text (upper case, tidy spaces, sort lines…), save it as a note, or have
// it translated or summarized. Talby reads the clipboard only when asked and keeps no
// history of it. A change keeps the previous text in memory so "undo" can put it back.
const OPS=Object.freeze(['read','transform','note','undo','clear','copy-answer']);
const TRANSFORMS=Object.freeze(['upper','lower','title','sentence','tidy','single-line','sort','dedupe','plain','count','clean']);
const LANGUAGES=Object.freeze({english:'English',greek:'Greek',german:'German',french:'French',spanish:'Spanish',italian:'Italian',portuguese:'Portuguese',dutch:'Dutch',turkish:'Turkish',russian:'Russian',chinese:'Chinese',japanese:'Japanese',arabic:'Arabic'});
const LANGUAGE_WORDS=Object.freeze({english:'english',αγγλικα:'english',greek:'greek',ελληνικα:'greek',german:'german',γερμανικα:'german',french:'french',γαλλικα:'french',spanish:'spanish',ισπανικα:'spanish',italian:'italian',ιταλικα:'italian',portuguese:'portuguese',πορτογαλικα:'portuguese',dutch:'dutch',ολλανδικα:'dutch',turkish:'turkish',τουρκικα:'turkish',russian:'russian',ρωσικα:'russian',chinese:'chinese',κινεζικα:'chinese',japanese:'japanese',ιαπωνικα:'japanese',arabic:'arabic',αραβικα:'arabic'});
const MAX_AI=12000,MAX_SHOW=2000;

// What the person calls the clipboard text, in English and Greek (accent-free).
// Patterns are built from constants, so each is compiled once and reused (was rebuilt on every request).
const REGEX_CACHE=new Map();
function cachedRegExp(source){let re=REGEX_CACHE.get(source);if(!re){re=new RegExp(source);REGEX_CACHE.set(source,re);}return re;}
const COPIED='(?:(?:the |my |this |what i(?:\'ve| have| just)? )?(?:copied|clipboard)(?: text| content| contents)?|what i(?:\'ve| have| just)? copied|(?:το |αυτο )?(?:κειμενο )?(?:που )?(?:εχω )?(?:αντιγραψα|αντεγραψα|αντιγραψει)|(?:το )?προχειρο|(?:το )?αντιγραμμενο(?: κειμενο)?)';
const CLIP_WORD=/copied|clipboard|αντιγρα|αντεγρα|προχει/;
const ask=(task,extra={})=>({type:'clipboard-ask',task,...extra});

// Input is accent-free lower case.
function parseClipboardCommand(s){
  if(typeof s!=='string')return null;
  s=s.replace(/[.!?;]+$/,'').replace(/\s+/g,' ').trim().replace(/^(?:please |can you |could you |παρακαλω )/,'');
  let m;
  if(/^(?:what(?:'s| is)(?: currently)? (?:copied|on (?:my |the )?clipboard|in (?:my |the )?clipboard)|what did i (?:just )?copy|(?:read|show)(?: me)? (?:my |the )?clipboard|(?:read|show)(?: me)? what i(?:'ve| have| just)? copied)(?: right now| now)?$|^(?:τι (?:εχω )?(?:αντιγραψει|αντεγραψα)|τι εχει (?:το )?προχειρο|(?:διαβασε|δειξε)(?: μου)? (?:το )?προχειρο|(?:διαβασε|δειξε)(?: μου)? τι (?:εχω )?αντιγραψει)$/.test(s))return {type:'clipboard',op:'read'};
  // "Clear the clipboard" after pasting a password or an address.
  // "Copy that", "copy your answer": the last answer goes on the clipboard, ready to paste.
  if(/^(?:copy|grab)(?: (?:that|it|this|your (?:last )?(?:answer|reply|response)|the (?:last )?(?:answer|reply|response|result)))(?: (?:to|onto|on) (?:the |my )?clipboard)?(?: for me)?$|^(?:put|add) (?:that|it|the (?:last )?answer|your answer) (?:on|onto|in|to) (?:the |my )?clipboard$|^(?:αντεγραψε|αντιγραψε)(?: την απαντηση| το| αυτο)?$/.test(s))return {type:'clipboard',op:'copy-answer'};
  if(/^(?:clear|empty|wipe|erase)(?: out)?(?: the| my)? clipboard$|^(?:αδειασε|καθαρισε|σβησε)(?: το)? προχειρο$/.test(s))return {type:'clipboard',op:'clear'};
  if(cachedRegExp(`^(?:undo|revert)(?: the| that| my)? clipboard(?: change)?$|^(?:put back|restore) (?:what i copied|the (?:original|previous) (?:copied )?text)$|^(?:αναιρεσε|επαναφερε)(?: την αλλαγη)? (?:στο |το )?προχειρο$`).test(s))return {type:'clipboard',op:'undo'};
  // One phrase for whatever is copied, a link or a messy paragraph (CAT-A634).
  if(/^(?:clean(?: up)?|fix) (?:(?:the |my )?(?:copied )?(?:link|url|address|text|clipboard)(?: (?:that )?i(?:'ve| have| just)? copied)?|what i(?:'ve| have| just)? copied)$|^(?:remove|strip) (?:the )?tracking(?: tags?| stuff)? (?:from|in|off) (?:(?:the |my )?copied (?:link|url)|the (?:link|url) (?:that )?i(?:'ve| have| just)? copied|what i(?:'ve| have| just)? copied)$|^fix (?:the )?(?:broken )?line breaks (?:in|of|from) (?:what i(?:'ve| have| just)? copied|the copied text)$/.test(s)&&CLIP_WORD.test(s))return {type:'clipboard',op:'transform',transform:'clean'};
  // Every pattern below names the copied text, so a request without one of these words skips them all (speed).
  if(!CLIP_WORD.test(s))return null;
  if(cachedRegExp(`^(?:save|put|add|keep) ${COPIED} (?:to|in|into|as) (?:a |my )?notes?$|^(?:save|make) (?:a )?note (?:from|of|with) ${COPIED}$|^(?:αποθηκευσε|κρατα|βαλε) ${COPIED} (?:σε |στις |ως )?(?:μια )?σημειωσ(?:η|εις)$`).test(s))return {type:'clipboard',op:'note'};
  // Translate / summarize go to the person's AI provider with the copied text.
  if((m=s.match(cachedRegExp(`^translate ${COPIED}(?: (?:in)?to (.+))?$|^(?:μεταφρασε) ${COPIED}(?: (?:σε|στα) (.+))?$`)))){const word=(m[1]||m[2]||'').replace(/^the /,'').trim();if(!word)return ask('translate');const language=LANGUAGE_WORDS[word];return language?ask('translate',{language}):{type:'clarify',message:'Which language should I translate the copied text into?',clarification:{kind:'command'}};}
  if(cachedRegExp(`^(?:summari[sz]e|give me (?:a |the )?(?:summary|gist) of|tl;?dr) ${COPIED}$|^(?:συνοψισε|κανε (?:μου )?(?:μια )?περιληψη (?:σε |του |για )?) ?${COPIED}$|^περιληψη ${COPIED}$`).test(s))return ask('summarize');
  // Rewrites of the copied text by the person's own AI: grammar, tone, length, lists, tasks, a title.
  if(cachedRegExp(`^(?:fix|correct|proofread)(?: the)?(?: (?:spelling|grammar|typos|mistakes|errors)(?: and (?:spelling|grammar|punctuation))?)?(?: (?:in|of))? ${COPIED}$|^check (?:the )?(?:spelling|grammar)(?: and (?:spelling|grammar))? (?:in|of) ${COPIED}$|^(?:διορθωσε) ${COPIED}$`).test(s))return ask('grammar');
  if((m=s.match(cachedRegExp(`^(?:make|rewrite) ${COPIED} (?:sound |to sound |to be |so it sounds )?(?:more |a lot |much |a bit )?(professional|formal|polite|friendlier|friendly|warmer|more casual|casual|shorter|concise|more concise|longer|more detailed|simpler|clearer|easier to understand)$|^(shorten|simplify|expand|elaborate on) ${COPIED}$`)))){
    const word=(m[1]||m[2]).replace(/^more /,'');
    const style={professional:'professional',formal:'professional',polite:'professional',friendlier:'friendly',friendly:'friendly',warmer:'friendly',casual:'friendly',shorter:'shorter',concise:'shorter',shorten:'shorter',longer:'longer','more detailed':'longer',detailed:'longer',expand:'longer','elaborate on':'longer',simpler:'simpler',clearer:'simpler','easier to understand':'simpler',simplify:'simpler'}[word];
    if(style)return ask('rewrite',{style});
  }
  if(cachedRegExp(`^(?:turn|convert|make|put|rewrite) ${COPIED} (?:into|as|in) (?:a )?(?:bullet(?: points| list)?|bulleted list|list|bullets|points)$|^(?:list|bullet) ${COPIED}$`).test(s))return ask('bullets');
  if(cachedRegExp(`^(?:find|list|extract|pull out|get|show)(?: me)?(?: all)? (?:the )?(?:tasks|action items|to-?dos|next steps)(?: (?:mentioned|listed))? (?:in|from) ${COPIED}$|^what (?:are the|do i need to do|tasks are)(?: action items| tasks)? (?:in|from) ${COPIED}$`).test(s))return ask('actions');
  if(cachedRegExp(`^(?:give|suggest|write|make|come up with)(?: me)? (?:a )?(?:good |better |short )?(?:title|headline|subject line) for ${COPIED}$|^give ${COPIED} a (?:good |better |short )?(?:title|headline)$`).test(s))return ask('title');
  // Text changes.
  const T=(transform)=>({type:'clipboard',op:'transform',transform});
  const target=` ${COPIED}`;
  if(cachedRegExp(`^(?:convert|change|make|turn) ${COPIED} (?:(?:to|into|in) )?(?:all )?(?:upper ?case|capitals|caps|capital letters)$|^(?:uppercase|capitali[sz]e)${target}$|^(?:κανε|μετετρεψε) ${COPIED} (?:σε )?κεφαλαια$`).test(s))return T('upper');
  if(cachedRegExp(`^(?:convert|change|make|turn) ${COPIED} (?:(?:to|into|in) )?(?:all )?(?:lower ?case|small letters)$|^lowercase${target}$|^(?:κανε|μετετρεψε) ${COPIED} (?:σε )?(?:μικρα|πεζα)$`).test(s))return T('lower');
  if(cachedRegExp(`^(?:convert|change|make|turn) ${COPIED} (?:(?:to|into|in) )?title ?case$|^title ?case${target}$`).test(s))return T('title');
  if(cachedRegExp(`^(?:convert|change|make|turn) ${COPIED} (?:(?:to|into|in) )?sentence ?case$|^sentence ?case${target}$`).test(s))return T('sentence');
  if(cachedRegExp(`^(?:tidy(?: up)?|fix the spacing in|remove (?:extra|double) spaces (?:from|in)) ${COPIED}$|^(?:καθαρισε|τακτοποιησε) ${COPIED}$`).test(s))return T('tidy');
  if(cachedRegExp(`^(?:remove|strip) (?:the )?(?:line breaks|new ?lines|line endings) (?:from|in) ${COPIED}$|^(?:make|put) ${COPIED} (?:on )?(?:one|a single) line$|^(?:βγαλε|αφαιρεσε) τις αλλαγες γραμμης (?:απο )?${COPIED}$`).test(s))return T('single-line');
  if(cachedRegExp(`^(?:sort|alphabeti[sz]e) (?:the )?(?:lines (?:in|of) )?${COPIED}(?: alphabetically)?$|^(?:ταξινομησε) ${COPIED}$`).test(s))return T('sort');
  if(cachedRegExp(`^(?:remove|delete) (?:the )?duplicate(?: lines)? (?:from|in) ${COPIED}$|^(?:dedupe|deduplicate) ${COPIED}$|^(?:βγαλε|αφαιρεσε) τα διπλοτυπα (?:απο )?${COPIED}$`).test(s))return T('dedupe');
  if(cachedRegExp(`^(?:make|convert|turn) ${COPIED} (?:into |to )?plain(?: text)?$|^(?:remove|strip|clear) (?:the )?formatting (?:from|in|of) ${COPIED}$|^(?:βγαλε|αφαιρεσε) (?:τη )?μορφοποιηση (?:απο )?${COPIED}$`).test(s))return T('plain');
  if(cachedRegExp(`^(?:count (?:the )?(?:words|characters) (?:in|of) ${COPIED}|how many (?:words|characters) (?:are |is )?(?:in )?${COPIED})$|^(?:ποσες λεξεις (?:εχει )?${COPIED}|μετρησε (?:τις )?λεξεις (?:σε |στο |απο )?${COPIED})$`).test(s))return T('count');
  return null;
}

// Any other text request about what was copied ("Explain what I copied in simple words", "Summarize
// what I copied in five sentences", "List every task and its owner in the copied text") goes to the AI
// with the copied text, instead of an answer that never sees it. Only text work: opening, pasting,
// saving, sending or searching what was copied are actions with their own commands.
const COPIED_ANYWHERE=/\b(?:what i(?:'ve| have| just)? copied|the (?:text|notes?|transcript|email|message|paragraph|article|list) i(?:'ve| have| just)? copied|(?:the|my) copied (?:text|notes?|transcript|email|message|paragraph|article|list)|(?:in|on|from) (?:my|the) clipboard)\b/i;
const TEXT_WORK=/^(?:please |can you |could you )?(?:summari[sz]e|explain|expand|rewrite|reword|rephrase|improve|edit|polish|shorten|simplify|make|turn|convert|list|extract|pull out|find|give|write|draft|reply to|respond to|answer|analy[sz]e|review|critique|describe|outline|compare|check|proofread|classify|categori[sz]e|count the (?:ideas|points|tasks)|what|which|who|when|how|why|is|are|does|do)\b/i;
const NOT_TEXT_WORK=/\b(?:open|paste|save|send|email it|search (?:the web |google )?for|google|play|print|upload|delete)\b/i;
function parseCopiedTextRequest(raw){
  if(typeof raw!=='string')return null;const s=raw.trim();
  if(s.length>600||!COPIED_ANYWHERE.test(s)||!TEXT_WORK.test(s)||NOT_TEXT_WORK.test(s))return null;
  return {type:'clipboard-ask',task:'custom',request:s};
}
function validateClipboardStep(step){
  if(!step||step.type!=='clipboard')return null;
  if(!OPS.includes(step.op))throw new Error('This clipboard action is not supported.');
  const keys=Object.keys(step).filter(k=>!['type','op'].includes(k));
  if(step.op==='transform'){if(!TRANSFORMS.includes(step.transform)||keys.some(k=>k!=='transform'))throw new Error('Choose a supported text change.');return {type:'clipboard',op:'transform',transform:step.transform};}
  if(keys.length)throw new Error('This clipboard action takes no options.');
  return {type:'clipboard',op:step.op};
}

const lines=t=>t.split(/\r?\n/);
const eol=t=>/\r\n/.test(t)?'\r\n':'\n';
function transformText(transform,text){
  const t=String(text);
  switch(transform){
    case 'upper':return t.toLocaleUpperCase();
    case 'lower':return t.toLocaleLowerCase();
    case 'title':return t.toLocaleLowerCase().replace(/(^|[\s\-–—(“"'‘])(\p{L})/gu,(_,a,b)=>a+b.toLocaleUpperCase());
    case 'sentence':return t.toLocaleLowerCase().replace(/(^\s*|[.!?;]\s+|\n\s*)(\p{L})/gu,(_,a,b)=>a+b.toLocaleUpperCase());
    case 'tidy':return lines(t).map(l=>l.replace(/[ \t ]+/g,' ').trim()).join(eol(t)).replace(/(\r?\n){3,}/g,eol(t)+eol(t)).trim();
    case 'single-line':return t.replace(/\s*\r?\n\s*/g,' ').replace(/[ \t]+/g,' ').trim();
    case 'sort':{const coll=new Intl.Collator(undefined,{sensitivity:'base',numeric:true});return lines(t).filter(l=>l.trim()).sort(coll.compare).join(eol(t));}
    case 'dedupe':{const seen=new Set();return lines(t).filter(l=>{const k=l.trim();if(!k)return true;if(seen.has(k))return false;seen.add(k);return true;}).join(eol(t));}
    case 'plain':return t;
    case 'clean':return require('./clean-copy.cjs').cleanCopy(t).text;
    default:throw new Error('Choose a supported text change.');
  }
}
const words=t=>(String(t).match(/[\p{L}\p{N}][\p{L}\p{N}'’\-]*/gu)||[]).length;
const LABEL={upper:'upper case',lower:'lower case',title:'title case',sentence:'sentence case',tidy:'tidied spacing','single-line':'one line',sort:'lines sorted A–Z',dedupe:'duplicate lines removed',plain:'plain text, formatting removed'};
const preview=t=>t.length>MAX_SHOW?t.slice(0,MAX_SHOW)+`\n[Showing ${MAX_SHOW.toLocaleString('en-US')} of ${t.length.toLocaleString('en-US')} characters]`:t;

// clipboard: {readText, writeText, availableFormats?, readImage?}; state: {undo} kept by the caller.
async function runClipboardAction(action,{clipboard,state={},saveNote,lastAnswer}){
  const a=validateClipboardStep(action);
  const copied=await clipboard.readText(),text=typeof copied==='string'?copied:'';
  if(a.op==='copy-answer'){
    const said=typeof lastAnswer==='string'?lastAnswer:'',answer=require('./sum-it.cjs').figureIn(said)||unwrapAnswer(said).trim();
    if(!answer)throw Object.assign(new Error('There’s no answer to copy yet. Ask something first.'),{notStarted:true});
    if(answer===text)return {message:'That answer is already on the clipboard. Press Ctrl+V to paste it.',kind:'clipboard',evidence:{state:'unchanged',method:'clipboard-read-back'}};
    await clipboard.writeText(answer);
    if((await clipboard.readText())!==answer)throw Object.assign(new Error('Windows did not keep the copied answer.'),{mayHaveRun:true});
    state.undo=text;
    return {message:`Copied the answer (${words(answer).toLocaleString('en-US')} words). Press Ctrl+V to paste it.`,kind:'clipboard',evidence:{state:'verified',method:'clipboard-read-back'}};
  }
  if(a.op==='undo'){
    if(typeof state.undo!=='string')throw Object.assign(new Error('There is no clipboard change to undo.'),{notStarted:true});
    await clipboard.writeText(state.undo);const back=(await clipboard.readText());if(back!==state.undo)throw Object.assign(new Error('Windows did not keep the restored clipboard text.'),{mayHaveRun:true});
    state.undo=undefined;return {message:'Put the original copied text back on the clipboard.',kind:'clipboard',evidence:{state:'verified',method:'clipboard-read-back'}};
  }
  if(a.op==='clear'){
    const image=(await clipboard.readImage?.()),hasImage=!!image&&!image.isEmpty();
    if(!text&&!hasImage)return {message:'The clipboard is already empty.',kind:'clipboard',evidence:{state:'unchanged',method:'clipboard-read-back'}};
    await clipboard.clear();
    const after=(await clipboard.readImage?.());
    if((await clipboard.readText())!==''||after&&!after.isEmpty())throw Object.assign(new Error('Windows did not clear the clipboard. Something may be holding it; try again in a moment.'),{mayHaveRun:true});
    // Text can be put back with "Undo the clipboard change" while Talby runs; it is only kept in memory.
    if(text)state.undo=text;
    return {message:text?'Cleared the clipboard. Say “Undo the clipboard change” to put the text back.':'Cleared the copied image from the clipboard.',kind:'clipboard',evidence:{state:'verified',method:'clipboard-read-back'}};
  }
  if(!text){
    const image=(await clipboard.readImage?.());const size=image&&!image.isEmpty()?image.getSize():null;
    if(a.op==='read'&&size)return {message:`An image is copied (${size.width} × ${size.height}). Talby can only read copied text for now.`,kind:'clipboard',evidence:{state:'verified',method:'clipboard-read-back'}};
    throw Object.assign(new Error(size?'An image is copied, not text. Copy some text first.':'Nothing is copied. Copy some text first.'),{notStarted:true});
  }
  if(a.op==='read')return {message:`Copied text (${words(text).toLocaleString('en-US')} words):\n\n${preview(text)}`,kind:'clipboard',evidence:{state:'verified',method:'clipboard-read-back'}};
  if(a.op==='note'){if(typeof saveNote!=='function')throw new Error('Notes are unavailable.');return saveNote(text);}
  if(a.transform==='count'){const n=words(text),c=[...text].length,l=lines(text).length;return {message:`The copied text has ${n.toLocaleString('en-US')} ${n===1?'word':'words'}, ${c.toLocaleString('en-US')} characters and ${l.toLocaleString('en-US')} ${l===1?'line':'lines'}.`,kind:'clipboard',evidence:{state:'verified',method:'clipboard-read-back'}};}
  if(a.transform==='clean'){
    const {text:cleaned,notes}=require('./clean-copy.cjs').cleanCopy(text);
    if(cleaned===text)return {message:'What you copied is already clean. Nothing changed.',kind:'clipboard',evidence:{state:'unchanged',method:'clipboard-read-back'}};
    await clipboard.writeText(cleaned);
    if((await clipboard.readText())!==cleaned)throw Object.assign(new Error('Windows did not keep the cleaned text.'),{mayHaveRun:true});
    state.undo=text;
    return {message:`Cleaned what you copied: ${notes.join(', ')}. Paste it, or say “Undo the clipboard change”.\n\n${preview(cleaned)}`,kind:'clipboard',evidence:{state:'verified',method:'clipboard-read-back'}};
  }
  const changed=transformText(a.transform,text);
  if(changed===text&&a.transform!=='plain')return {message:`The copied text is already ${LABEL[a.transform]}. Nothing changed.`,kind:'clipboard',evidence:{state:'unchanged',method:'clipboard-read-back'}};
  await clipboard.writeText(changed);
  const back=(await clipboard.readText());
  if(back!==changed)throw Object.assign(new Error('Windows did not keep the changed clipboard text.'),{mayHaveRun:true});
  state.undo=text;
  return {message:`Copied text changed to ${LABEL[a.transform]}. Paste it where you need it, or say “Undo the clipboard change”.\n\n${preview(changed)}`,kind:'clipboard',evidence:{state:'verified',method:'clipboard-read-back'},preview:{text:changed.slice(0,6000),truncated:changed.length>6000}};
}

// Translate / summarize: turn the request into an ordinary AI question that carries the copied text.
function clipboardPrompt(intent,text){
  if(typeof text!=='string'||!text.trim())return {type:'clarify',message:'Nothing is copied. Copy some text first, then ask again.',clarification:{kind:'command'}};
  if(text.length>MAX_AI)return {type:'clarify',message:`The copied text is ${text.length.toLocaleString('en-US')} characters. I can work with up to ${MAX_AI.toLocaleString('en-US')} at a time. Copy a shorter part.`,clarification:{kind:'command'}};
  const body=' '+dataRule('copied')+'\n\n'+quoteUntrusted(text,{open:'"""',close:'"""'});
  if(intent.task==='summarize')return {type:'ai',fromClipboard:true,text:'Summarize the text I copied in at most three short bullet points, much shorter than the original, in the language it is written in. Reply with the bullet points only.'+body};
  const keep=' Keep it in the language it is written in. Reply with the result only, no introduction.';
  const STYLES={professional:'Rewrite the text I copied so it sounds professional and polite, keeping its meaning.',friendly:'Rewrite the text I copied so it sounds warm and friendly, keeping its meaning.',
    shorter:'Rewrite the text I copied much shorter, keeping only what matters.',longer:'Expand the text I copied into a fuller, more detailed version without inventing facts.',simpler:'Rewrite the text I copied in plain, simple words anyone can understand.'};
  if(intent.task==='grammar')return {type:'ai',fromClipboard:true,text:'Fix the spelling, grammar and punctuation in the text I copied with the smallest possible changes. Keep its meaning, and keep verbs in the tense its time words need (for example present or future for “tomorrow”). Change nothing else.'+keep+body};
  if(intent.task==='rewrite'&&STYLES[intent.style])return {type:'ai',fromClipboard:true,text:STYLES[intent.style]+keep+body};
  if(intent.task==='bullets')return {type:'ai',fromClipboard:true,listShape:'bullets',text:'Turn the text I copied into a clear bulleted list, one point per line starting with "- ".'+keep+body};
  if(intent.task==='actions')return {type:'ai',fromClipboard:true,text:'List every task or action item in the text I copied, one per line starting with "- ", with the person responsible and the deadline when the text says them. If there are none, say so.'+keep+body};
  if(intent.task==='title')return {type:'ai',fromClipboard:true,text:'Suggest one short, clear title for the text I copied.'+keep+body};
  if(intent.task==='custom'&&typeof intent.request==='string'){
    const request=intent.request.replace(COPIED_ANYWHERE,m=>/^(?:in|on|from) /i.test(m)?m.split(' ')[0]+' the text I copied':'the text I copied');
    return {type:'ai',fromClipboard:true,text:request+' Work only from the text I copied, below, and keep its language unless I ask for another.'+body};
  }
  const target=intent.language?LANGUAGES[intent.language]:null;
  return {type:'ai',fromClipboard:true,text:(target?`Translate the text I copied into ${target}.`:'Translate the text I copied into English, or into Greek if it is already in English.')+' Reply with the translation only.'+body};
}

// The prompt wraps copied text in triple quotes; small models sometimes echo them (or a code fence)
// around the whole result. Strip only a wrapper that encloses the entire answer.
// A small on-device model sometimes returns one long "- " line instead of a list. When a list was
// asked for and fewer than two points came back, split the answer into one point per sentence.
function ensureBullets(answer){
  if(typeof answer!=='string')return answer;
  const lines=answer.split(/\r?\n/).map(l=>l.trim()).filter(Boolean);
  if(lines.filter(l=>/^[-•*]\s+\S/.test(l)).length>=2)return answer;
  const flat=lines.map(l=>l.replace(/^(?:[-•*]|\d+[.)])\s+/,'')).join(' ');
  const points=flat.split(/(?<=[.!?;])\s+(?=[\p{Lu}\p{N}"“'‘(])/u).map(p=>p.trim()).filter(Boolean);
  return points.length>=2?points.map(p=>'- '+p).join('\n'):answer;
}
function unwrapAnswer(answer){
  if(typeof answer!=='string')return answer;
  const t=answer.trim(),m=t.match(/^"""([\s\S]*?)"""$/)||t.match(/^```[\w-]*\n([\s\S]*?)\n?```$/);
  return m&&m[1].trim()&&!m[1].includes('"""')?m[1].trim():answer;
}
module.exports={parseCopiedTextRequest,unwrapAnswer,ensureBullets,OPS,TRANSFORMS,LANGUAGES,parseClipboardCommand,validateClipboardStep,transformText,runClipboardAction,clipboardPrompt,wordCount:words};
