'use strict';
const {processesFor}=require('./window-control.cjs');

// Opening a program can succeed while a different window still has focus.
// The native key/type operation rechecks the supplied target at dispatch.
async function verifyFocus(app,target,host,signal){
  const {processes,label,guess}=processesFor(app);
  const matches=w=>processes.includes(String(w?.app||'').toLowerCase().replace(/\.exe$/,''));
  const stop=()=>{throw Object.assign(new Error('Select the intended '+label+' window first. No keys were sent.'),{notStarted:true});};
  if(guess||!target?.handle||!target.pid||!matches(target))stop();
  const {windows=[]}=await host.call({action:'apps'},{signal,timeout:3000});
  const candidates=windows.filter(matches);
  if(candidates.length!==1||candidates[0].handle!==target.handle||candidates[0].pid!==target.pid)stop();
}
module.exports={verifyFocus};
