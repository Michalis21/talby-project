'use strict';
const {rx}=require('./rx.cjs');
// The dictation dictionary learns from corrections. When the person says "replace the last
// word with Kubernetes" after Talby typed "cuban eighties", Talby remembers that it heard
// those words and should type "Kubernetes" next time. It only learns when the correction
// looks like a name or term Talby misheard (a sound-alike, or a change of capitals), never
// everyday homophones such as there/their, which depend on the sentence. Everything stays in
// Talby's settings on this PC, and "forget Kubernetes" removes it.
// It also parses the spoken or typed commands: "add Kubernetes to my dictionary",
// "remove Kubernetes from my dictionary", "show my dictionary".

const MAX_WORD=60;
const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const letters=s=>fold(s).replace(/[^\p{L}\p{N}]+/gu,'');
const clean=s=>String(s||'').replace(/\s+/g,' ').trim();

// Everyday words whose spelling depends on the sentence, or that people correct for meaning
// rather than because Talby misheard. Learning these would change future dictation wrongly.
const EVERYDAY=new Set(('a an the and or but if so to too two for four fore of off on in at by be bee it its it\'s is was '+
  'are our hour were where wear we\'re there their they\'re then than this that these those here hear what which witch who whose '+
  'who\'s your you\'re yours i me my mine he him his she her hers we us they them you no know not knot now new knew one won '+
  'right write rite would wood could should will well weather whether whole hole peace piece plain plane break brake buy by bye '+
  'sea see seen scene some sum son sun tail tale wait weight way weigh week weak meet meat made maid mail male pair pear '+
  'principal principle stationary stationery affect effect accept except advice advise lose loose quite quiet desert dessert '+
  'yes yeah ok okay do does did done have has had go goes went get got make made say said tell told think thought want need '+
  'good bad great nice big small more most less least very really just also only even still all any each every many much '+
  'today tomorrow yesterday morning evening night time day days year years thing things people person way ways').split(' '));

// A rough sound key: consonant skeleton after folding common spellings of the same sound.
function soundKey(word){
  let s=letters(word);
  s=s.replace(/ph/g,'f').replace(/ck/g,'k').replace(/q/g,'k').replace(/x/g,'ks').replace(/c(?=[eiy])/g,'s').replace(/c/g,'k')
    .replace(/z/g,'s').replace(/dg/g,'j').replace(/gh/g,'').replace(/wh/g,'w').replace(/kn/g,'n').replace(/(.)\1+/g,'$1');
  return s.charAt(0)+s.slice(1).replace(/[aeiouyhw]/g,'');
}
function distance(a,b){
  const m=a.length,n=b.length;if(!m)return n;if(!n)return m;
  let prev=Array.from({length:n+1},(_,i)=>i);
  for(let i=1;i<=m;i++){const cur=[i];for(let j=1;j<=n;j++)cur[j]=Math.min(prev[j]+1,cur[j-1]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));prev=cur;}
  return prev[n];
}
// How alike two spellings sound, from 0 to 1.
function likeness(heard,write){
  const a=letters(heard),b=letters(write);if(!a||!b)return 0;
  if(a===b)return 1;
  const spelled=1-distance(a,b)/Math.max(a.length,b.length);
  const ka=soundKey(heard),kb=soundKey(write);
  const sounded=ka&&kb?1-distance(ka,kb)/Math.max(ka.length,kb.length):0;
  return Math.max(spelled,sounded);
}
// Looks like a name or term: capitals inside or after the first letter, digits, or a longer word.
const termLike=w=>/\p{Lu}/u.test(w.slice(1))||/\p{N}/u.test(w)||/^\p{Lu}/u.test(w)||letters(w).length>=7;

