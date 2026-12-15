'use strict';
const {ipcRenderer}=require('electron');
window.addEventListener('DOMContentLoaded',()=>{
  const flags=new URLSearchParams(location.search);
  for(const name of ['opaque','still'])document.body.classList.toggle(name,flags.get(name)==='true');
  const bars=document.querySelectorAll('i');
  let release;
  const trail=[0,0,0,0,0];
  ipcRenderer.on('cursor:level',(_,value)=>{
    const strength=Math.sqrt(Math.max(0,Math.min(1,Number(value)||0)));
    trail.pop();trail.unshift(strength);
    bars.forEach((bar,i)=>bar.style.transform='scaleY('+(1+[2,4,5,4,2][i]*trail[i])+')');
    clearTimeout(release);
    release=setTimeout(()=>{
      trail.fill(0);
      bars.forEach(bar=>bar.style.transform='scaleY(1)');
    },380);
  });
});
