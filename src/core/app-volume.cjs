'use strict';
// CAT-A373: the volume of one app. "Turn Spotify down", "Mute Chrome", "Discord to 40%", and "Mute everything except Zoom",
// which quiets every other app at once and can be undone. Windows keeps a level for each app (the volume mixer); Talby changes
// that level and reads it back. The microphone is never touched, and the volume of the whole PC stays as it is.
const {processesFor,labelFor}=require('./window-control.cjs');

const OPS=Object.freeze(['up','down','set','mute','unmute','only']);
const STEP=20,EVERYTHING='everything';
const fold=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’‘]/g,"'").replace(/[.!?]+$/,'').replace(/\s+/g,' ').trim();
// Sites play inside a browser, and Windows only knows the browser.
const BROWSERS=Object.freeze(['chrome','msedge','firefox','brave','opera','vivaldi','arc']);
const SITES=Object.freeze({youtube:'YouTube','you tube':'YouTube',netflix:'Netflix',twitch:'Twitch','prime video':'Prime Video','disney plus':'Disney+',tiktok:'TikTok','the browser':'','my browser':'',browser:''});
const CALLS=/^(?:zoom|teams|microsoft teams|discord|skype|slack|webex)$/;
// Names people use that are neither in the launch list nor window names.
const MORE=Object.freeze({zoom:['zoom','cpthost'],skype:['skype'],webex:['ciscocollabhost','webex','webexhost'],itunes:['itunes'],'apple music':['applemusic'],foobar:['foobar2000'],teams:['ms-teams','teams','msedgewebview2'],'microsoft teams':['ms-teams','teams','msedgewebview2']});