// old: the words Talby typed that the person replaced; next: what they said instead.
// Returns {write, heard} to add, or null when Talby should not learn from it.
function learnFromCorrection(old,next,{atSentenceStart=false}={}){
  const heard=clean(old).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,''),write=clean(next).replace(/^[^\p{L}\p{N}]+|[.!?,;:…]+$/gu,'');
  if(!heard||!write||write.length>MAX_WORD||heard.length>MAX_WORD||/[\n\r\t<>]/.test(write))return null;
  if(write.split(' ').length>3||heard.split(' ').length>3)return null;
  if(heard===write)return null;
  const words=write.split(' ');
  if(words.every(w=>EVERYDAY.has(fold(w))))return null;
  // Only a capital at the start of a sentence: that's the sentence, not the word.
  if(fold(heard)===fold(write)){
    if(!/\p{Lu}/u.test(write))return null; // "Kubernetes" → "kubernetes": a style choice, not a mishearing
    // Only a first capital: at the start of a sentence that's the sentence, not the word, and an
    // ordinary word form ("meeting", "planned") is more likely a title than a name.
    if(!/\p{Lu}|\p{N}/u.test(write.slice(1))&&(atSentenceStart||/(?:ing|ed|ly|tion|ment|ness|ers|ies)$/i.test(write)))return null;
    return {write,heard:[]};
  }
  if(!words.some(termLike))return null;
  if(likeness(heard,write)<0.5)return null; // a different word, not a mishearing
  return {write,heard:[heard.toLowerCase()]};
}

// Adds an entry to a dictionary list, merging what was heard into an existing entry.
// Returns {dictionary, added:boolean, entry}.
function addEntry(dictionary,{write,heard=[]},max=200){
  const list=Array.isArray(dictionary)?dictionary.map(e=>({write:e.write,heard:[...(e.heard||[])]})):[];
  const at=list.findIndex(e=>e.write===write)>=0?list.findIndex(e=>e.write===write):list.findIndex(e=>fold(e.write)===fold(write)&&!/\p{Lu}/u.test(write)===!/\p{Lu}/u.test(e.write));
  if(at>=0){
    const entry=list[at];const before=entry.heard.length;
    for(const h of heard)if(!entry.heard.some(x=>fold(x)===fold(h))&&fold(h)!==fold(entry.write))entry.heard.push(h);
    entry.heard=entry.heard.slice(0,8);
    return {dictionary:list,added:entry.heard.length>before,entry,existed:true};
  }
  if(list.length>=max)return {dictionary:list,added:false,entry:null,full:true};
  const entry={write,heard:heard.filter(h=>fold(h)!==fold(write)).slice(0,8)};
  list.push(entry);
  return {dictionary:list,added:true,entry};
}
function removeEntry(dictionary,word){
  const list=Array.isArray(dictionary)?dictionary:[];const key=fold(word);
  const kept=list.filter(e=>fold(e.write)!==key);
  return {dictionary:kept,removed:list.length-kept.length};
}

