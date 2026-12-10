'use strict';
// Live words in the pill. Each update is compared with what is on screen: unchanged words stay put (no
// flicker), a corrected word cross-fades in place, new words fade in at the end. Words Talby may still
// revise are lighter until two previews agree on them. Also draws the "understood" chip and the
// "about to act" ring. All updates are DOM-diffed so a preview several times a second costs well under
// a millisecond of script.
(function(root){
  const GLYPHS={timer:'⏱',alarm:'⏰',open:'↗',answer:'=',weather:'☁',media:'▶',search:'⌕',capture:'⧉',window:'▢',list:'✓',calendar:'▦',system:'⚙'};
  const key=word=>String(word).toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,'');
  // Pure: what to do with each word position. Exported for tests.
  function diffWords(previous,next){
    const ops=[];let i=0;
    while(i<previous.length&&i<next.length&&previous[i]===next[i]){ops.push({op:'keep',word:next[i]});i++;}
    for(let j=i;j<next.length;j++)ops.push(j<previous.length?(key(previous[j])===key(next[j])?{op:'respell',word:next[j]}:{op:'swap',word:next[j]}):{op:'enter',word:next[j]});
    return {ops,remove:Math.max(0,previous.length-next.length)};
  }
  // Index of the first tentative word, from the number of stable characters at the start of the text.
  function stableWords(words,stableChars){
    let used=0,count=0;
    for(const word of words){const end=used+word.length;if(end>stableChars)break;count++;used=end+1;}
    return count;
  }
  function create({host,words,chip,ring,reduced=()=>false}){
    let shown=[],chipKey='',ringKey='',leaveTimer=null,chipTimer=null;
    function setWords(text,stableChars){
      const next=String(text||'').trim().split(/\s+/).filter(Boolean);
      const {ops,remove}=diffWords(shown,next),spans=[...words.children],calm=reduced();
      for(let r=0;r<remove;r++)spans.pop()?.remove();
      ops.forEach((step,index)=>{
        let span=spans[index];
        if(!span){span=document.createElement('span');words.append(span);}
        if(step.op==='keep')return;
        span.textContent=step.word;
        if(!calm&&(step.op==='enter'||step.op==='swap')){span.classList.remove('enter','swap');void span.offsetWidth;span.classList.add(step.op);}
      });
      const firm=stableWords(next,Number(stableChars)||0);
      [...words.children].forEach((span,index)=>{const tentative=String(index>=firm);if(span.dataset.tentative!==tentative)span.dataset.tentative=tentative;});
      shown=next;
      words.dataset.overflow=String(contentWidth()>words.clientWidth+1);
    }
    function setChip(value){
      const next=value&&typeof value.label==='string'?value.icon+'|'+value.label:'';
      if(next===chipKey)return;
      const had=!!chipKey;chipKey=next;
      if(!next){chip.hidden=true;chip.replaceChildren();chip.removeAttribute('data-done');return;}
      const glyph=document.createElement('span');glyph.className='chip-glyph';glyph.setAttribute('aria-hidden','true');glyph.textContent=GLYPHS[value.icon]||'•';
      const label=document.createElement('span');label.className='chip-text';label.textContent=value.label;
      chip.replaceChildren(glyph,label);chip.hidden=false;chip.title=value.label;
      if(had&&!reduced()){chip.classList.remove('changed');void chip.offsetWidth;chip.classList.add('changed');}
    }
    function setRing(pause){
      const next=pause&&Number.isFinite(pause.remaining)?pause.at+':'+pause.remaining:'';
      if(next===ringKey)return;ringKey=next;
      if(!next){ring.dataset.running='false';ring.hidden=true;return;}
      // Restart from empty, then fill over the seconds left (less the time the message took to arrive).
      const left=Math.max(.05,pause.remaining-Math.max(0,(Date.now()-pause.at)/1000));
      ring.hidden=false;ring.dataset.running='false';ring.style.setProperty('--ring-seconds',left.toFixed(2)+'s');
      void ring.getBoundingClientRect();ring.dataset.running='true';
    }
    function update(live){
      if(live&&typeof live.text==='string'&&live.text.trim()){
        clearTimeout(leaveTimer);leaveTimer=null;if(chipTimer){clearTimeout(chipTimer);chipTimer=null;setChip(null);}
        host.classList.remove('leaving');host.hidden=false;
        setWords(live.text,live.stable);setChip(live.chip);setRing(live.pause);return true;
      }
      setRing(null);
      if(host.hidden||!shown.length||leaveTimer)return false;
      // The spoken words lift away while the result takes their place; the chip turns into a tick.
      // The chip stays a moment longer as a tick, so the person sees what was done.
      if(chipKey){chip.dataset.done='true';const glyph=chip.querySelector('.chip-glyph');if(glyph)glyph.textContent='✓';clearTimeout(chipTimer);chipTimer=setTimeout(()=>{chipTimer=null;setChip(null);},reduced()?1200:900);}
      if(reduced()){clearWords();return false;}
      host.classList.add('leaving');leaveTimer=setTimeout(clearWords,260);
      return false;
    }
    function clearWords(){leaveTimer=null;host.classList.remove('leaving');host.hidden=true;words.replaceChildren();shown=[];}
    function clear(){clearTimeout(leaveTimer);clearTimeout(chipTimer);chipTimer=null;clearWords();setChip(null);}
    // Words overflow to the left (newest stay in view), which scrollWidth does not count: measure the run itself.
    function contentWidth(){const first=words.firstElementChild,last=words.lastElementChild;return first?last.getBoundingClientRect().right-first.getBoundingClientRect().left:0;}
    function width(){return Math.ceil(contentWidth());}
    return {update,clear,width,inspect:()=>({words:shown.slice(),chip:chipKey,ring:ringKey})};
  }
  const api={create,diffWords,stableWords,GLYPHS};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.TalbyLive=api;
})(typeof window==='object'?window:globalThis);
