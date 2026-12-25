// Panels grow out of whatever was pressed, the way they do on Apple devices: remember the press, then
// set each opening dialog's origin to it. Keyboard and voice openings keep the centre.
(function(){
  'use strict';
  let press=null;
  addEventListener('pointerdown',event=>{press={x:event.clientX,y:event.clientY,at:Date.now()};},true);
  new MutationObserver(changes=>{
    for(const {target} of changes){
      if(target.tagName!=='DIALOG'||!target.open)continue;
      if(!press||Date.now()-press.at>600){target.style.removeProperty('--ox');target.style.removeProperty('--oy');continue;}
      const box=target.getBoundingClientRect();
      target.style.setProperty('--ox',press.x-box.left+'px');target.style.setProperty('--oy',press.y-box.top+'px');
    }
  }).observe(document.documentElement,{subtree:true,attributes:true,attributeFilter:['open']});
})();