function target(name){
  const n=fold(name).replace(/^(?:the|my) (?!browser$)/,'').replace(/(?:'s)?(?: (?:app|application|window|sound|audio|volume))*$/,'').trim();
  if(!n||n.length>40)return null;
  if(Object.hasOwn(SITES,n))return {name:n,label:SITES[n]||'The browser',processes:[...BROWSERS],site:SITES[n]};
  const known=processesFor(n);
  if(Object.hasOwn(MORE,n))return {name:n,label:known.guess?n.replace(/(^|\s)\p{L}/gu,c=>c.toUpperCase()):known.label,processes:[...MORE[n]],call:CALLS.test(n)};
  if(known.guess)return null;
  return {name:n,label:known.label,processes:known.processes.map(p=>p.toLowerCase()),call:CALLS.test(n)};
}

const N='(\\d{1,3}) ?(?:%|percent)?',LITTLE='(?: (a (?:little|bit|tad|touch)(?: bit)?|slightly|a lot|way|loads))?';
const RX={
  only:/^(?:mute|silence|quiet) (?:everything|every app|all (?:the |my )?(?:other )?apps|all sounds?|everyone)(?: else)? (?:except|but|apart from|other than|besides)(?: for)? (.+)$|^(?:i )?(?:only want to|let me only|only let me|just let me) hear (.+)$|^(?:mute|silence) (?:everything|every app|all apps) (?:so|and) (?:i )?(?:can )?only hear (.+)$/,
  all:/^un ?mute (?:everything|everyone|every app|all (?:the |my )?(?:other )?apps|the other apps|the others|all of them)$/,
  mute:/^(mute|silence|un ?mute) (.+)$/,
  turn:new RegExp(`^(?:turn|bring|take) (up|down) (.+?)${LITTLE}(?: by ${N})?$`),
  turnTo:new RegExp(`^(?:turn|bring|take|set|put|change|lower|raise|drop) (?:up |down )?(?:the )?(?:volume (?:of|on|in|for) )?(.+?)(?:'s)?(?: volume| sound)?(?: up| down)? (?:to|at) ${N}$`),
  turned:new RegExp(`^(?:turn|bring|take) (.+?) (up|down)${LITTLE}(?: by ${N})?$`),
  volume:new RegExp(`^(lower|reduce|decrease|raise|increase|boost) (?:the )?(?:volume (?:of|on|in|for) )?(.+?)(?:'s)?(?: volume| sound)?${LITTLE}(?: by ${N})?$`),
  make:/^make (.+?) (?:(a (?:little|bit)(?: bit)?|slightly|much|a lot) )?(louder|quieter|softer)$/,
  bare:new RegExp(`^(.+?)(?:'s)? volume ${N}$`),
  loud:/^(.+?) is (?:way |much |a bit |a little )?too (loud|quiet)$/
};
const step=(how,by)=>by!==undefined?+by:!how?undefined:/lot|way|loads|much/.test(how)?40:10;

function parseAppVolume(text){
  if(typeof text!=='string'||text.length>120)return null;
  const s=fold(text).replace(/^(?:please |can you |could you |would you )+/,'').replace(/ (?:please|now)$/,'');
  const out=(name,op,extra={})=>{const t=target(name);return t?{type:'system',control:'app-volume',app:t.name,op,...extra}:null;};
  const move=(name,op,by)=>out(name,op,by===undefined?{}:by>0&&by<=100?{step:by}:{});
  let m;
  if((m=RX.only.exec(s)))return out(m[1]||m[2]||m[3],'only');
  if(RX.all.test(s))return {type:'system',control:'app-volume',app:EVERYTHING,op:'unmute'};
  if((m=RX.turnTo.exec(s))&&+m[2]<=100)return out(m[1],'set',{level:+m[2]});
  if((m=RX.turned.exec(s)))return move(m[1],m[2],step(m[3],m[4]));
  if((m=RX.turn.exec(s)))return move(m[2],m[1],step(m[3],m[4]));
  if((m=RX.volume.exec(s)))return move(m[2],/raise|increase|boost/.test(m[1])?'up':'down',step(m[3],m[4]));
  if((m=RX.make.exec(s)))return move(m[1],m[3]==='louder'?'up':'down',step(m[2]));
  if((m=RX.bare.exec(s))&&+m[2]<=100)return out(m[1],'set',{level:+m[2]});
  if((m=RX.loud.exec(s)))return move(m[1],m[2]==='loud'?'down':'up');
  if((m=RX.mute.exec(s)))return out(m[2],/^un/.test(m[1])?'unmute':'mute');
  return null;
}

function validateAppVolume(value){
  const keys=Object.keys(value).filter(k=>!['type','control'].includes(k)),bad=allowed=>keys.some(k=>!allowed.includes(k));
  const level=n=>Number.isInteger(n)&&n>=0&&n<=100;
  if(!OPS.includes(value.op)||typeof value.app!=='string'||value.app.length>60)throw new Error('Say which app, and louder, quieter, mute or a level.');
  if(value.app!==EVERYTHING&&!target(value.app))throw new Error('Name an app Talby knows, such as Spotify or Chrome.');
  if(value.app===EVERYTHING&&(value.op!=='unmute'||bad(['app','op'])))throw new Error('Name one app.');
  if(value.op==='set'?!level(value.level)||bad(['app','op','level']):value.op==='up'||value.op==='down'?value.step!==undefined&&(!level(value.step)||value.step<1)||bad(['app','op','step']):bad(['app','op']))throw new Error('Choose a level between 0 and 100.');
  return {type:'system',control:'app-volume',app:value.app,op:value.op,...(value.op==='set'?{level:value.level}:{}),...(value.step!==undefined?{step:value.step}:{})};
}

const list=names=>names.length>1?names.slice(0,-1).join(', ')+' and '+names.at(-1):names[0];
async function runAppVolume(action,{host,signal}){
  const a=validateAppVolume(action),done=(message,undo)=>({message,kind:'system',evidence:{state:'verified',method:'system-read-back'},...(undo?{undo}:{})});
  const ask=packet=>host.call({action:'app-volume',...packet},{signal});
  const names=apps=>[...new Set(apps.map(x=>labelFor(x.app)))];
  if(a.app===EVERYTHING){
    // The whole PC may be muted as well: "unmute everything" means hearing everything.
    const main=await host.call({action:'mute',muted:false},{signal}).catch(()=>null),{apps=[]}=await ask({apps:[],except:true,muted:false}),back=names(apps.filter(x=>x.before.muted));
    return done(back.length?`${list(back)} ${back.length>1?'have':'has'} sound again.`:main?.before?.muted?'Sound is back on.':'Nothing was muted.');
  }
  const t=target(a.app);
  if(a.op==='only'){
    const {apps=[]}=await ask({apps:t.processes,except:true,muted:true}),quiet=names(apps.filter(x=>!x.before.muted));
    // The app itself may have been muted before; hearing only it means hearing it.
    await ask({apps:t.processes,muted:false}).catch(()=>{});
    return done(quiet.length?`Only ${t.label} has sound now. ${list(quiet)} ${quiet.length>1?'are':'is'} muted until you say “Unmute everything”.`:`No other app has any sound, so ${t.label} is all you hear.`,quiet.length?{type:'system',control:'app-volume',app:EVERYTHING,op:'unmute'}:null);
  }
  const by=a.step||STEP,packet=a.op==='set'?{level:a.level}:a.op==='mute'||a.op==='unmute'?{muted:a.op==='mute'}:{delta:a.op==='up'?by:-by};
  const {apps=[]}=await ask({apps:t.processes,...packet});
  if(!apps.length)throw Object.assign(new Error(`${t.label} isn’t playing anything right now, so there is no volume to change.`),{notStarted:true,code:'not_playing'});
  // A site is only as loud as its browser, and that is said.
  const inside=t.site?names(apps):null,label=inside?list(inside):t.label,note=inside?` ${t.site} plays in there.`:'';
  const first=apps[0],level=Math.max(...apps.map(x=>x.level)),was=first.before;
  if(a.op==='mute'||a.op==='unmute'){
    const same=apps.every(x=>x.before.muted===(a.op==='mute'));
    return done(`${label} ${same?'was already':'is'} ${a.op==='mute'?'muted':'on'}${a.op==='mute'?'':`, at ${level}%`}.${note}${t.call&&a.op==='mute'&&!same?' That is what you hear; your microphone stays as it was.':''}`,same?null:{type:'system',control:'app-volume',app:a.app,op:a.op==='mute'?'unmute':'mute'});
  }
  const edge=was.level===level&&!was.muted?(level===100?` That is as loud as ${label} goes; turn up the whole PC for more.`:level===0?' It was already silent.':''):'';
  const silent=apps.every(x=>x.muted)?' It’s still muted.':''; // and going back would have to unmute it, so no undo
  return done(`${label} is at ${level}%.${edge}${silent}${note}`,was.level!==level&&!silent?{type:'system',control:'app-volume',app:a.app,op:'set',level:was.level}:null);
}
const describeAppVolume=a=>{const label=a.app===EVERYTHING?'every app':target(a.app)?.label||a.app;return {up:`Turn ${label} up`,down:`Turn ${label} down`,set:`Set ${label} to ${a.level}%`,mute:`Mute ${label}`,unmute:`Unmute ${label}`,only:`Mute every app except ${label}`}[a.op];};
module.exports={parseAppVolume,validateAppVolume,runAppVolume,describeAppVolume,target};
