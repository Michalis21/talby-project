'use strict';
// One native window, one visible backplate. Text never scales with the shape.
(()=>{
  function create({element,surface,mascot,content,requestView,zoom,reduced,onSettled}){
    const tokens=getComputedStyle(element);
    const opening=parseFloat(tokens.getPropertyValue('--talby-motion-open'))||220,closing=parseFloat(tokens.getPropertyValue('--talby-motion-close'))||180;
    const reveal=parseFloat(tokens.getPropertyValue('--talby-motion-content'))||140,easing=tokens.getPropertyValue('--talby-ease').trim()||'ease-out';
    // The initial host viewport may include unused transparent space. Only retain
    // space for a previous pill once we have actually requested one.
    let epoch=0,disposed=false,pending=false,animations=[],anchor=null,key='',canvas={width:0,height:0};
    const pose=()=>{const shape=surface.getBoundingClientRect(),icon=mascot.getBoundingClientRect();return {width:shape.width,height:shape.height,radius:parseFloat(getComputedStyle(surface).borderRadius)||16,mascotX:(icon.left+icon.right)/2-innerWidth/2};};
    const stop=()=>{for(const animation of animations)animation.cancel();animations=[];};
    function capture(){if(!disposed)anchor=pose();}
    async function move(target){
      if(disposed)return;const nextKey=JSON.stringify(target);if(nextKey===key){anchor=null;return;}key=nextKey;
      const turn=++epoch,from=anchor||pose();anchor=null;pending=true;
      // Freeze the visible shape before reserving a larger transparent canvas.
      // On contraction that canvas stays large until the visible shape settles.
      stop();surface.style.width=from.width+'px';surface.style.height=from.height+'px';surface.style.borderRadius=from.radius+'px';
      const reserve={mode:target.mode,width:Math.max(canvas.width,target.width),height:Math.max(canvas.height,target.height)};
      canvas={width:reserve.width,height:reserve.height};
      try{
        const layout=await requestView(reserve);if(disposed||turn!==epoch)return;
        const bounds=layout?.bounds||reserve;canvas={width:bounds.width,height:bounds.height};
        const factor=zoom();element.style.width=Math.max(1,Math.min(target.width,bounds.width)/factor-24)+'px';
        const to=element.getBoundingClientRect(),icon=mascot.getBoundingClientRect(),iconX=(icon.left+icon.right)/2-innerWidth/2;
        const radius=parseFloat(getComputedStyle(element).borderRadius)||16;
        surface.style.width=to.width+'px';surface.style.height=to.height+'px';surface.style.borderRadius=radius+'px';
        const changed=Math.abs(from.width-to.width)>.5||Math.abs(from.height-to.height)>.5;
        if(changed&&from.width>0&&from.height>0&&to.width>0&&to.height>0&&!reduced()&&!document.hidden&&typeof surface.animate==='function'){
          const duration=to.width>=from.width?opening:closing;
          // The native canvas reserves its final size once. Animate only the
          // painted backplate and mascot while the text stays at full scale.
          animations=[
            surface.animate([{transform:`translateX(-50%) scale(${from.width/to.width},${from.height/to.height})`},{transform:'translateX(-50%) scale(1,1)'}],{duration,easing}),
            mascot.animate([{transform:'translateX('+(from.mascotX-iconX)+'px)'},{transform:'translateX(0)'}],{duration,easing}),
            content.animate([{opacity:.62},{opacity:1}],{duration:reveal,easing:'ease-out'})
          ];
          await Promise.allSettled(animations.map(animation=>animation.finished));
        }
        if(disposed||turn!==epoch)return;stop();
        if(canvas.width!==Math.min(target.width,canvas.width)||canvas.height!==Math.min(target.height,canvas.height)){
          const settled=await requestView(target);if(disposed||turn!==epoch)return;
          canvas={width:settled?.bounds?.width||target.width,height:settled?.bounds?.height||target.height};
        }
        pending=false;onSettled?.();
      }catch(error){if(turn===epoch){pending=false;key='';}throw error;}
    }
    return Object.freeze({capture,move,busy:()=>pending,reflow(){if(!disposed&&!pending){const rect=element.getBoundingClientRect();surface.style.width=rect.width+'px';surface.style.height=rect.height+'px';}},finish(){for(const animation of animations){try{animation.finish();}catch{}}},dispose(){disposed=true;epoch++;pending=false;stop();}});
  }
  window.TalbyPillMorph=Object.freeze({create});
})();
