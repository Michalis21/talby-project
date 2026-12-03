'use strict';
// Play, pause and skip for whatever is playing (videos, podcasts, any player). Talby asks the
// playing app through Windows' media session and reads the new state back (media-session.cjs);
// when Windows has no session for it, the keyboard's media keys go through TalbySystemHost.
// "What's playing?" reads the same sessions, then Spotify, browser and player window titles.
// Talby never listens to the audio.
const fold=v=>String(v).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const {querySessions,describeControl,describeSessions}=require('./media-session.cjs');
const KEYS=Object.freeze(['play-pause','play','pause','next','previous','stop']);
// The helper's media keys: play and pause share one key.
const HOST_KEY=Object.freeze({'play-pause':'play-pause',play:'play-pause',pause:'play-pause',next:'next',previous:'previous',stop:'stop'});
// Songs and music keep their existing flow (Spotify follow-ups, or Talby asks which player).
// Media keys cover videos, podcasts and other players.
const MEDIA='(?:the )?(?:video|media|playback|podcast|movie|film|episode|player)';

function parseMediaCommand(clean){
  if(typeof clean!=='string')return null;
  const s=fold(clean).replace(/[.!?;]+$/,'');
  if(/spotify/.test(s))return null; // Spotify has its own verified commands.
  if(/^what(?:'s| is)(?: currently)? playing(?: (?:right )?now)?$|^what (?:song|track|music) is (?:this|playing)$|^τι (?:παιζει|ακουγεται)(?: τωρα)?$|^ποιο τραγουδι παιζει$/.test(s))return {type:'now-playing'};
  if(new RegExp(`^pause ${MEDIA}$|^(?:παυσε|σταματα προσωρινα) (?:το βιντεο|το podcast|την αναπαραγωγη|την ταινια|το επεισοδιο)$`).test(s))return {type:'media',key:'pause'};
  if(new RegExp(`^(?:resume|play|unpause|continue) ${MEDIA}$|^(?:συνεχισε|παιξε) (?:το βιντεο|το podcast|την αναπαραγωγη|την ταινια|το επεισοδιο)$`).test(s))return {type:'media',key:'play'};
  if(new RegExp(`^(?:next|skip)(?: the| this| that)? (?:video|episode)(?: please)?$|^(?:επομενο (?:βιντεο|επεισοδιο))$`).test(s))return {type:'media',key:'next'};
  if(/^(?:previous|last|go back(?: a| one)?) (?:video|episode)$|^(?:προηγουμενο (?:βιντεο|επεισοδιο))$/.test(s))return {type:'media',key:'previous'};
  if(new RegExp(`^stop ${MEDIA}$|^σταματα (?:το βιντεο|την αναπαραγωγη)$`).test(s))return {type:'media',key:'stop'};
  // Music without a named player goes to whatever is playing now (Windows' active media session),
  // so "pause the music" pauses Spotify, a browser tab or any other player without asking.
  const MUSIC='(?: (?:the |my |this )?(?:music|song|track|audio|playback))?';
  if(new RegExp(`^(?:pause|hold)${MUSIC}(?: please)?$|^(?:pause|stop) (?:playing|the playback)$|^stop (?:the |my |this )?(?:music|song|track|audio)(?: please)?$`).test(s)||/^παυσε(?: (?:τη |την |το )?(?:μουσικη|τραγουδι|αναπαραγωγη))?$|^(?:σταματα|σταματησε) (?:τη |την |το )?(?:μουσικη|τραγουδι|αναπαραγωγη)$|^παυση$/.test(s))return {type:'media',key:'pause'};
  if(new RegExp(`^(?:resume|unpause|continue|keep playing)${MUSIC}(?: please)?$|^(?:continue|resume) playing$`).test(s)||/^(?:συνεχισε)(?: (?:τη |την |το )?(?:μουσικη|τραγουδι|αναπαραγωγη))?$/.test(s))return {type:'media',key:'play'};
  if(/^(?:next|skip)(?: (?:the |this )?(?:song|track))?(?: please)?$|^skip (?:ahead )?to (?:the )?next(?: (?:song|track))?$|^(?:go to|jump to) (?:the )?next (?:song|track)$|^(?:play )?(?:the )?next (?:song|track)$|^(?:επομενο|αλλο)(?: τραγουδι)?$/.test(s))return {type:'media',key:'next'};
  // Most players restart the current track on the first press of Previous.
  if(/^(?:restart|replay)(?: (?:the |this )?(?:song|track))?$|^(?:play|start) (?:the |this )?(?:song|track) (?:again|from the (?:start|beginning))$|^(?:play|start) (?:it|this) (?:again|from the (?:start|beginning))$|^ξαναπαιξε(?: το τραγουδι)?$/.test(s))return {type:'media',key:'previous'};
  if(/^(?:previous|go back(?: a| one)?)(?: (?:song|track))$|^(?:play )?(?:the )?previous (?:song|track)$|^previous$|^προηγουμενο(?: τραγουδι)?$/.test(s))return {type:'media',key:'previous'};
  return null;
}
function validateMediaStep(step){
  if(!step)return null;
  if(step.type==='now-playing'){if(Object.keys(step).length!==1)throw new Error('Invalid action.');return {type:'now-playing'};}
  if(step.type!=='media')return null;
  if(!KEYS.includes(step.key)||Object.keys(step).length!==2)throw new Error('Choose play-pause, next, previous or stop.');
  return {type:'media',key:step.key};
}
const SENT={'play-pause':'Pressed play/pause',play:'Pressed play/pause',pause:'Pressed play/pause','next':'Skipped to the next track','previous':'Went back a track','stop':'Stopped playback'};
async function runMedia(action,{host,signal,sessions=querySessions}){
  const a=validateMediaStep(action);
  if(a.type==='now-playing')return nowPlaying({host,signal,sessions});
  // First the playing app itself, with the new state read back.
  const controlled=describeControl(await sessions(a.key,{signal}).catch(error=>{signal?.throwIfAborted();return null;}));
  if(controlled)return controlled;
  await host.call({action:'media',key:HOST_KEY[a.key]},{signal});
  return {message:`${SENT[a.key]} using the media key. Windows doesn’t confirm what the player did, so check the player if it matters.`,kind:'media',evidence:{state:'handoff',method:'media-key'}};
}
// Spotify shows "Artist - Song" while playing and just "Spotify…" when paused.
// Browsers show the active tab's title, so YouTube appears only when it's the active tab.
function playingFrom(windows){
  const found=[];
  for(const w of windows){
    const app=fold(w.app),title=String(w.title||'').trim();if(!title)continue;
    if(app==='spotify'&&!/^spotify(?: premium| free)?$/i.test(title)&&/ [-–] /.test(title))found.push(`Spotify: ${title}`);
    else if(/^(?:chrome|msedge|firefox|brave|opera)$/.test(app)){const m=title.match(/^(?:\(\d+\) )?(.+?) - (YouTube|YouTube Music|Netflix|SoundCloud|Twitch)(?: [-–] .+)?$/);if(m)found.push(`${m[2]} in the browser: ${m[1]}`);}
    else if(app==='vlc'&&/ - VLC media player$/.test(title))found.push(`VLC: ${title.replace(/ - VLC media player$/,'')}`);
  }
  return [...new Set(found)].slice(0,5);
}
async function nowPlaying({host,signal,sessions=querySessions}){
  const read=await sessions('read',{signal}).catch(error=>{signal?.throwIfAborted();return null;});
  const fromSessions=read&&!read.unsupported?describeSessions(read.sessions):[];
  if(fromSessions.length)return {message:fromSessions.length===1?`Playing now: ${fromSessions[0]}.`:`Playing now:\n${fromSessions.join('\n')}`,kind:'media',evidence:{state:'verified',method:'media-session'}};
  const {windows=[]}=await host.call({action:'apps'},{signal});
  const found=playingFrom(windows);
  return {message:found.length?`From the open windows:\n${found.join('\n')}`:'Nothing is playing right now. Talby sees any app that shows its music or video in Windows’ media controls, plus Spotify, VLC and YouTube, Netflix, SoundCloud or Twitch tabs.',kind:'media',evidence:{state:'verified',method:'win32-window-state'}};
}
module.exports={parseMediaCommand,validateMediaStep,runMedia,playingFrom,KEYS};
