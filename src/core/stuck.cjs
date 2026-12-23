'use strict';
// "Word is frozen", "Is anything stuck?" (CAT-A410). Windows itself knows which window stopped answering, so Talby asks it
// instead of guessing. Signature: it keeps an eye on that app and says so the moment it is back, so nobody has to sit and
// stare at it or end it too early and lose their work.
const {processesFor,labelFor}=require('./window-control.cjs');
const EVERY=2000,PATIENCE=5*60000;
const fold=v=>String(v||'').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();
const LEAD=/^(?:(?:hey |ok |okay )?talby[,:]? )?(?:please )?/,END=/(?:,? (?:please|again|right now|now|help))*[.!?]*$/;
const STUCK="(?:frozen|stuck|hanging|hung|unresponsive|locked up|not (?:responding|answering|reacting|moving)|freezing)",DOES="(?:froze|hangs|hung|has frozen|has crashed|crashed|(?:has )?stopped (?:responding|working|answering|reacting)|won't (?:respond|react|do anything)|isn't (?:responding|answering|reacting|doing anything)|doesn't (?:respond|react|do anything)|(?:has )?locked up)";
const ANY="(?:it|this|that|something|everything|an app|(?:my |the |this )?(?:pc|computer|laptop|app|program|window))";
function parseStuck(text){
  const s=fold(text).replace(LEAD,'').replace(END,'');if(!s||s.length>80)return null;
  if(new RegExp(`^(?:is|are) (?:anything|something|any (?:app|program)s?|an app) (?:${STUCK})$|^(?:which|what) (?:app|program)s? (?:is|are) (?:${STUCK})$|^what(?:'s| is) (?:${STUCK})$|^${ANY}(?:'s| is|'s just| just) (?:just )?(?:${STUCK})$|^${ANY} (?:just )?(?:${DOES})$|^why is ${ANY} (?:${STUCK})$`).test(s))return {type:'help',topic:'stuck',op:'look'};
  if(/^(?:close|quit|end|kill|force (?:close|quit)) (?:the |whatever is |whatever's |what's )?(?:frozen|stuck|hung|unresponsive|not responding)(?: (?:app|program|window|one))?$/.test(s))return {type:'help',topic:'stuck',op:'close'};
  const m=new RegExp(`^(?:why (?:is|has) |is )?(?:my |the )?(.{2,30}?)(?:'s| is| has| are)? (?:just )?(?:${STUCK}|${DOES})$`).exec(s);if(!m)return null;
  const app=processesFor(m[1].replace(/ (?:just|is|has)$/,''));return app.guess?null:{type:'help',topic:'stuck',op:'look',app:m[1].replace(/ (?:just|is|has)$/,'')};
}
const isOf=(w,app)=>app.processes.includes(String(w.app||'').toLowerCase());
const names=list=>[...new Set(list.map(w=>labelFor(w.app)))];
const both=n=>n.length>1?n.slice(0,-1).join(', ')+' and '+n.at(-1):n[0];
// windows: every open app window, hung ones marked by Windows. → {message, watch?} watch: the window to keep an eye on.
function look(windows,{app,front}={}){
  const want=app?processesFor(app):null,hung=windows.filter(w=>w.hung===true),mine=want?hung.filter(w=>isOf(w,want)):hung;
  if(mine.length){
    const n=names(mine),first=mine.find(w=>w.handle===front)||mine[0];
    return {watch:{handle:first.handle,pid:first.pid,name:labelFor(first.app)},message:`${both(n)} ${n.length>1?'aren’t':'isn’t'} answering Windows. It often comes back by itself, and closing it now can lose what you haven’t saved. I’ll tell you the moment ${n.length>1?labelFor(first.app):'it'}’s back.`};
  }
  if(want){
    if(!windows.some(w=>isOf(w,want)))return {message:`${want.label} isn’t open. Say “Open ${want.label}” to start it.`};
    return {message:`Windows says ${want.label} is answering, so it’s probably busy with something. Give it a few seconds. If not, say “Restart ${want.label}”: it can still ask you to save.${hung.length?` ${both(names(hung))} ${names(hung).length>1?'are':'is'} the one that stopped.`:''}`};
  }
  return {message:'Every open app is answering Windows. If it still feels slow, ask me “Why is my PC slow?”'};
}
// deps: list() → the open windows, tell(message), later(fn, ms). One app at a time, the last one asked about.
class StuckWatch{
  constructor({list,tell,now=Date.now,later=(fn,ms)=>{const t=setTimeout(fn,ms);t.unref?.();return t;}}){this.list=list;this.tell=tell;this.now=now;this.later=later;this.at=null;}
  start(window){this.at={...window,since:this.now(),fine:0};const mine=this.at;this.later(()=>this.step(mine),EVERY);}
  stop(){this.at=null;}
  async step(mine){
    if(this.at!==mine)return;let open=null;try{open=await this.list();}catch{/* one missed look */}
    if(this.at!==mine)return;
    if(Array.isArray(open)&&open.length){
      const w=open.find(x=>x.handle===mine.handle&&x.pid===mine.pid);
      if(!w){this.at=null;return this.tell(`${mine.name} has closed. Say “Open ${mine.name}” to start it again.`);}
      // Twice in a row: an app that is struggling answers once and stops again.
      mine.fine=w.hung===true?0:mine.fine+1;
      if(mine.fine>=2){this.at=null;return this.tell(`${mine.name} is back. ${this.now()-mine.since>60000?'Save your work now, to be safe.':'You can carry on.'}`);}
    }
    if(this.now()-mine.since>PATIENCE){this.at=null;return this.tell(`${mine.name} still isn’t answering after ${PATIENCE/60000} minutes. If you can do without what isn’t saved, say “Open Task Manager”, pick ${mine.name} and choose End task.`);}
    this.later(()=>this.step(mine),EVERY);
  }
}
module.exports={parseStuck,look,StuckWatch,EVERY,PATIENCE};