// "Add Kubernetes to my dictionary", "Remember the word Alevizos", "Teach Talby the word GitHub",
// "Add Alevizos to my dictionary, it sounds like alevisos", "Forget Kubernetes",
// "Remove Kubernetes from my dictionary", "Show my dictionary", "What words do you know?"
const DICT='(?:my |your |talby(?:\'s|’s)? |the )?(?:dictation )?(?:dictionary|word list|vocabulary|custom words)';
function parseDictionaryCommand(request){
  if(typeof request!=='string')return null;
  const t=clean(request).replace(/[.!?]+$/,'').replace(/^(?:please |hey talby,? |talby,? )/i,'').replace(/ please$/i,'');
  if(!t||t.length>200)return null;
  if(rx(`^(?:show|list|open|what(?:'s| is) in) ${DICT}$|^what (?:words|names) (?:do you|does talby) know$|^show (?:me )?(?:the )?words (?:you|talby) learn(?:ed|t)$`,'i').test(t))return {type:'dictionary',op:'list'};
  let m=t.match(rx(`^(?:add|save|put) (?:the (?:word|name|term) )?["“]?(.+?)["”]? (?:to|in|into) ${DICT}(?:[,;] (?:it |that )?(?:sounds like|is heard as|you hear(?: it as)?|when i say) ["“]?(.+?)["”]?)?$`,'i'))
    ||t.match(/^(?:remember|learn) (?:the (?:word|name|term|spelling) )["“]?(.+?)["”]?(?:[,;] (?:it |that )?(?:sounds like|is heard as|you hear(?: it as)?) ["“]?(.+?)["”]?)?$/i)
    ||t.match(/^(?:teach (?:talby|yourself) (?:the (?:word|name|term) )?|learn how to (?:spell|write) )["“]?(.+?)["”]?$/i);
  m=m||t.match(/^(?:πρ[οό]σθεσε|β[αά]λε) (?:τη λ[εέ]ξη |το |τη |τον )?["“]?(.+?)["”]? στο λεξικ[οό](?: μου)?$/i);
  if(m){const word=clean(m[1]),heard=m[2]?clean(m[2]).split(/\s*(?:,| or )\s*/).filter(Boolean):[];return word?{type:'dictionary',op:'add',word,...(heard.length?{heard}:{})}:null;}
  m=t.match(rx(`^(?:remove|delete|take) ["“]?(.+?)["”]? (?:out of|off|from) ${DICT}$`,'i'))
    ||t.match(/^(?:forget|unlearn) (?:the (?:word|name|term|spelling) )["“]?(.+?)["”]?$/i)
    ||t.match(/^stop (?:changing|correcting|typing) (?:it to |things to )?["“](.+?)["”]$/i);
  if(m){const word=clean(m[1]);return word?{type:'dictionary',op:'remove',word}:null;}
  return null;
}
function validateDictionaryStep(step){
  if(!step||step.type!=='dictionary')return null;
  if(!['add','remove','list'].includes(step.op))throw new Error('Choose add, remove or show your dictionary.');
  if(step.op==='list')return {type:'dictionary',op:'list'};
  const word=clean(step.word);
  if(!word||word.length>MAX_WORD||/[\n\r\t<>]/.test(word))throw new Error('A dictionary word can be up to 60 characters, without line breaks or angle brackets.');
  const out={type:'dictionary',op:step.op,word};
  if(step.op==='add'&&Array.isArray(step.heard)){const heard=step.heard.map(clean).filter(h=>h&&h.length<=MAX_WORD&&!/[\n\r\t<>]/.test(h)).slice(0,8);if(heard.length)out.heard=heard;}
  return out;
}

module.exports={learnFromCorrection,addEntry,removeEntry,parseDictionaryCommand,validateDictionaryStep,likeness,soundKey,distance,EVERYDAY};

// Learning from edits made by hand. When the person fixes a word Talby typed with the keyboard
// and then dictates into the same field again, the field's text (read on this PC for context)
// is compared word by word with what Talby typed. Each replaced run of 1 to 3 words is checked
// with learnFromCorrection. Returns [{write, heard}] (at most 3), or [] when the texts don't line up.
function learnFromEdits(typed,fieldTexts){
  const words=s=>String(s||'').match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)||[];
  const a=words(typed).slice(-120);if(a.length<3)return [];
  let best=null;
  for(const text of Array.isArray(fieldTexts)?fieldTexts:[]){
    const b=words(text).slice(-160);if(b.length<3)continue;
    // Longest common subsequence of words (case-insensitive).
    const n=a.length,m=b.length,L=Array.from({length:n+1},()=>new Uint16Array(m+1));
    for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)L[i][j]=a[i].toLowerCase()===b[j].toLowerCase()?L[i+1][j+1]+1:Math.max(L[i+1][j],L[i][j+1]);
    const same=L[0][0]/n;if(same<0.6||(best&&same<=best.same))continue;
    const edits=[];let i=0,j=0,from=[],to=[];
    const flush=()=>{if(from.length&&to.length)edits.push([from.join(' '),to.join(' '),i-from.length]);from=[];to=[];};
    while(i<n&&j<m){
      if(a[i].toLowerCase()===b[j].toLowerCase()){flush();if(a[i]!==b[j])edits.push([a[i],b[j],i]);i++;j++;}
      else if(L[i+1][j]>=L[i][j+1])from.push(a[i++]);else to.push(b[j++]);
    }
    flush();
    best={same,edits};
  }
  if(!best)return [];
  const out=[];
  for(const [heard,write,at] of best.edits){
    if(heard.split(' ').length>3||write.split(' ').length>3)continue;
    const learned=learnFromCorrection(heard,write,{atSentenceStart:at===0});
    if(learned&&!out.some(x=>x.write===learned.write))out.push(learned);
    if(out.length>=3)break;
  }
  return out;
}
module.exports.learnFromEdits=learnFromEdits;
