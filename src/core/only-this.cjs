'use strict';
// "Only show Word", "Close everything except Chrome", "Help me focus on Excel", then "Bring them back" (CAT-A441).
// Signature: a clear screen that costs nothing. The other windows are put away, never closed, so no unsaved work is at
// risk even when the person said "close"; and "Bring them back" returns exactly those, in the order they were, and not
// the ones that were already put away. Only window handles are remembered, until the next time or until Talby closes.
const GROUP='(?:everything|every ?thing|all|all (?:of )?(?:my |the )?(?:open )?(?:windows|apps|programs|applications)|every (?:window|app|program))';
const BUT='(?:except(?: for)?|but|besides|apart from|other than|save for)',PUT='(?:close|quit|exit|minimi[sz]e|hide|kill|put away|clear|get rid of)';
const REST="(?:(?:all )?(?:the |my )?(?:other|remaining) (?:open )?(?:windows|apps|programs|applications)|every other (?:window|app|program)|everything else|all the others|(?:all )?the (?:others|rest)(?: of (?:the |my )?(?:windows|apps))?)";
const EXCEPT=new RegExp(`^${PUT} (?:down )?${GROUP} ${BUT} (.{1,60})$`),OTHERS=new RegExp(`^${PUT} ${REST}$`);
const ONLY=/^(?:(?:only|just) (?:show|keep|leave)(?: me)?|(?:show|keep|leave)(?: me)? (?:only|just|nothing but)) (.{1,60}?)(?: (?:open|on (?:the |my )?screen|visible))?$|^(?:help me|let me|i (?:want|need) to|i'd like to) (?:focus|concentrate) on (.{1,60})$/;
const BACK=/^(?:bring|get|put) (?:back )?(?:them|they|(?:all )?(?:the |my )?(?:other |others|rest of (?:the |my )?)?(?:windows|apps)|the others|everything|all of them|the rest)(?: all)?(?: back)?(?: up| again)?$|^(?:show|restore|reopen|unhide|unminimi[sz]e) (?:me )?(?:them|all (?:the |my )?(?:windows|apps)|(?:the |my )(?:other )?(?:windows|apps)|the others|everything|the rest)(?: all)?(?: again| back)?$/;
const THIS=/^(?:this|it|that|(?:this|that|the current|my current|the active) (?:one|window|app|program)|what i'?m (?:using|working on|doing|in))$/;
const names=s=>s.split(/\s*(?:,|\band\b|&|\+)\s*/).map(x=>x.replace(/^(?:the|my) /,'').replace(/ (?:app|application|window|windows)$/,'').trim()).filter(Boolean);
function parseOnly(s,processesFor){
  s=String(s||'').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').replace(/[.!?;]+$/,'').trim();
  if(OTHERS.test(s))return {type:'window',op:'only',target:'current'};
  if(BACK.test(s)&&/\b(?:back|again)\b|^(?:restore|unhide|unminimi[sz]e)/.test(s))return {type:'window',op:'return'};
  const sure=EXCEPT.exec(s)?.[1],m=!sure&&ONLY.exec(s),what=(sure||m?.[1]||m?.[2]||'').trim();
  if(!what)return null;
  if(THIS.test(what))return {type:'window',op:'only',target:'current'};
  const list=names(what);
  // "Just show me the news" is not about windows: without "everything except", every name must be an app Talby knows.
  if(!list.length||list.length>4||!sure&&list.some(n=>processesFor(n).guess))return null;
  return {type:'window',op:'only',app:list.join(' and ')};
}
const say=list=>list.length<2?list.join(''):list.slice(0,-1).join(', ')+' and '+list.at(-1);
const evidence=state=>({state,method:'win32-window-state'});
let away=[];
async function runOnly(a,{host,remembered,signal,talbyPid,tools:{processesFor,labelFor,tucked}}){
  const {windows=[]}=await host.call({action:'apps'},{signal}),mine=windows.filter(w=>w&&w.handle&&w.pid!==talbyPid);
  let keep,label;
  if(a.target==='current'){
    const now=typeof remembered==='function'?await remembered():remembered,found=now&&mine.find(w=>w.handle===now.handle&&w.pid===now.pid);
    if(!found)throw Object.assign(new Error('I’m not sure which window to keep. Name it, for example “Only show Chrome”.'),{notStarted:true,code:'clarify'});
    keep=[found];label=labelFor(found.app);
  }else{
    keep=[];const said=[];
    for(const name of names(a.app)){
      const want=processesFor(name),hits=mine.filter(w=>want.processes.map(p=>p.toLowerCase()).includes(String(w.app).toLowerCase()));
      // Nothing is put away for an app that isn't there.
      if(!hits.length)throw Object.assign(new Error(`${want.label} isn’t open, so I left your windows as they are.${want.guess?'':` Say “Open ${want.label}” to start it.`}`),{notStarted:true,code:'not_running'});
      keep.push(...hits);said.push(want.label);
    }
    label=say(said);
  }
  const act=(op,w)=>host.call({action:'window',op,target:{handle:w.handle,pid:w.pid},talbyPid},{signal});
  const others=mine.filter(w=>!keep.includes(w)&&!tucked(w)),put=[],stayed=[];
  // The front window goes last, so the screen clears from the back and nothing flashes past.
  for(const w of [...others].reverse()){
    try{const got=await act('minimize',w);(got?.verified?put:stayed).push(w);}catch(error){if(signal?.aborted){away=put.map(({handle,pid})=>({handle,pid}));throw error;}stayed.push(w);}
  }
  const front=keep[0];try{await act('focus',front);}catch(error){if(signal?.aborted)throw error;}
  if(put.length)away=put.map(({handle,pid})=>({handle,pid}));
  const count=n=>n===1?'one other window':`${n} other windows`,held=stayed.length?` ${say([...new Set(stayed.map(w=>labelFor(w.app)))])} didn’t move; it may be waiting for an answer.`:'';
  if(!put.length&&!stayed.length)return {message:`Only ${label} is on your screen already.`,kind:'window',evidence:evidence('verified')};
  if(!put.length)return {message:`I couldn’t put the other windows away.${held}`,kind:'window',evidence:evidence('handoff')};
  return {message:`Just ${label} now. I put ${count(put.length)} away and closed nothing, so your work is safe.${held} Say “Bring them back” when you’re done.`,kind:'window',evidence:evidence('verified'),undo:{type:'window',op:'return'}};
}
async function runReturn({host,signal,talbyPid,tools:{tucked}}){
  const {windows=[]}=await host.call({action:'apps'},{signal}),mine=windows.filter(w=>w&&w.handle&&w.pid!==talbyPid);
  const same=v=>mine.find(w=>w.handle===v.handle&&w.pid===v.pid);
  // After "Show the desktop" there is no list: then every window that is put away comes back, the front one last.
  const list=away.length?away.map(same).filter(Boolean):mine.filter(tucked).reverse(),gone=away.length-list.length;let back=0;
  if(!list.length){away=[];return {message:gone>0?'Those windows have been closed since.':'All your windows are already out.',kind:'window',evidence:evidence('verified')};}
  for(const w of list)try{if((await host.call({action:'window',op:'restore',target:{handle:w.handle,pid:w.pid},talbyPid},{signal}))?.verified)back++;}catch(error){if(signal?.aborted)throw error;}
  away=[];
  if(!back)return {message:'Windows didn’t bring them back. Click them in the taskbar.',kind:'window',evidence:evidence('handoff')};
  return {message:`${back===1?'Your window is back.':back===list.length?`${back===2?'Both':`All ${back}`} windows are back.`:`${back} of ${list.length} windows are back; the others are in the taskbar.`}${gone>0?` ${gone===1?'One was':`${gone} were`} closed since.`:''}`,kind:'window',evidence:evidence('verified')};
}
module.exports={parseOnly,runOnly,runReturn,forget:()=>{away=[];}};
