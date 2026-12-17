'use strict';
// Tolby reacts to what happens on this PC within seconds, not at the next scheduled check. Two events, both local:
//  - a download finishes (a file in Downloads whose size stopped changing), and
//  - a meeting starts in 10 minutes or less.
// It looks at file names, sizes and times only, never at what is inside a file. Cloud agents see your world through
// connected apps on a schedule; Tolby sees your PC as it changes.
const PARTIAL=/\.(?:crdownload|part|partial|download|tmp|temp|opdownload)$|^~\$|^\.|^desktop\.ini$|^thumbs\.db$/i;
const fmtSize=b=>b>=1e9?(b/1e9).toFixed(1)+' GB':b>=1e6?Math.max(1,Math.round(b/1e6))+' MB':Math.max(1,Math.round(b/1e3))+' KB';
// A meeting whose location is a call link on a well-known host gets a one-tap Join (the link is opened like “Open <address>”).
const CALL_HOST=/^(?:meet\.google\.com|(?:[a-z0-9-]+\.)?zoom\.us|teams\.microsoft\.com|teams\.live\.com|whereby\.com|(?:[a-z0-9-]+\.)?webex\.com)$/i;
function callLink(location){const m=/https:\/\/[^\s<>"]{4,300}/.exec(String(location||''));if(!m)return null;try{const u=new URL(m[0]);return !u.username&&!u.password&&CALL_HOST.test(u.hostname)?u.href:null;}catch{return null;}}
const clock=ms=>{const d=new Date(ms);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');};
class EventWatcher{
  constructor({now=()=>Date.now()}={}){this.now=now;this.seen=null;this.pending=new Map();this.told=new Set();this.offers=[];}
  // files: [{name,size,mtime}] from one listing of Downloads. The first listing is the baseline: nothing in it counts as new.
  scanDownloads(files){
    const list=(Array.isArray(files)?files:[]).filter(f=>f&&typeof f.name==='string'&&Number.isFinite(f.size)&&f.size>0&&!PARTIAL.test(f.name)).slice(0,2000);
    const names=new Set(list.map(f=>f.name)),found=[];
    if(this.seen===null){this.seen=names;return found;}
    for(const f of list){
      if(this.seen.has(f.name))continue;
      const before=this.pending.get(f.name);
      if(before&&before.size===f.size){this.pending.delete(f.name);this.seen.add(f.name);found.push(this.offer('download:'+f.name,`Download finished: “${f.name.slice(0,60)}” (${fmtSize(f.size)}).`,'Show '+f.name.slice(0,60).replace(/[“”"]/g,'')+' in its folder','A file appeared in Downloads and its size stopped changing.'));}
      else this.pending.set(f.name,{size:f.size,at:this.now()});
    }
    for(const k of [...this.pending.keys()])if(!names.has(k))this.pending.delete(k);
    for(const n of [...this.seen])if(!names.has(n))this.seen.delete(n);
    return found;
  }
  // events: [{title,start,allDay}] from the calendar link you connected.
  scanMeetings(events,{window=10*60000}={}){
    const t=this.now(),found=[];
    for(const e of Array.isArray(events)?events:[]){
      if(!e||e.allDay||!Number.isFinite(e.start)||typeof e.title!=='string')continue;
      const id='meeting:'+e.start+':'+e.title.slice(0,40);
      if(e.start>t&&e.start-t<=window&&!this.told.has(id)){this.told.add(id);found.push(this.offer(id,`“${e.title.slice(0,60)}” starts at ${clock(e.start)}, in ${Math.max(1,Math.round((e.start-t)/60000))} min.`,(()=>{const l=callLink(e.location);return l?'Open '+l:null;})(),'A meeting on the calendar link you connected starts soon.'));}
    }
    if(this.told.size>200)this.told=new Set([...this.told].slice(-100));
    return found;
  }
  // battery: {present,percent,charging,pluggedIn} from the Windows status helper. Tells once per discharge at 20% or less; plugging in re-arms it.
  // The one tap opens Windows' own battery saver page (Tolby changes nothing itself).
  scanBattery(b){
    if(!b||b.present===false||!Number.isFinite(b.percent))return [];
    if(b.charging||b.pluggedIn||b.percent>30){this.batteryTold=false;return [];}
    if(b.percent>20||this.batteryTold)return [];
    this.batteryTold=true;
    return [this.offer('battery:low',`Battery is at ${Math.round(b.percent)}% and not charging.`,'Battery saver settings','Windows reported 20% or less on battery. I only look at the level, and I tell you once until you plug in.')];
  }
  // disk: {drive,free,total} in bytes. Tells once when free space drops under 5 GB or 5%; re-arms after it climbs back over 10%.
  scanDisk(d){
    if(!d||!(d.total>0)||!(d.free>=0))return [];
    const pct=d.free/d.total*100;
    if(pct>10&&d.free>=8e9){this.diskTold=false;return [];}
    if(this.diskTold||!(d.free<5e9||pct<5))return [];
    this.diskTold=true;
    return [this.offer('disk:low',`Only ${fmtSize(d.free)} free${d.drive?' on '+d.drive:''} (${Math.round(pct)}%).`,'Open storage settings','I only read the free space, never your files. I tell you once until space recovers.')];
  }
  // online: boolean from the OS. Tells once when the internet returns after at least 2 minutes down; shorter blips stay silent.
  scanOnline(online){
    const t=this.now();
    if(online===false){if(!this.downAt)this.downAt=t;return [];}
    if(online!==true||!this.downAt)return [];
    const mins=Math.round((t-this.downAt)/60000);this.downAt=0;
    if(mins<2)return [];
    return [this.offer('online:back:'+t,`You’re back online after ${mins} min.`,'What did I miss?','I only noticed that the connection dropped and came back. Nothing was read or sent while it was down.')];
  }
  offer(id,text,say,why){const o={id:'event:'+id,text,say,why,at:this.now(),expires:this.now()+10*60000};this.offers=[o,...this.offers.filter(x=>x.id!==o.id)].slice(0,5);return o;}
  current(){const t=this.now();this.offers=this.offers.filter(o=>o.expires>t);return this.offers[0]||null;}
  dismiss(id){this.offers=this.offers.filter(o=>o.id!==id);}
}
module.exports={EventWatcher,callLink,PARTIAL,fmtSize};
