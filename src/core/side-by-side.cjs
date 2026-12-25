'use strict';
// “Play X and split my screen with Y”: two browser windows, one on each half, with no AI (CAT-A552).
const fs=require('node:fs'),path=require('node:path');
const {luckyURL}=require('./search-open.cjs');

const HEAD=/^(?:(?:hey|ok|okay) )?(?:talby|tolby)[,:]? +/i;
const SEARCHED=/^(?:please )?(?:search (?:for |up )?|find |look up )(.+?),? and (?:then )?play (?:the )?(?:first|top) (?:video|result|one)(?: (?:that )?(?:pops|comes|shows) up)?/i;
const PLAIN=/^(?:please )?(play|watch|open|put on) (.+?)/i;
const THEN=/,?(?: and| then| after that)+ /i;
const SPLIT=/split (?:my |the )?screen(?: in (?:two|half|2))?(?:,? and)? (?:on )?the other(?: (?:side|half|one|screen|window))?(?: of (?:it|the screen))? (play|watch|open|put(?: on)?|show|search(?: for)?) (.+)$/i;
const SIDES=/^(?:please )?(play|watch|open|put on) (.+?) on (?:one side|the left(?: side)?) and (?:(play|watch|open) )?(.+?) on (?:the other(?: side)?|the right(?: side)?)$/i;
// “Put X on one screen and Y on the other”, “open two youtube videos side by side, X and Y”, “open gmail and youtube side by side”.
const PUT=/^(?:please )?put (.+?) on one (?:screen|side|half)(?: of (?:the|my) screen)? and (.+?) on the other(?: (?:screen|side|half|one))?$/i;
const TWO=/^(?:please )?(?:open|play|put|show) (?:two )?(?:youtube )?videos? side by side[,:]? (?:of )?(.+?) and (.+)$/i;
const PAIR=/^(?:please )?(?:open|put|show) (.+?) and (.+?) side by side$/i;
const SITE_NAMES=/^(?:youtube|gmail|google(?: (?:docs|drive|maps|calendar))?|netflix|spotify|discord|whatsapp(?: web)?|facebook|instagram|reddit|twitter|x|twitch|wikipedia|chatgpt|claude|amazon|linkedin|outlook)$/i;
const ONE=/^(?:please )?(play|watch|open|put on) (.+?) on (?:the )?(left|right)(?: (?:side|half))?(?: of (?:the|my) screen)$/i;
const tidy=q=>q.replace(/[.!?]+$/,'').replace(/^(?:a |the )?video (?:of|by) /i,'').trim();
const side=(verb,q)=>({how:/^(?:play|watch|put)/i.test(verb)?'video':'page',what:tidy(q)});

function parse(text){
  if(typeof text!=='string'||text.length>200||/[\r\n]/.test(text))return null;
  const s=text.trim().replace(HEAD,'').replace(/[.!?]+$/,'');
  const both=SIDES.exec(s);if(both)return {left:side(both[1],both[2]),right:side(both[3]||both[1],both[4])};
  const one=ONE.exec(s);if(one&&!/ on (?:one side|the left| the right)/i.test(one[2]))return {[one[3].toLowerCase()]:side(one[1],one[2])};
  const put=PUT.exec(s)||TWO.exec(s);if(put)return {left:side('play',put[1]),right:side('play',put[2])};
  // Two windows already open are arranged by the window rules, so only known websites count here.
  const sites=PAIR.exec(s);if(sites&&SITE_NAMES.test(sites[1])&&SITE_NAMES.test(sites[2]))return {left:side('open',sites[1]),right:side('open',sites[2])};
  const split=SPLIT.exec(s);if(!split)return null;
  const before=s.slice(0,split.index),join=before.match(new RegExp(THEN.source+'$','i'));if(!join)return null;
  const first=before.slice(0,join.index),found=SEARCHED.exec(first),plain=!found&&new RegExp(PLAIN.source+'$','i').exec(first);
  if(!found&&!plain)return null;
  const left=found?side('play',found[1]):side(plain[1],plain[2]),right=side(split[1],split[2]);
  return left.what&&right.what?{left,right}:null;
}

// A known site opens as itself; anything else is the top video, or the top web result.
function url(part,interpret){
  if(part.how==='page'){const known=interpret('open '+part.what);if(known?.type==='website'&&known.url)return known.url;}
  return luckyURL(part.what,part.how==='video'?'youtube':undefined);
}

function findBrowser(env=process.env,exists=fs.existsSync){
  const roots=[env.ProgramFiles,env['ProgramFiles(x86)'],env.LOCALAPPDATA].filter(Boolean);
  for(const tail of ['Google/Chrome/Application/chrome.exe','Microsoft/Edge/Application/msedge.exe'])
    for(const root of roots){const exe=path.join(root,tail);if(exists(exe))return exe;}
  return null;
}

// deps: exe (or null); start(exe,args); openExternal(url); host.call(packet); wait(ms).
async function open({pair,urls,exe,start,openExternal,host,talbyPid,wait,signal,tries=200}){
  const halves=['left','right'].filter(h=>pair[h]),names=halves.map(h=>`“${pair[h].what}”`).join(' and ');
  const by=' Press Windows + Left on one and Windows + Right on the other.';
  if(!exe||!host?.available){for(const u of urls)await openExternal(u);
    return {message:`I opened ${names}.${by}`,kind:'window',evidence:{state:'handoff',method:'shell-open'}};}
  const front=async()=>(await host.call({action:'foreground'},{timeout:2000}).catch(()=>null))?.window;
  const used=new Set();let placed=0;
  for(const [i,half] of halves.entries()){
    signal?.throwIfAborted?.();
    const was=(await front())?.handle;
    await start(exe,['--new-window',urls[i]]);
    let w=null;
    for(let n=0;n<tries&&!w;n++){await wait(80);signal?.throwIfAborted?.();const now=await front();
      if(now&&now.handle!==was&&!used.has(now.handle)&&/^(?:chrome|msedge)$/i.test(now.app))w=now;}
    if(!w)continue;
    used.add(w.handle);
    // A browser that has only just opened may move itself after being placed, so placing gets a second go.
    for(let go=0;go<3;go++){
      if(go){await wait(400);signal?.throwIfAborted?.();}
      const done=await host.call({action:'window',op:half,target:{handle:w.handle,pid:w.pid},talbyPid},{signal}).catch(()=>null);
      if(done?.verified){placed++;break;}
    }
  }
  return placed===halves.length?{message:halves.length>1?`${names} are side by side.`:`${names} is on the ${halves[0]}.`,kind:'window',evidence:{state:'verified',method:'win32-geometry'}}
    :{message:`I opened ${names}, but couldn’t place ${placed?'one of them':'them'}.${by}`,kind:'window',evidence:{state:'handoff',method:'shell-open'}};
}
module.exports={parse,url,findBrowser,open};
