'use strict';
// Show the proof (CAT-A542): an answer read from the screen is quoted back from the screen, or marked as unproven.
const plain=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
const figures=s=>(plain(s).match(/\d+(?:[.,:\/]\d+)*/g)||[]);
const terms=s=>(plain(s).match(/\p{L}{4,}/gu)||[]).filter(w=>!/^(?:that|this|there|with|from|your|have|they|them|screen|shows?|says|answer|total|about|which|what)$/.test(w));
// screen: the pieces of text visible there. Returns the piece that backs the answer, or null.
function proofOf(answer,screen){
  const pieces=screen.map(x=>String(x||'').replace(/\s+/g,' ').trim()).filter(Boolean),all=new Set(figures(pieces.join(' \n ')));
  const nums=figures(answer),words=terms(answer);
  if(nums.some(n=>!all.has(n)))return null;
  let best=null,top=0;
  for(const piece of pieces){const has=new Set(figures(piece)),low=plain(piece),hits=words.filter(w=>low.includes(w)).length,score=nums.filter(n=>has.has(n)).length*5+hits;
    if(score>top){top=score;best=piece;}}
  if(!best||(!nums.length&&top<1))return null;
  if(best.length>100){const low=best.toLowerCase(),mark=nums[0]||words.find(w=>low.includes(w)),at=Math.max(0,low.indexOf(mark)-45);best=(at?'…':'')+best.slice(at,at+95).trim()+(at+95<best.length?'…':'');}
  return best;
}
const withProof=(answer,screen)=>{const line=proofOf(answer,screen);return `${answer}\n\n${line?`_On screen: “${line}”_`:'_I couldn’t match that to the words on screen, so check it before relying on it._'}`;};
module.exports={proofOf,withProof};
