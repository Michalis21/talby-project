'use strict';
// Search (Ctrl+K). One box for everything Talby can do, open, change or remember, ranked on this PC as you type.
// Its own move: whatever is selected shows the words that do the same thing by voice, so each search is the last one.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.TalbyFinder=api;})(typeof globalThis==='object'?globalThis:this,()=>{
  const fold=text=>String(text||'').normalize('NFD').replace(/\p{M}/gu,'').replace(/[’']/g,'').toLowerCase().replace(/[^\p{L}\p{N}+#.%]+/gu,' ').trim();
  // Words people wrap around what they mean. "how do i make the text bigger" is about "text" and "bigger".
  const FILLER=new Set('a an the to my me i im is are do does can you how please for of on in with and it its this that want make change set turn get some so too very where whats what doesnt dont wont cant isnt not by'.split(' '));
  // One slip (a letter wrong, missing, extra or swapped) is forgiven from four letters up.
  function oneSlip(a,b){
    if(Math.abs(a.length-b.length)>1)return false;
    let i=0;while(i<a.length&&a[i]===b[i])i++;
    if(a.length===b.length)return a.slice(i+1)===b.slice(i+1)||a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2);
    return a.length>b.length?a.slice(i+1)===b.slice(i):a.slice(i)===b.slice(i+1);
  }
  function prepare(entry){return Object.assign(entry,{_label:fold(entry.label),_names:fold(entry.label).split(' '),_words:fold((entry.words||'')+' '+(entry.say||'')).split(' '),_hints:fold(entry.words||'').split(' ')});}
  function wordScore(token,entry){
    if(entry._names.includes(token))return 10;
    if(entry._names.some(word=>word.startsWith(token)))return 8;
    if(entry._words.includes(token))return 6;
    if(entry._words.some(word=>word.startsWith(token)))return 4;
    if(token.length>3&&entry._names.some(word=>oneSlip(token,word)||word.length>token.length&&oneSlip(token,word.slice(0,token.length))))return 3;
    if(token.length>3&&entry._hints.some(word=>oneSlip(token,word)))return 2;
    return 0;
  }
  function score(query,entry){
    if(!entry._label)prepare(entry);
    if(entry._label===query)return 100;
    const all=query.split(' '),tokens=all.filter(word=>!FILLER.has(word));
    if(!tokens.length)return entry._label.startsWith(query)?20:0;
    let sum=0;
    for(const token of tokens){const one=wordScore(token,entry);if(!one)return 0;sum+=one;}
    return sum/tokens.length+(entry._label.startsWith(query)?20:0)+(entry.boost||0);
  }
  function rank(text,entries,limit=5){
    const query=fold(text);if(!query)return [];
    return entries.map((entry,index)=>({entry,index,score:score(query,entry)})).filter(hit=>hit.score>0)
      .sort((a,b)=>b.score-a.score||a.index-b.index).slice(0,limit).map(hit=>hit.entry);
  }
  // Which letters matched, so the eye lands on why a row is here.
  function marks(label,text){
    const tokens=fold(text).split(' ').filter(word=>word&&!FILLER.has(word)),parts=[];
    for(const piece of String(label).split(/(\s+)/)){
      const low=fold(piece),hit=tokens.filter(token=>low.startsWith(token)).sort((a,b)=>b.length-a.length)[0];
      if(hit&&low.length===piece.length)parts.push([piece.slice(0,hit.length),true],[piece.slice(hit.length),false]);
      else parts.push([piece,false]);
    }
    return parts.filter(([piece])=>piece);
  }
  return {fold,rank,marks,score,prepare};
});
