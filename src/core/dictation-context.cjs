'use strict';
// Context-aware dictation, on this PC. Just before Talby types, it looks at the window the
// person is dictating into (its title and short visible texts: the names in a To: field, a
// chat's members, a document's headings) and picks out names and terms. Those spellings
// are given to the recognizer as hints, and a word Talby heard that sounds like one of them
// is typed with the on-screen spelling ("alevisos" → "Alevizos" when Alevizos is on screen).
// Nothing is saved or sent anywhere; the terms are dropped when the dictation ends.

const {likeness,distance,EVERYDAY}=require('./dictionary-learning.cjs');

const MAX_TERMS=150;
const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const letters=s=>fold(s).replace(/[^\p{L}\p{N}]+/gu,'');
// Interface words that appear capitalised on every screen and are not names.
const UI=new Set(('file edit view insert format tools help home share send reply forward delete archive search settings options '+
  'new open save close print undo redo cut copy paste bold italic underline font style layout review references mailings '+
  'inbox sent drafts outbox junk spam trash chat chats call calls meet meeting meetings calendar people contacts teams activity '+
  'files apps more back next previous cancel done ok yes no menu minimize maximize restore window tab tabs page pages document '+
  'untitled notepad word excel powerpoint outlook microsoft google chrome edge firefox windows subject to cc bcc from message '+
  'attach attachment attachments today yesterday tomorrow monday tuesday wednesday thursday friday saturday sunday january february '+
  'march april may june july august september october november december am pm the and for with your you this that type here').split(' '));

// Names and terms from the texts: capitalised words that aren't only sentence-initial,
// words with inner capitals or digits (GitHub, iPhone, R2D2), acronyms (JSON), and capitalised
// pairs ("Anna Petrou"). Most frequent first.
function contextTerms(texts,{max=MAX_TERMS}={}){
  const counts=new Map();
  const bump=(term,weight=1)=>{const key=term;counts.set(key,(counts.get(key)||0)+weight);};
  for(const raw of Array.isArray(texts)?texts:[]){
    if(typeof raw!=='string')continue;
    const text=raw.slice(0,400);
    // Emails and links tell us names too, but the address itself isn't a word to type.
    const words=[...text.replace(/\S+@\S+|https?:\/\/\S+/g,' ').matchAll(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*[\p{L}\p{N}]|[\p{L}]/gu)];
    let prevName=null;
    words.forEach((m,i)=>{
      const w=m[0].replace(/['’]s$/,'');const at=m.index;
      const sentenceStart=i===0||/[.!?:]\s*$/.test(text.slice(0,at));
      const inner=/\p{Ll}\p{Lu}/u.test(w)||/\p{L}\p{N}|\p{N}\p{L}/u.test(w);
      const acronym=/^\p{Lu}{2,8}$/u.test(w)&&!/^\p{Lu}+$/u.test(text.replace(/[^\p{L}]/gu,''));
      const capital=/^\p{Lu}\p{Ll}+$/u.test(w);
      const usable=w.length>=3&&w.length<=40&&!UI.has(fold(w))&&!EVERYDAY.has(fold(w))&&!/^\p{N}+$/u.test(w);
      if(usable&&(inner||acronym||(capital&&!sentenceStart)))bump(w,2);
      else if(usable&&capital)bump(w,0.5);
      if(usable&&capital&&prevName&&prevName.end===at-1)bump(prevName.word+' '+w,1);
      prevName=usable&&capital?{word:w,end:at+m[0].length}:null;
    });
  }
  return [...counts.entries()].filter(([,n])=>n>=0.5).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,max).map(([t])=>t);
}

// Retypes heard words with the on-screen spelling when they clearly sound like a term:
// a different capitalisation of the same letters, or a close sound-alike of a longer name.
// Everyday words are never changed. changes.context counts the words changed.
function applyContext(text,terms,changes={}){
  if(typeof text!=='string'||!text||!Array.isArray(terms)||!terms.length)return text;
  let out=text;
  const single=terms.filter(t=>!t.includes(' '));
  const byLetters=new Map(terms.map(t=>[letters(t),t]));
  // 1. Same letters, split or joined differently: "git hub" / "github" → "GitHub", "json" → "JSON".
  // A plain capitalised name ("Mark") is left to the recognizer: "mark" is also an everyday word.
  {
    const words=[...out.matchAll(/[\p{L}\p{N}]+/gu)];const edits=[];
    for(let i=0;i<words.length;){
      let taken=0;
      for(let n=Math.min(3,words.length-i);n>=1&&!taken;n--){
        const first=words[i],last=words[i+n-1];
        const span=out.slice(first.index,last.index+last[0].length);
        if(n>1&&!/^[\p{L}\p{N}]+(?:[ -][\p{L}\p{N}]+)*$/u.test(span))continue; // only words joined by a space or hyphen
        const term=byLetters.get(letters(span));
        if(term&&span!==term&&!(n===1&&EVERYDAY.has(fold(span)))&&(n>1||/\p{Lu}/u.test(term.slice(1))||/\p{N}/u.test(term))){
          edits.push([first.index,last.index+last[0].length,term]);taken=n;
        }
      }
      i+=taken||1;
    }
    for(const [a,b,term] of edits.reverse()){out=out.slice(0,a)+term+out.slice(b);changes.context=(changes.context||0)+1;}
  }
  // 2. Sound-alikes of longer names: "Alevisos" → "Alevizos" when Alevizos is on screen. Only
  // for a word the recognizer already wrote as a name (a capital in mid-sentence), so everyday
  // words ("marked") are never swapped for a name on screen ("Marker").
  out=out.replace(/[\p{L}][\p{L}'’-]{4,}/gu,(word,at,whole)=>{
    if(!/^\p{Lu}\p{Ll}/u.test(word)||at===0||/[.!?:]\s*$/.test(whole.slice(0,at))||EVERYDAY.has(fold(word))||single.includes(word))return word;
    let best=null,score=0;
    for(const term of single){
      if(term.length<5||fold(term)[0]!==fold(word)[0]||Math.abs(term.length-word.length)>2)continue;
      const a=letters(word),b=letters(term),spelled=1-distance(a,b)/Math.max(a.length,b.length);
      if(spelled<0.75)continue;
      const s=Math.min(spelled+0.1,likeness(word,term));if(s>score){score=s;best=term;}
    }
    if(best&&score>=0.8&&fold(best)!==fold(word)){changes.context=(changes.context||0)+1;return best;}
    return word;
  });
  return out;
}

module.exports={contextTerms,applyContext,MAX_TERMS};
