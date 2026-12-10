'use strict';
// N5 Second-try rescue. When the same request fails twice within 10 minutes, Talby stops repeating
// the error and offers a different route that works on its own: find the app on this PC, the web, a
// Settings page, or the folder. Every suggestion is a phrase Talby itself understands, so the person
// can just say it. Only failures count; a success forgets the request. Memory only, last 20 requests.
const WINDOW_MS=10*60*1000,LIMIT=20;
const fold=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[’']/g,"'").replace(/[.!?]+$/,'').replace(/\s+/g,' ').trim();
const title=s=>String(s||'').replace(/(^|\s)\p{L}/gu,c=>c.toUpperCase()).slice(0,60);
const SETTINGS_FOR=[[/volume|mute|sound|audio|speaker/,'sound'],[/bluetooth/,'bluetooth'],[/wi-?fi|network|internet|airplane/,'network'],[/bright|night|display|screen|resolution|dark|theme/,'display'],[/battery|power|sleep/,'power'],[/notification|focus|do not disturb/,'notifications'],[/mic/,'sound']];
const PAGE_WORDS={sound:'sound',bluetooth:'Bluetooth',network:'network',display:'display',power:'power',notifications:'notification'};
function alternatives(intent,text){
  const type=intent?.type;
  if(type==='app'||type==='start-app'){const name=title(intent.target||intent.name||'');if(!name)return [];return [`Find ${name} on this PC`,`Search the web for ${name} download`];}
  if(type==='website'||type==='address'){const site=String(intent.url||intent.target||intent.host||'').replace(/^https?:\/\//,'').replace(/\/.*$/,'').slice(0,60);return site?[`Search the web for ${site}`]:[];}
  if(type==='system'){const said=fold(String(intent.control||'')+' '+String(intent.page||'')+' '+text);const hit=SETTINGS_FOR.find(([re])=>re.test(said));const page=hit?PAGE_WORDS[hit[1]]:null;return [page?`Open ${page} settings`:'Open Settings'];}
  if(type==='media')return ['Open Spotify','Search YouTube for '+(intent.query?String(intent.query).slice(0,40):'music')];
  if(type==='files'||type==='known-folder'||type==='file-open')return ['Open the Downloads folder','Open my Documents folder'];
  const ask=fold(text).replace(/^(?:please |can you |could you )/,'').slice(0,80);
  return ask?[`Search the web for how to ${ask.replace(/^how (?:do i|to) /,'')}`]:[];
}
class Rescue{
  constructor({now=()=>Date.now()}={}){this.now=now;this.recent=new Map();}
  // Returns a one-paragraph rescue to add under the second failure, or null.
  fail(text,intent){
    const key=fold(text);if(!key||key.length>300)return null;const t=this.now();
    const was=this.recent.get(key);const count=was&&t-was.at<WINDOW_MS?was.count+1:1;
    this.recent.delete(key);this.recent.set(key,{at:t,count});
    while(this.recent.size>LIMIT)this.recent.delete(this.recent.keys().next().value);
    if(count<2)return null;
    const options=alternatives(intent,text);
    const quoted=options.map(o=>`“${o}”`).join(' or ');
    return `That didn’t work twice, so let’s try another way${quoted?`: say ${quoted}.`:'.'} If Talby itself seems stuck, say “Is Talby OK?”.`;
  }
  succeed(text){this.recent.delete(fold(text));}
}
module.exports={Rescue,alternatives,WINDOW_MS};
