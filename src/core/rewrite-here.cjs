'use strict';
// "Fix my spelling", "Make this shorter", "Translate this to French" (CAT-A417): said to Talby as it is, without a
// special mode. The words selected in the app in front are rewritten by the person's own AI and typed over themselves.
// Signature: it knows what "this" is. Something is selected: that. Talby just answered: that answer. Neither: it says
// what to do, instead of an AI asking "what would you like me to shorten?".
const LEAD=/^(?:(?:hey |ok |okay )?talby[,:]? )?(?:(?:can|could|would) you )?(?:please |just )*/,TAIL=/(?:,? (?:please|thanks|thank you|for me|now))*[.!?]*$/;
const WHAT='(?:selected |highlighted |marked )?(?:text|selection|words?|sentence|paragraph|email|e-?mail|message|reply|note|part|bit|section|letter|post|caption|line|writing|draft)';
const THIS=`(?:this|these|(?:this|my|the) ${WHAT}|what i(?:'ve| have)? (?:selected|highlighted|wrote|written)|(?:the )?selection)`,IT='(?:it|that|them|those)',ANY=`(?:${THIS}|${IT})`;
const FAULTS='(?:spelling|grammar|punctuation|typos?|spelling mistakes|mistakes|errors)',ALL_FAULTS=`${FAULTS}(?:(?:,| and|, and) ${FAULTS}){0,2}`;
const TONE='(?:short|long|formal|informal|casual|friendly|polite|professional|simple|clear|warm|direct|confident|concise|natural|convincing|persuasive|funny|serious|neutral|enthusiastic|diplomatic|assertive|readable|human|personal|gentle|kind|nice|soft)';
const TONES=`(?:shorter|longer|clearer|simpler|friendlier|politer|warmer|nicer|kinder|softer|funnier|better|briefer|${TONE}|(?:more|less|as) ${TONE})`,HOW='(?:a (?:little |tiny |wee )?bit |a little |much |way |a lot |slightly |even |sound |read |to sound |look )*';
const LANG='[a-z]{4,20}(?: \\([a-z ]{3,15}\\))?';
const RULES=[
  new RegExp(`^(?:fix|correct|check|clean up|sort out|repair) (?:(?:my|the|any|all|all the|this) )?${ALL_FAULTS}(?: (?:in|of|for|on) ${ANY})?$`),
  new RegExp(`^(?:fix|correct|check|clean up) ${THIS}(?:'s)? (?:for )?${ALL_FAULTS}$|^spell ?-?check ${THIS}$|^(?:proof ?read|copy ?edit) ${ANY}$`),
  new RegExp(`^(?:rewrite|re-write|rephrase|reword|shorten|simplify|improve|polish|condense|lengthen|expand(?: on)?|soften|tighten|tone down|clean up|tidy(?: up)?) ${ANY}(?: (?:up|down|a bit|a little|slightly))?(?: (?:so (?:that )?(?:it|this)(?:'s| is| sounds)|to (?:be|sound)|in(?: a)?|to|and make it) ${HOW}${TONES}(?: (?:tone|way|style))?)?$|^(?:tidy|clean|tone) ${ANY} (?:up|down)$`),
  new RegExp(`^make ${ANY} ${HOW}${TONES}(?: and ${HOW}${TONES})?$`),
  new RegExp(`^(?:say|write|put|phrase|word) ${ANY} (?:better|nicer|differently|more ${TONE}|less ${TONE}|another way|in (?:a (?:better|nicer|different) way|other words|better words|plain english|simple words|fewer words))$`),
  new RegExp(`^(?:turn|make|change|convert|rewrite) ${ANY} (?:into|in|to|as) (?:a |an )?(?:bullet(?:ed)? ?(?:points?|list)?|bullets|list|numbered list|email|proper email|tweet|headline|question|summary|plain english|full sentences?|sentence case)$`),
  new RegExp(`^translate ${ANY}(?:(?: (?:in)?to| into| in) ${LANG})?$`)
];
const plain=text=>String(text||'').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().replace(LEAD,'').replace(TAIL,'');
// → {about:'this'|'it'} when the words change a piece of text that is not in the request itself.
function rewriteHere(text){
  if(typeof text!=='string'||text.length>120)return null;
  const said=plain(text);if(!RULES.some(re=>re.test(said)))return null;
  return {about:new RegExp(`\\b(?:it|that|them|those)\\b`).test(said)&&!new RegExp(`\\b${THIS}\\b`).test(said)?'it':'this'};
}
// selection: '' when nothing is selected. answered: Talby's last answer came from the AI, moments ago.
function whichText({about},{selection='',answered=false}={}){
  if(about==='it'&&answered)return 'answer';
  return selection.trim()?'selection':answered?'answer':'none';
}
const wordsIn=text=>String(text).trim().split(/\s+/).filter(Boolean).length;
// Without a language, a translation is into English.
const instruction=text=>/^translate \S+(?: \S+){0,2}$/.test(plain(text))&&!/ (?:to|into|in) /.test(plain(text))?plain(text).replace(/^t/,'T')+' to English':text;
// Double-clicking a word also selects the space after it; without it the next word would stick to the new text.
const sameEdges=(original,text)=>/^[ \t]*/.exec(original)[0]+text+(/[^ \t\r\n]([ \t]+)$/.exec(original)?.[1]||'');
const NOTHING='Highlight the text you want changed, then say it again. I’ll type the new version over it.';
const started=(text,app)=>{const n=wordsIn(text);return `Working on the ${n===1?'word':n+' words'} you selected${app?' in '+app:''}. I’ll type the new version over ${n===1?'it':'them'}.`;};
module.exports={instruction,sameEdges,rewriteHere,whichText,wordsIn,started,NOTHING};
