'use strict';
// Checked citations (CAT-A383). A small on-device model writes good sentences and careless
// citations: "[1, 3]", "(Source 2)", a source that doesn't exist, or none at all. Before anyone
// reads the text, every citation is put in one form, made-up ones are removed, a sentence that
// clearly comes from one source gets that source, and the sources are numbered in the order the
// reader meets them. Every figure is then looked up in the sources. No second AI call.
const BARE=/\[(\d{1,2})\]/g;
const fold=text=>String(text).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const COMMON=new Set('about above after also although among and another are around because been before being between both but can could did does during each even for from had has have how however into its just like made make many more most much not now one only other over same several should since some such than that the their them then there these they this those through under until upon use used uses using very was well were what when where which while who will with within without would years year'.split(' '));
const wordsOf=text=>new Set((fold(text).match(/[\p{L}\p{N}]+/gu)||[]).filter(word=>word.length>2&&!COMMON.has(word)));

// "[1, 3]", "[1-3]", "[1][3]", "【1】", "[Source 1]", "(source 1 and 2)", "[1](made-up link)".
function plainMarks(text,count){
  const marks=list=>[...new Set(list)].filter(n=>n>=1&&n<=count).map(n=>`[${n}]`).join('');
  const numbers=inner=>{
    const found=[];
    for(const part of inner.matchAll(/(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?/g)){
      const from=+part[1],to=part[2]?+part[2]:from;
      if(to<from||to-from>count)found.push(from,to);else for(let n=from;n<=to;n++)found.push(n);
    }
    return marks(found);
  };
  // A citation that goes takes the space before it along.
  const kept=(all,inner)=>{const found=numbers(inner);return found&&(all[0]===' '?' ':'')+found;};
  const LIST='\\d{1,2}(?:\\s*(?:,|;|&|and|-|–)\\s*(?:sources?\\s*)?\\d{1,2})*';
  return String(text)
    .replace(/【(\d{1,2})[^】]{0,40}】/g,'[$1]')
    .replace(new RegExp(` ?\\[(?:sources?|refs?\\.?)?\\s*(${LIST})\\](?:\\([^()\\s]*\\))?`,'gi'),kept)
    .replace(new RegExp(` ?\\((?:see )?(?:sources?|refs?\\.?)\\s*(${LIST})\\)`,'gi'),kept);
}

const SENTENCE=/[^.!?\n]+(?:[.!?](?!\s|$)[^.!?\n]*)*[.!?]*(?:\s*\[\d{1,2}\])*/g;
// The one source whose own sentence holds nearly all of this sentence's words; two that fit
// equally well, or a sentence too short to tell, get no citation.
function sourceOf(sentence,index){
  const words=wordsOf(sentence);
  if(words.size<5)return null;
  const scores=index.map(({n,sentences})=>({n,score:Math.max(0,...sentences.map(own=>{let hits=0;for(const word of words)if(own.has(word))hits++;return hits/words.size;}))})).sort((a,b)=>b.score-a.score);
  return scores[0]&&scores[0].score>=0.75&&(!scores[1]||scores[0].score-scores[1].score>=0.15)?scores[0].n:null;
}
function addMissing(text,sources){
  const index=sources.map(({n,extract})=>({n,sentences:(String(extract).match(SENTENCE)||[]).map(wordsOf)}));
  return text.split('\n').map(line=>/^\s*(?:#|\||>|```|$)/.test(line)?line:line.replace(SENTENCE,sentence=>{
    if(/\[\d{1,2}\]/.test(sentence))return sentence;
    const n=sourceOf(sentence,index);
    return n?sentence.replace(/([.!?]*)(\s*)$/,` [${n}]$1$2`):sentence;
  })).join('\n');
}

// Digits as a reader sees them: "1,250" and "1250" are the same figure.
const figuresIn=text=>[...String(text).replace(BARE,' ').matchAll(/\d+(?:[.,]\d+)*/g)].map(m=>m[0].replace(/,(?=\d{3}(?:\D|$))/g,''));
// Sources often write small numbers as words, and a figure from the question isn't the AI's.
function unsupportedFigures(text,sources,topic=''){
  const known=new Set([topic,...sources.map(source=>`${source.title} ${source.extract}`)].flatMap(figuresIn));
  const body=String(text).replace(/^\s*(?:#.*|\d+[.)]\s)/gm,' ');
  const all=[...new Set(figuresIn(body))].filter(figure=>!(/^\d+$/.test(figure)&&+figure<=12));
  return {checked:all.length,missing:all.filter(figure=>!known.has(figure))};
}

// Returns null when nothing in the text can be tied to a source: it isn't a cited answer.
function checkCitations(written,sources,{topic=''}={}){
  const text=addMissing(plainMarks(written,sources.length),sources).trim();
  const order=[...new Set([...text.matchAll(BARE)].map(m=>+m[1]))];
  if(!order.length)return null;
  const used=order.length;
  for(const source of sources)if(!order.includes(source.n))order.push(source.n);
  const place=new Map(order.map((n,i)=>[n,i+1]));
  return {
    text:text.replace(BARE,(_,n)=>`[${place.get(+n)}]`),
    sources:order.map((n,i)=>({...sources.find(source=>source.n===n),n:i+1})),
    used,
    figures:unsupportedFigures(text,sources,topic),
  };
}
// One quiet line under the text, and only when there is something to look at twice.
function figureNote({missing}={}){
  if(!missing?.length)return '';
  const shown=missing.slice(0,5).join(', ')+(missing.length>5?` and ${missing.length-5} more`:'');
  return missing.length===1?`Check this figure: ${shown} isn’t in the sources.`:`Check these figures: ${shown} aren’t in the sources.`;
}
module.exports={checkCitations,figureNote,unsupportedFigures};
