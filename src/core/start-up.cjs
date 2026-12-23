'use strict';
// "Start with Windows" (CAT-A400), and the start of the rules "When I start my PC, …". One entry in the person's own
// start-up list, the same one Task Manager shows. Started that way, Talby stays out of the way: no window, only ready.
const FLAG='--at-login',NAME='Talby';
const fold=v=>String(v||'').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();
const LEAD=/^(?:(?:hey |ok |okay )?talby[,:]? )?(?:(?:can|could|would) you )?(?:please )?/,END=/(?:,? (?:please|thanks|thank you|automatically|by yourself|every time|every day))*[.!?]*$/;
const PC='(?:windows|(?:my |the |this )?(?:pc|computer|laptop))',YOU='(?:talby|yourself|you)',RUN='(?:start|open|launch|run|load)',ON='(?:starts?|boots?|turns on|is turned on|opens|logs in|wakes up|starts up|boots up)';
const WITH=`(?:(?:together |along )?with ${PC}|(?:at|on) (?:start-?up|boot|log ?in|sign ?in)|(?:when(?:ever)?|every time|each time|as soon as) (?:${PC} ${ON}|i (?:start|turn on|switch on|boot|log ?in(?:to)?|sign ?in(?:to)?)(?: ${PC})?|i turn ${PC} on))`;
const YES=new RegExp(`^(?:always )?${RUN}(?: up)?(?: ${YOU})?(?: up)? ${WITH}$|^(?:turn on|enable) (?:auto-?start|start with windows|start-?up)$|^add (?:talby|yourself) to (?:my |the )?(?:start-?up(?: apps| programs| list)?|windows start-?up)$|^be (?:there|ready|here) ${WITH}$`);
const NO=new RegExp(`^(?:don'?t|do not|never|stop) ${RUN}(?:ing|ning)?(?: up)?(?: ${YOU})?(?: up)? ${WITH}$|^(?:stop) (?:starting|opening|launching|running|loading)(?: up)?(?: ${YOU})? ${WITH}$|^(?:turn off|disable) (?:auto-?start|start with windows|start-?up)$|^remove (?:talby|yourself) from (?:my |the )?(?:start-?up(?: apps| programs| list)?|windows start-?up)$`);
const ASK=new RegExp(`^(?:do|will|does) (?:you|talby) ${RUN}(?: up)? ${WITH}$|^(?:are you|is talby) in (?:my |the )?start-?up(?: apps| list| programs)?$`);
function parseStartUp(text){
  const s=fold(text).replace(LEAD,'').replace(END,'').replace(/ (?:automatically|by (?:yourself|itself))(?= )/,'');if(!s||s.length>90)return null;
  const op=NO.test(s)?'off':YES.test(s)?'on':ASK.test(s)?'ask':null;return op?{type:'help',topic:'start-up',op}:null;
}
// app: Electron's. A portable copy unpacks itself somewhere new each time, so its own file is what must be started.
function loginItem(app,{exe=process.env.PORTABLE_EXECUTABLE_FILE||process.execPath,name=NAME}={}){
  // Electron's own "openAtLogin" only knows an entry under its default name, so ours is found in the list.
  const args=[FLAG],read=()=>{const mine=(app.getLoginItemSettings({path:exe,args}).launchItems||[]).find(i=>i.name===name);return {on:!!mine,blocked:!!mine&&mine.enabled===false};};
  return {read,set(on){app.setLoginItemSettings({openAtLogin:on,enabled:on,path:exe,args,name});const now=read();return on?now.on&&!now.blocked:!now.on;}};
}
function startUpMessage(op,item){
  const s=item.read(),on=s.on&&!s.blocked;
  if(op==='ask')return on?'Yes. I start with Windows, quietly, so I’m ready when you are.':s.blocked?'No. I’m on the list, but switched off in Task Manager. Say “Start with Windows” to switch me back on.':'No. Say “Start with Windows” and I’ll be ready every time your PC starts.';
  if(op==='on'?on:!s.on)return op==='on'?'I already start with Windows.':'I don’t start with Windows, so there’s nothing to turn off.';
  if(!item.set(op==='on'))throw Object.assign(new Error('Windows didn’t save that. Open Settings, then Apps, then Startup, and switch Talby there.'),{notStarted:true});
  return op==='on'?'From now on I start with Windows. No window opens: I’m just there when you need me. Say “Don’t start with Windows” to stop.':'I won’t start with Windows any more. Open me yourself when you want me.';
}
const atLogin=argv=>Array.isArray(argv)&&argv.includes(FLAG);
module.exports={parseStartUp,loginItem,startUpMessage,atLogin,FLAG,NAME};
