'use strict';
// Talby finishes your sentence (CAT-A441): the rest of what you usually say appears in grey
// as you type, from your own requests first. Tab or → takes it. Nothing is sent or stored.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.TalbyGhost=api;})(typeof globalThis==='object'?globalThis:this,()=>{
  const MIN=3;
  function suggest(typed,lines){
    if(typeof typed!=='string'||typed.trim().length<MIN||typed!==typed.trimStart())return '';
    const low=typed.toLowerCase();
    const hit=lines.find(line=>typeof line==='string'&&line.length>typed.length&&line.length<=120&&!line.includes('\n')&&line.toLowerCase().startsWith(low));
    return hit?hit.slice(typed.length):'';
  }
  function attach(input,lines){
    const ghost=document.createElement('span'),typed=document.createElement('span'),rest=document.createElement('span'),key=document.createElement('kbd');
    ghost.className='composer-ghost';ghost.setAttribute('aria-hidden','true');ghost.hidden=true;typed.className='ghost-typed';rest.className='ghost-rest';key.textContent='Tab';
    ghost.append(typed,rest,key);input.after(ghost);
    let tail='';
    function draw(){
      tail=document.activeElement===input&&input.selectionStart===input.value.length?suggest(input.value,lines()):'';
      if(tail){
        typed.textContent=input.value;rest.textContent=tail;
        ghost.style.left=input.offsetLeft+'px';ghost.style.top=input.offsetTop+'px';ghost.style.width=input.offsetWidth+'px';ghost.style.height=input.offsetHeight+'px';
        const look=getComputedStyle(input);
        for(const name of ['paddingLeft','fontFamily','fontSize','fontWeight','letterSpacing','wordSpacing','textRendering','fontKerning','fontFeatureSettings'])ghost.style[name]=look[name];
      }
      // Words longer than the box scroll inside it, where a ghost can't follow.
      ghost.hidden=!tail||input.scrollWidth>input.clientWidth+1;
    }
    input.addEventListener('keydown',event=>{
      if(ghost.hidden||event.isComposing||event.shiftKey||event.ctrlKey||event.altKey||event.metaKey)return;
      if(event.key!=='Tab'&&event.key!=='ArrowRight')return;
      if(input.selectionStart!==input.value.length)return;
      event.preventDefault();input.value+=tail;input.dispatchEvent(new Event('input',{bubbles:true}));
    });
    for(const type of ['input','focus','click','keyup'])input.addEventListener(type,draw);
    input.addEventListener('blur',()=>{ghost.hidden=true;});
    input.form?.addEventListener('submit',()=>{ghost.hidden=true;});
    return {draw};
  }
  return {suggest,attach};
});
