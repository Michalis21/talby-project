'use strict';
// "Tell me when this says Done" (CAT-A275, signature): Talby keeps an eye on the window in front. Every few seconds it reads
// that one window's words on this PC (Windows OCR, picture deleted each time) and tells you the moment your phrase appears.
// Nothing leaves the PC, banks and password managers are refused, one watch at a time, and it stops itself after 30 minutes.
// Skydive's idle listening is metered in the cloud; this costs nothing and works on a plain Windows PC.
const fold=t=>String(t||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();
const STOP=/^(?:stop|cancel|end|forget)(?: (?:watching|the watch|that watch|my watch))?(?: (?:this )?(?:window|screen))?$|^(?:stop|cancel) watching(?: the screen| this window)?$/;
function parseWatch(text){
  const t=fold(text).replace(/[?.!]+$/,'').replace(/^(?:hey |ok |okay )?(?:talby|tolby)[,!]?\s*/,'');
  if(/^(?:stop|cancel|end) watching(?: (?:the |this |my )?(?:screen|window))?$|^(?:stop|cancel) the (?:screen )?watch$/.test(t))return {type:'help',topic:'screen-watch',op:'stop'};
  if(/^(?:what are you watching|am i being watched|is anything being watched)$/.test(t))return {type:'help',topic:'screen-watch',op:'status'};
  // "…, then set a timer for 5 minutes": a safe follow-up that runs the moment the phrase appears.
  let then='';const tm=t.match(/^(.*?)(?:,|\s)\s*(?:and )?then (.{3,80})$/);const src=tm?tm[1]:t;if(tm)then=tm[2].trim();
  const r=parseWatchPhrase(src);return r?{...r,...(then?{then}:{})}:null;
}
function parseWatchPhrase(t){
  const m=t.match(/^(?:tell|let|ping|alert|notify|let) me(?: know)? when (?:this|the|my) (?:window|screen|page|app)(?: (?:says|shows|reads|displays|has|says something like))\s+["“']?(.{2,60}?)["”']?$/)
    ||t.match(/^(?:tell|let|ping|alert|notify) me(?: know)? when (?:you see|it says|it shows)\s+["“']?(.{2,60}?)["”']?$/)
    ||t.match(/^watch (?:this|the|my) (?:window|screen|page|app) for\s+["“']?(.{2,60}?)["”']?$/);
  return m?{type:'help',topic:'screen-watch',op:'start',phrase:m[1].trim()}:null;
}
const norm=t=>fold(t).replace(/[^a-z0-9Ͱ-Ͽ ]+/g,' ').replace(/\s+/g,' ').trim();
function found(text,phrase){const p=norm(phrase);if(!p)return false;const t=' '+norm(text)+' ';return t.includes(' '+p+' ')||t.includes(p)&&p.length>=6;}
class ScreenWatch{
  // read: async()=>text of the watched window (or null when it can't be read); onFound(phrase); onEnd(reason)
  constructor({read,onFound=()=>{},onEnd=()=>{},now=Date.now,everyMs=8000,maxMs=30*60000,setTimer=setInterval,clearTimer=clearInterval}={}){
    Object.assign(this,{read,onFound,onEnd,now,everyMs,maxMs,setTimer,clearTimer});this.active=null;this.timer=null;this.busy=false;this.misses=0;
  }
  start(phrase,label='',then=''){if(!norm(phrase))return false;this.stop('replaced',true);this.active={phrase,label,then,since:this.now()};this.misses=0;
    this.timer=this.setTimer(()=>{this.tick().catch(()=>{});},this.everyMs);this.timer?.unref?.();return true;}
  async tick(){
    const a=this.active;if(!a||this.busy)return 'idle';
    if(this.now()-a.since>this.maxMs){this.stop('timeout');return 'timeout';}
    this.busy=true;
    try{const text=await this.read();
      if(text==null){if(++this.misses>=5){this.stop('gone');return 'gone';}return 'miss';}
      this.misses=0;if(found(text,a.phrase)){const p=a.phrase;this.stop('found',true);this.onFound(p,a.label,a.then);return 'found';}return 'looking';
    }finally{this.busy=false;}
  }
  stop(reason='stopped',quiet=false){const had=this.active;if(this.timer){this.clearTimer(this.timer);this.timer=null;}this.active=null;if(had&&!quiet)this.onEnd(reason,had);return !!had;}
  status(){return this.active?{phrase:this.active.phrase,label:this.active.label,then:this.active.then,sinceMs:this.now()-this.active.since}:null;}
}
// Only follow-ups that are harmless when nobody is watching: a timer, volume, brightness, a note on the screen.
function safeThen(route,text=''){try{if(text&&require('./screen-note.cjs').parseNote(text)?.op==='add')return true;}catch{}return !!route&&['local','deterministic'].includes(route.route)&&(route.type==='timer'||(route.type==='system'&&/^(?:volume|mute|unmute|brightness)/.test(route.control||'')));}
module.exports={safeThen,parseWatch,ScreenWatch,found,norm};
