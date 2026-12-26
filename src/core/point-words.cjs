'use strict';
// "Define this word", "copy this paragraph", "translate this sentence" (CAT-A600): the mouse points, the voice asks. The words come from a
// picture of the window read on this PC, so it works in any app, needs no selecting and changes nothing there.
const {joinRows}=require('./click-by-sight.cjs');
const UNIT='(word|line|sentence|paragraph)';
const LANG=/^(?:english|greek|spanish|french|german|italian|portuguese|dutch|polish|swedish|norwegian|danish|finnish|turkish|arabic|hebrew|hindi|chinese|japanese|korean|russian|ukrainian|romanian|bulgarian|czech|hungarian|albanian|serbian|croatian|latin)$/;
function parsePointWords(s){
  let m;
  if((m=s.match(new RegExp(`^(copy|define|look up|search|search for|google|explain|summari[sz]e|translate) (?:this|that) ${UNIT}(?: (?:in)?to ([a-z]+))?$`)))){
    const verb=m[1],unit=m[2];if(m[3]&&(verb!=='translate'||!LANG.test(m[3])))return null;
    const op=verb==='copy'?'copy':verb==='define'||verb==='look up'&&unit==='word'?'define':verb==='translate'?'translate':/^(?:search|google|look up)/.test(verb)?'search':/^summ/.test(verb)?'summarize':unit==='word'?'define':'explain';
    if(op==='define'&&unit!=='word')return null;
    return {type:'help',topic:'point-words',op,unit,...(m[3]?{to:m[3][0].toUpperCase()+m[3].slice(1)}:{})};
  }
  if(/^what (?:does|is) (?:this|that) word(?: mean)?$|^what(?:'s| is) the meaning of (?:this|that) word$/.test(s))return {type:'help',topic:'point-words',op:'define',unit:'word'};
  if((m=s.match(new RegExp(`^(?:add|save|put|write) (?:this|that) ${UNIT} (?:to|in|into) (?:my )?notes$|^(?:note|note down|make a note of) (?:this|that) ${UNIT}$`))))return {type:'help',topic:'point-words',op:'note',unit:m[1]||m[2]};
  if(/^(?:spell|how do (?:you|i) spell) (?:this|that) word$/.test(s))return {type:'help',topic:'point-words',op:'spell',unit:'word'};
  if((m=s.match(/^(?:count the words in|how many words are in|how long is) (?:this|that) (line|sentence|paragraph)$/)))return {type:'help',topic:'point-words',op:'count',unit:m[1]};
  // The same for text that is already selected (CAT-A612): "translate the selection to Greek", "explain what I selected".
  const SEL="(?:(?:the|my|this) (?:selection|(?:selected|highlighted|marked) (?:text|words?|part|bit|sentences?|paragraphs?|lines?))|what(?:'s| is| i(?:'ve| have)?) (?:selected|highlighted|marked))";
  if((m=s.match(new RegExp(`^(define|look up|search|search for|google|explain|summari[sz]e|translate|spell|e-?mail) ${SEL}(?: (?:in)?to ([a-z]+))?$`)))&&(!m[2]||m[1]==='translate'&&LANG.test(m[2]))){
    const op=/^(?:look|search|google)/.test(m[1])?'search':/^summ/.test(m[1])?'summarize':/^e-?mail/.test(m[1])?'mail-text':m[1];
    return {type:'help',topic:'point-words',op,unit:'selection',...(m[2]?{to:m[2][0].toUpperCase()+m[2].slice(1)}:{})};
  }
  if(new RegExp(`^(?:add|save|put|write) ${SEL} (?:to|in|into) (?:my )?notes$|^(?:note|note down|make a note of) ${SEL}$`).test(s))return {type:'help',topic:'point-words',op:'note',unit:'selection'};
  if(/^select (?:this|that) word$/.test(s))return {type:'click',name:'the pointer',at:'pointer',how:'double'};
  return null;
}
const bare=w=>w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,'').replace(/['’]s$/,'');
const boxOf=words=>{const x=Math.min(...words.map(w=>w.x)),y=Math.min(...words.map(w=>w.y));return {x,y,width:Math.max(...words.map(w=>w.x+w.width))-x,height:Math.max(...words.map(w=>w.y+w.height))-y};};
// The words at a point of the picture: {text, box}, or null when the point is not on or right beside any words.
function wordsAt(lines,p,unit){
  const rows=joinRows(lines).map(l=>({words:(l.words||[]).filter(w=>w.text&&w.width>0&&w.height>0)})).filter(r=>r.words.length).map(r=>({...r,box:boxOf(r.words)}));
  let best=null;
  rows.forEach((row,r)=>row.words.forEach((w,i)=>{
    const dx=Math.max(w.x-p.x,0,p.x-w.x-w.width),dy=Math.max(row.box.y-p.y,0,p.y-row.box.y-row.box.height),far=Math.hypot(dx,dy);
    if(far<=row.box.height*.8&&(!best||far<best.far))best={r,i,far};}));
  if(!best)return null;
  const row=rows[best.r],join=words=>words.map(w=>w.text).join(' '),whole=(words,k)=>({text:join(words),at:k?join(words.slice(0,k)).length+1:0,box:boxOf(words),first:boxOf(words.slice(0,1)),last:boxOf(words.slice(-1))});
  if(unit==='word'){const w=row.words[best.i],text=bare(w.text);return text?{text,box:boxOf([w]),first:boxOf([w]),last:boxOf([w])}:null;}
  if(unit==='line')return whole(row.words,best.i);
  // A paragraph: the lines above and below that stand as close and as tall as this one, over the same column.
  const follows=(a,b)=>{const gap=b.box.y-a.box.y-a.box.height,h=Math.max(a.box.height,b.box.height),over=Math.min(a.box.x+a.box.width,b.box.x+b.box.width)-Math.max(a.box.x,b.box.x);
    return gap<h*.9&&gap>-h*.5&&over>Math.min(a.box.width,b.box.width)*.5&&Math.min(a.box.height,b.box.height)>h*.6;};
  const order=rows.map((x,i)=>({...x,i})).sort((a,b)=>a.box.y-b.box.y),at=order.findIndex(x=>x.i===best.r),block=[order[at]];
  for(let k=at-1,top=order[at];k>=0;k--)if(follows(order[k],top)){block.unshift(order[k]);top=order[k];}else if(top.box.y-order[k].box.y>top.box.height*4)break;
  for(let k=at+1,low=order[at];k<order.length;k++)if(follows(low,order[k])){block.push(order[k]);low=order[k];}else if(order[k].box.y-low.box.y>low.box.height*4)break;
  const words=block.flatMap(b=>b.words.map((w,i)=>({...w,hit:b.i===best.r&&i===best.i})));
  const hit=words.findIndex(w=>w.hit);if(unit==='paragraph')return whole(words,hit);
  const ends=w=>/[.!?…]["”’)]*$/.test(w.text)&&!/^(?:mr|mrs|ms|dr|st|vs|e\.g|i\.e|etc|no)\.$/i.test(w.text);
  let from=hit,to=hit;while(from>0&&!ends(words[from-1]))from--;while(to<words.length-1&&!ends(words[to]))to++;
  return whole(words.slice(from,to+1),hit-from);
}
// The word at a place in a text the app itself gave.
function wordIn(text,at){
  let from=at,to=at;while(from>0&&/\S/.test(text[from-1]))from--;while(to<text.length&&/\S/.test(text[to]))to++;
  return bare(text.slice(from,to))||null;
}
// What to do with the words. Only copy and define stay fully decided here; the rest becomes an ordinary request.
function requestFor(op,unit,text,to){
  const words=text.replace(/\s+/g,' ').trim().slice(0,3000);
  if(op==='define')return {type:'define',word:words.toLowerCase()};
  if(op==='note')return {type:'note',text:words};
  if(op==='spell')return {type:'help',topic:'note-answer',message:`${words}: ${[...words.toUpperCase()].join(' ')}`};
  if(op==='count'){const n=words.split(' ').filter(w=>/[\p{L}\p{N}]/u.test(w)).length;return {type:'help',topic:'note-answer',message:`This ${unit} has ${n} word${n===1?'':'s'} and ${[...words].length} characters.`};}
  if(op==='search')return {type:'search',query:words.slice(0,200)};
  const ask=op==='translate'?`Translate this ${unit} into ${to||'English'}. Give only the translation${unit==='word'?' and, if it has more than one meaning, the two most common':''}.`
    :op==='summarize'?`Summarize this ${unit} in one or two short sentences.`:`Explain this ${unit} in plain words, in two or three short sentences.`;
  return {type:'ai',text:`${ask}\n"""${words}"""`,fromPointer:true};
}
module.exports={parsePointWords,wordsAt,wordIn,requestFor};
