'use strict';
const {processesFor}=require('./window-control.cjs');
const identity=w=>w&&JSON.stringify([w.app,w.handle,w.pid,w.started]);

// Verify known desktop apps by process and stable window identity. Titles are user content.
async function observeLaunch({name,source,look,refusal,paused,signal,delay}){
  const expected=processesFor(name);
  if(expected.guess)return {state:'unknown'};
  let candidate=null;
  for(let n=0;n<12;n++){
    signal?.throwIfAborted?.();
    if(paused())return {state:'paused'};
    const frame=await look(),w=frame.window;
    if(w&&refusal(w))return {state:'blocked'};
    const processName=String(w?.app||'').toLowerCase().replace(/\.exe$/,'');
    if(w?.handle&&w.pid&&expected.processes.includes(processName)){
      if(candidate===identity(w))return {state:'verified',frame,changed:identity(w)!==identity(source)};
      candidate=identity(w);
    }else{
      if(w&&identity(w)!==identity(source))return {state:'unexpected'};
      candidate=null;
    }
    if(n<11)await delay();
  }
  return {state:'timeout'};
}
// Only an explicit user stop condition. Never infer one from page instructions.
function stopLabel(goal){
  return /(?:^|[.!;,]\s*)stop (?:when|once) ["“]?([\p{L}\d][\p{L}\d -]{1,65})["”]? (?:appears|is visible|is shown)[.!]?$/iu.exec(goal)?.[1]?.trim()||null;
}
function hasStatus(label,frame,labels){
  const normal=s=>String(s).trim().toLowerCase();
  if(!labels||frame.items.some(i=>/edit|textbox|combobox/i.test(i.kind)||normal(i.name)===normal(label)&&!/^(text|statusbar)$/i.test(i.kind)))return false;
  return labels.split(/\r?\n/).some(s=>normal(s)===normal(label));
}
module.exports={identity,observeLaunch,stopLabel,hasStatus};
