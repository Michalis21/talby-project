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
// How far the page moved between two looks, in picture pixels: the distance most of the shared words agree on.
function shiftOf(a,b){
  const only=lines=>{const at=new Map();for(const w of (lines||[]).flatMap(l=>l.words||[]))if(w.text.length>1)at.set(w.text,at.has(w.text)?null:w.y);return at;},was=only(a),votes=new Map();
  for(const [text,y] of only(b)){const old=was.get(text);if(y===null||old===null||old===undefined)continue;const d=Math.round(Math.abs(old-y)/6);if(d)votes.set(d,(votes.get(d)||0)+1);}
  const best=[...votes].sort((x,y)=>y[1]-x[1])[0];return best&&best[1]>1?best[0]*6:0;
}
// deps: read(window,captured)->{width,height,lines} (captured() is called once the picture is taken), scroll(way,amount)->'wheel'|'arrows',
// page(way), front()->window, same(window)->bool
async function scrollUntil(query,{way='down',front,read,scroll,page,same,talbyPid,wait=ms=>new Promise(r=>setTimeout(r,ms)),now=Date.now,signal,onLook=()=>{}}){
  const window=await front();
  if(window.pid===talbyPid)throw Object.assign(new Error('Click into the page you want first, then say it by voice.'),{notStarted:true});
  const began=now(),back=way==='up'?'down':'up';let last=null,still=0,byKeys=false,amount=STEP,scrolls=0,movedAt=0;
  const move=async direction=>{
    signal?.throwIfAborted();
    // With the mouse elsewhere the arrow keys do the scrolling; they first walk the cursor through the page, so whole pages are quicker.
    if(byKeys)await page(direction);else byKeys=await scroll(direction,amount)==='arrows';
    movedAt=now();
  };
  const settle=async ms=>{const left=ms-(now()-movedAt);if(left>0)await wait(left);};
  const done=(view,hit)=>({found:true,window,hit,image:{width:view.width,height:view.height},scrolls,ms:now()-began});
  for(let look=1;look<=LOOKS&&now()-began<LIMIT_MS;look++){
    signal?.throwIfAborted();
    // While one picture is being read, the page already moves on to the next part. The first look moves nothing: the words may be there already.
    const ahead=look>1;let left=false,going=null;
    const next=async()=>{if(!await same(window)){left=true;return;}await move(way);scrolls++;};
    const view=await read(window,ahead?()=>{going=next();going.catch(()=>{});}:undefined),hits=findWords(view.lines,query);
    if(going)await going;
    onLook(look,view);
    if(left)return {found:false,left:true,window,scrolls,ms:now()-began};
    if(hits.length){
      if(!ahead)return done(view,hits[0]);
      // Step back to the part that was read. A busy PC can hand over a picture that is one step old, so the words may be two steps back;
      // at the very end of a page there was nothing to step back from, so the last try goes forward again.
      for(const directions of [[back],[back],[way,way]]){
        for(const direction of directions)await move(direction);await settle(220);const settled=await read(window),again=findWords(settled.lines,query);
        if(again.length)return done(settled,again[0]);
      }
      return {found:false,passed:true,window,scrolls,ms:now()-began};
    }
    still=sameView(last,view.lines)?still+1:0;
    if(still>=2)return {found:false,ended:true,window,scrolls,ms:now()-began};
    // The first real move shows how far one step goes here; after that each step leaves only a fifth of the window to read twice.
    if(!byKeys&&amount===STEP&&last){const shift=shiftOf(last,view.lines);if(shift>0)amount=Math.max(1,Math.min(20,Math.floor(STEP*view.height*.72/shift)));}
    last=view.lines;
    if(!ahead){await next();if(left)return {found:false,left:true,window,scrolls,ms:now()-began};}
    await settle(120);
  }
  return {found:false,window,scrolls,ms:now()-began};
}
function seekReply(result,query,way,app){
  if(result.found)return result.scrolls?`Here’s “${result.hit.text}” in ${app}.`:`“${result.hit.text}” is already on the screen in ${app}, marked now.`;
  if(result.left)return `I stopped looking for “${query}” because another window came to the front.`;
  if(result.passed)return `I saw “${query}” go by in ${app}, but the page moved before I could mark it. It’s right around here.`;
  if(result.ended)return `I read ${app} to the ${way==='up'?'top':'end'} and didn’t see “${query}”.${way==='up'?'':` Say “scroll up until you see ${query}” to look above.`}`;
  return `I haven’t found “${query}” yet after ${result.scrolls} scrolls. Say it again to keep going from here.`;
}
module.exports={parseScrollUntil,scrollUntil,seekReply,sameView,shiftOf};
