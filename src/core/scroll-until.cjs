'use strict';
// "Scroll until you see pricing" (CAT-A328): Talby reads the window, scrolls and reads again until the words are there, then marks them.
// Every picture is read on this PC and deleted at once. Nothing is clicked, and it stops when the window changes, the page ends or you say stop.
const {findWords}=require('./click-by-sight.cjs');
const STEP=5,LOOKS=40,LIMIT_MS=25000;
function parseScrollUntil(s){
  const m=s.match(/^(?:keep )?scroll(?:ing)?(?: (up|down))? (?:until|till) (?:you |i |we )?(?:can )?(?:see|find|reach|get to|spot|hit) (?:the (?:words? |part (?:about |on )|section (?:about |on |called )|heading )?)?["“]?(.{2,60}?)["”]?$/)
    ||s.match(/^scroll(?: (up|down))? to (?:where it says |the (?:words? |part (?:about |on )|section (?:about |on |called )|heading )?)?["“]?(.{2,60}?)["”]?$/);
  if(!m||/^(?:top|bottom|start|beginning|end|left|right|middle|next|previous|last|first|page \d+|\d+)\b/.test(m[2])||/^(?:it|that|this|here|there|me)$/.test(m[2]))return null;
  return {type:'numbers',op:'seek',query:m[2].replace(/ (?:section|part|heading)$/,''),...(m[1]==='up'?{way:'up'}:{})};
}
const lineOf=l=>(l.words||[]).map(w=>w.text).join(' ')+'@'+Math.round((l.words?.[0]?.y||0)/8);
// The page has ended when a scroll leaves the same lines in the same places. A blinking cursor or a clock may change one of them.
function sameView(a,b){
  if(!a||!b||!a.length||!b.length)return false;
  const seen=new Set(a.map(lineOf)),kept=b.filter(l=>seen.has(lineOf(l))).length;
  return kept>=Math.max(a.length,b.length)*.85;
}
// deps: read(window)->{width,height,lines}, scroll(way,amount)->'wheel'|'arrows', page(way), front()->window, same(window)->bool
async function scrollUntil(query,{way='down',front,read,scroll,page,same,talbyPid,wait=ms=>new Promise(r=>setTimeout(r,ms)),now=Date.now,signal,onLook=()=>{}}){
  const window=await front();
  if(window.pid===talbyPid)throw Object.assign(new Error('Click into the page you want first, then say it by voice.'),{notStarted:true});
  const began=now();let last=null,still=0,byKeys=false,scrolls=0;
  for(let look=1;look<=LOOKS&&now()-began<LIMIT_MS;look++){
    signal?.throwIfAborted();
    let view=await read(window),hits=findWords(view.lines,query);
    onLook(look,view);
    if(hits.length){
      // The page may still have been gliding: look once more, so the mark lands on the words.
      if(scrolls){await wait(220);const settled=await read(window),again=findWords(settled.lines,query);if(again.length){view=settled;hits=again;}}
      return {found:true,window,hit:hits[0],image:{width:view.width,height:view.height},scrolls,ms:now()-began};
    }
    still=sameView(last,view.lines)?still+1:0;last=view.lines;
    if(still>=2)return {found:false,ended:true,window,scrolls,ms:now()-began};
    signal?.throwIfAborted();
    if(!await same(window))return {found:false,left:true,window,scrolls,ms:now()-began};
    // With the mouse elsewhere the arrow keys do the scrolling; they first walk the cursor through the page, so whole pages are quicker.
    if(byKeys)await page(way);else byKeys=await scroll(way,STEP)==='arrows';
    scrolls++;await wait(120);
  }
  return {found:false,window,scrolls,ms:now()-began};
}
function seekReply(result,query,way,app){
  if(result.found)return result.scrolls?`Here’s “${result.hit.text}” in ${app}.`:`“${result.hit.text}” is already on the screen in ${app}, marked now.`;
  if(result.left)return `I stopped looking for “${query}” because another window came to the front.`;
  if(result.ended)return `I read ${app} to the ${way==='up'?'top':'end'} and didn’t see “${query}”.${way==='up'?'':` Say “scroll up until you see ${query}” to look above.`}`;
  return `I haven’t found “${query}” yet after ${result.scrolls} scrolls. Say it again to keep going from here.`;
}
module.exports={parseScrollUntil,scrollUntil,seekReply,sameView};
