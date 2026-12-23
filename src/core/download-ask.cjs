'use strict';
// “Let me know when my download finishes” (CAT-A407): you asked, so it speaks up even when Tolby is off or quiet. “How’s my download going?”
// says how much has arrived and how fast. File names and sizes in your Downloads folder only; nothing is opened, nothing leaves this PC.
const {fmtSize}=require('./tolby-events.cjs');
// What browsers call a file that is still arriving.
const ARRIVING=/\.(?:crdownload|part|partial|opdownload|download)$/i,HIDDEN=/^\.|^~\$|^desktop\.ini$|^thumbs\.db$|\.(?:tmp|temp)$/i;
const FRESH=10*60000,JUST=3*60000,MAX=12*3600000;
const fold=t=>String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’‘']/g,'').replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim().replace(/^(?:(?:hey|ok|okay|please|can you|could you|talby|tolby) )+/,'').replace(/(?: (?:please|thanks|for me))+$/,'');
const D='(?:my |the |this |that |a )?(?:current )?(?:downloads?|file (?:is )?downloading)',DONE='(?:(?:is |are |has |have |gets? )?(?:done|finish(?:es|ed)?|complete[sd]?|ready|over|through|downloaded))';
const TELL='(?:tell|let|ping|alert|notify|warn) me(?: know)?',WHEN='(?:when|once|as soon as|after|if)';
const START=new RegExp(`^(?:${TELL}|give me a (?:shout|nudge|heads up)) ${WHEN} ${D} ${DONE}$|^${WHEN} ${D} ${DONE} (?:${TELL}|give me a (?:shout|nudge|heads up))$|^(?:watch|keep an eye on|monitor) (?:my|the|this) downloads?$|^${TELL} ${WHEN} (?:it|this|that) (?:is |has )?(?:finished |done )?download(?:ed|ing)$`);
const STATUS=new RegExp(`^(?:hows|how is|how are|hows about) (?:my|the|this) downloads? (?:going|doing|coming along|getting on)$|^(?:is|are|has|have) (?:my|the|this|that) downloads? (?:done|finished|complete|completed|ready|still (?:going|running|downloading))(?: yet)?$|^(?:is anything|whats|what is) (?:still )?downloading(?: right now| now)?$|^(?:are there )?any downloads (?:running|going|in progress)$|^how (?:far|much longer) (?:is|along is|until|till) (?:my|the) download(?: done| finished)?$`);
function parseDownloadAsk(text){
  if(typeof text!=='string'||text.length>120)return null;const s=fold(text);if(!/download/.test(s))return null;
  if(/^(?:stop|cancel|forget) (?:watching|waiting for|telling me about) (?:my|the|that|this) downloads?$|^(?:dont|never mind,?) (?:tell me|let me know) (?:about|when) (?:my|the) downloads?(?: is done| finishes)?$/.test(s))return {type:'help',topic:'download-watch',op:'stop'};
  if(START.test(s))return {type:'help',topic:'download-watch',op:'start'};
  return STATUS.test(s)?{type:'help',topic:'download-watch',op:'status'}:null;
}
const shown=name=>{const n=String(name).replace(ARRIVING,'').replace(/[“”"\u0000-\u001f]/g,'').trim();return /^(?:unconfirmed \d+)?$/i.test(n)?'your download':'“'+(n.length>60?n.slice(0,57)+'…':n)+'”';};
const cap=t=>t.replace(/^./,c=>c.toUpperCase());
const clean=list=>(Array.isArray(list)?list:[]).filter(f=>f&&typeof f.name==='string'&&Number.isFinite(f.size)&&!HIDDEN.test(f.name));
class DownloadAsk{
  // list: async()=>[{name,size,mtime}] of the Downloads folder. onDone(file,stillArriving), onEnd(reason).
  constructor({list,onDone=()=>{},onEnd=()=>{},now=Date.now,everyMs=1500,sampleMs=700,setTimer=setInterval,clearTimer=clearInterval,wait=ms=>new Promise(r=>setTimeout(r,ms))}){
    Object.assign(this,{list,onDone,onEnd,now,everyMs,sampleMs,setTimer,clearTimer,wait});this.active=null;this.timer=null;this.busy=false;
  }
  // Two short looks: what is arriving, and how fast. A leftover from an old, broken download is neither fresh nor growing.
  async look(){
    const first=clean(await this.list()),at=this.now();if(!first.some(f=>ARRIVING.test(f.name)))return {files:first,arriving:[]};
    await this.wait(this.sampleMs);const files=clean(await this.list()),secs=Math.max(0.1,(this.now()-at)/1000),was=new Map(first.map(f=>[f.name,f.size]));
    const arriving=files.filter(f=>ARRIVING.test(f.name)).map(f=>({...f,speed:Math.max(0,(f.size-(was.get(f.name)??f.size))/secs)})).filter(f=>f.speed>0||this.now()-f.mtime<FRESH);
    return {files,arriving};
  }
  progress(arriving){return arriving.slice(0,3).map(f=>`${shown(f.name)}: ${fmtSize(f.size)} so far${f.speed>=1000?', '+fmtSize(f.speed)+' a second':''}`).map(cap).join('. ')+(arriving.length>3?`. And ${arriving.length-3} more`:'')+'.';}
  latest(files){return files.filter(f=>f.size>0&&!ARRIVING.test(f.name)&&this.now()-f.mtime<JUST&&f.mtime<=this.now()+60000).sort((a,b)=>b.mtime-a.mtime)[0]||null;}
  async status(){
    const {files,arriving}=await this.look();if(arriving.length)return this.progress(arriving)+(this.active?' I’ll tell you when it’s done.':' Say “Let me know when my download finishes”.');
    const done=this.latest(files);return done?`${cap(shown(done.name))} (${fmtSize(done.size)}) is finished. Nothing else is arriving in Downloads.`:'Nothing is arriving in your Downloads folder right now.';
  }
  async start({next=false}={}){
    const {files,arriving}=await this.look(),done=arriving.length||next?null:this.latest(files);
    if(done)return `${cap(shown(done.name))} (${fmtSize(done.size)}) has already finished. Say “Show my downloads” to see it.`;
    this.stop();this.active={since:this.now(),known:new Set(files.filter(f=>!ARRIVING.test(f.name)&&f.size>0).map(f=>f.name)),arriving:new Set(arriving.map(f=>f.name)),sizes:new Map(),empty:0,running:arriving.length>0};
    this.timer=this.setTimer(()=>{this.tick().catch(()=>{});},this.everyMs);this.timer?.unref?.();
    return arriving.length?'I’ll tell you the moment it’s done. '+this.progress(arriving):'Nothing is arriving in Downloads yet. I’ll tell you as soon as the next download finishes.';
  }
  async tick(){
    const a=this.active;if(!a||this.busy)return;this.busy=true;
    try{
      if(this.now()-a.since>MAX){this.stop();this.onEnd('timeout');return;}
      let files;try{files=clean(await this.list());}catch{return;}if(this.active!==a)return;
      const names=new Set(files.map(f=>f.name)),left=files.filter(f=>ARRIVING.test(f.name)&&(a.arriving.has(f.name)||this.now()-f.mtime<FRESH));
      for(const f of left)a.arriving.add(f.name);if(left.length)a.running=true;
      for(const f of files){
        if(ARRIVING.test(f.name)||f.size<=0||a.known.has(f.name))continue;
        if(['.part','.crdownload','.partial','.opdownload','.download'].some(x=>names.has(f.name+x)))continue; // Firefox shows the final name while it is still arriving
        if(a.sizes.get(f.name)!==f.size){a.sizes.set(f.name,f.size);continue;}
        a.known.add(f.name);a.told=true;this.onDone(f,left.length);
      }
      const settling=files.some(f=>a.sizes.has(f.name)&&!a.known.has(f.name));
      if(left.length||settling){a.empty=0;return;}
      if(a.told){this.stop();return;}
      if(a.running&&++a.empty>=4){this.stop();this.onEnd('gone');} // it vanished and nothing took its place
    }finally{this.busy=false;}
  }
  stop(){const had=!!this.active;if(this.timer)this.clearTimer(this.timer);this.timer=null;this.active=null;return had;}
}
const doneText=(f,left=0)=>`Download finished: ${shown(f.name)} (${fmtSize(f.size)}).${left?` ${left} more still arriving.`:''}`;
const endText=reason=>reason==='gone'?'That download stopped before it finished: the file is gone from Downloads. It may have been cancelled, or saved in another folder.':'I stopped waiting for your download after 12 hours. Ask again if you still need it.';
module.exports={parseDownloadAsk,DownloadAsk,doneText,endText,ARRIVING};
