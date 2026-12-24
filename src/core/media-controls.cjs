'use strict';
const {rx}=require('./rx.cjs');
// Play, pause and skip for whatever is playing (music, videos, podcasts, any player), through
// Windows' own media sessions with a read-back (media-session.cjs). Only when Windows' media
// sessions can't be reached does Talby fall back to the keyboard's media keys, and then says it
// can't confirm. "What's playing?" reads the title the player gives Windows, then window titles.
// Talby never listens to the audio.
const {mediaSession,nowPlayingMessage,appName,describe,APP_TARGETS}=require('./media-session.cjs');
const {validateSeek,seekMessage}=require('./media-seek.cjs');
const {validateMode,modeMessage}=require('./media-modes.cjs');
const fold=v=>String(v).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const KEYS=Object.freeze(['play-pause','play','pause','next','previous','stop','seek','shuffle','repeat']);
const APPS=Object.freeze(Object.keys(APP_TARGETS));
// Songs and music keep their existing flow (Spotify follow-ups, or Talby asks which player).
// Media keys cover videos, podcasts and other players.
const MEDIA='(?:the )?(?:video|media|playback|podcast|movie|film|episode|player)';

function parseMediaCommand(clean){
  if(typeof clean!=='string')return null;
  const s=fold(clean).replace(/[.!?;]+$/,'');
  if(/spotify/.test(s))return null; // Spotify has its own verified commands.
  // A named player: "pause YouTube", "skip this on Netflix", "resume VLC".
  const named=s.match(/^(pause|stop|resume|unpause|continue|skip|next|previous|go back on|go back in)(?: (?:the )?(?:video|song|track|music|episode|playback))?(?: (?:on|in))? (youtube(?: music)?|netflix|twitch|soundcloud|prime video|disney\+?|the browser|chrome|edge|firefox|vlc|media player|apple music|amazon music|deezer|tidal)$/);
  if(named){
    const verb=named[1],player=named[2];
    const app=/^(?:vlc)$/.test(player)?'vlc':player==='media player'?'media-player':player==='apple music'?'apple-music':player==='amazon music'?'amazon-music':['deezer','tidal'].includes(player)?player:'browser';
    const key=/^(?:pause)$/.test(verb)?'pause':verb==='stop'?'stop':/^(?:resume|unpause|continue)$/.test(verb)?'play':/^(?:skip|next)$/.test(verb)?'next':'previous';
    return {type:'media',key,app};
  }
  if(/^what(?:'s| is)(?: currently)? playing(?: (?:right )?now)?$|^what (?:song|track|music) is (?:this|playing)$|^who(?:'s| is)? (?:sings|singing|sang|the (?:singer|artist|band)|playing)(?: (?:this|it|that|here|now|right now))?(?: (?:song|track|one|tune))?$|^what(?:'s| is) (?:this|that|the) (?:song|track|tune)(?: called)?$|^(?:name|identify) (?:this|that) (?:song|track|tune)$|^what am i listening to$|^τι (?:παιζει|ακουγεται)(?: τωρα)?$|^ποιο τραγουδι παιζει$/.test(s))return {type:'now-playing'};
  if(rx(`^pause ${MEDIA}$|^(?:παυσε|σταματα προσωρινα) (?:το βιντεο|το podcast|την αναπαραγωγη|την ταινια|το επεισοδιο)$`).test(s))return {type:'media',key:'pause'};
  if(rx(`^(?:resume|play|unpause|continue) ${MEDIA}$|^(?:συνεχισε|παιξε) (?:το βιντεο|το podcast|την αναπαραγωγη|την ταινια|το επεισοδιο)$`).test(s))return {type:'media',key:'play'};
  if(rx(`^(?:next|skip)(?: the| this| that)? (?:video|episode)(?: please)?$|^(?:επομενο (?:βιντεο|επεισοδιο))$`).test(s))return {type:'media',key:'next'};
  if(/^(?:previous|last|go back(?: a| one)?) (?:video|episode)$|^(?:προηγουμενο (?:βιντεο|επεισοδιο))$/.test(s))return {type:'media',key:'previous'};
  if(rx(`^stop ${MEDIA}$|^σταματα (?:το βιντεο|την αναπαραγωγη)$`).test(s))return {type:'media',key:'stop'};
  // Music without a named player goes to whatever is playing now (Windows' active media session),
  // so "pause the music" pauses Spotify, a browser tab or any other player without asking.
  const MUSIC='(?: (?:the |my |this )?(?:music|song|track|audio|playback))?';
  if(rx(`^(?:pause|hold)${MUSIC}(?: please)?$|^(?:pause|stop) (?:playing|the playback)$|^stop (?:the |my |this )?(?:music|song|track|audio)(?: please)?$`).test(s)||/^παυσε(?: (?:τη |την |το )?(?:μουσικη|τραγουδι|αναπαραγωγη))?$|^(?:σταματα|σταματησε) (?:τη |την |το )?(?:μουσικη|τραγουδι|αναπαραγωγη)$|^παυση$/.test(s))return {type:'media',key:'pause'};
  if(rx(`^(?:resume|unpause|continue|keep playing)${MUSIC}(?: please)?$|^(?:continue|resume) playing$`).test(s)||/^(?:συνεχισε)(?: (?:τη |την |το )?(?:μουσικη|τραγουδι|αναπαραγωγη))?$/.test(s))return {type:'media',key:'play'};
  if(/^(?:shut|switch|turn|kill|cut) (?:the |my |this )?(?:music|song)(?: off)?(?: please)?$|^(?:shut|switch|turn) off (?:the |my |this )?(?:music|song)(?: please)?$/.test(s)&&/\boff\b|^(?:kill|cut)/.test(s))return {type:'media',key:'stop'};
  if(/^(?:play\/pause|play pause|toggle (?:the )?(?:music|playback))$/.test(s))return {type:'media',key:'play-pause'};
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
  const extra=Object.keys(step).filter(k=>!['type','key','app',...(step.key==='seek'?['by','at','part']:step.key==='shuffle'||step.key==='repeat'?['mode']:[])].includes(k));
  if(!KEYS.includes(step.key)||extra.length||(step.app!==undefined&&!APPS.includes(step.app)))throw new Error('Choose play, pause, play-pause, next, previous, stop, seek, shuffle or repeat.');
  if(step.key==='seek')return validateSeek(step);
  if(step.key==='shuffle'||step.key==='repeat')return validateMode(step);
  return step.app?{type:'media',key:step.key,app:step.app}:{type:'media',key:step.key};
}
const SENT={'play-pause':'Pressed play/pause','play':'Pressed play','pause':'Pressed pause','next':'Skipped to the next track','previous':'Went back a track','stop':'Stopped playback'};
const HOST_KEY={'play':'play-pause','pause':'play-pause'};
const SESSION_ACTION={'play-pause':'toggle','play':'play','pause':'pause','next':'next','previous':'previous','stop':'stop','seek':'seek','shuffle':'shuffle','repeat':'repeat'};
const verified=(message,state='verified')=>({message,kind:'media',evidence:{state,method:'media-session'}});
const notStarted=message=>Object.assign(new Error(message),{notStarted:true});
async function pressKey(a,{host,signal}){
  await host.call({action:'media',key:HOST_KEY[a.key]||a.key},{signal});
  return {message:`${SENT[a.key]} using the media key. Windows doesn’t confirm what the player did, so check the player if it matters.`,kind:'media',evidence:{state:'handoff',method:'media-key'}};
}
// What Windows said back, in words. Every "done" here was read back from Windows' media session.
function sessionReply(a,{outcome,session,seek,mode}){
  const what=describe(session),app=session?appName(session.app):'';
  switch(outcome){
    // “Undo that” goes back to the exact spot.
    case 'sought':return {...verified(seekMessage(a,seek,what)),undo:{type:'media',key:'seek',at:Math.round(seek.from/1000),...(a.app?{app:a.app}:{})}};
    case 'mode':return {...verified(modeMessage(a,mode,app,what),mode.from===mode.to?'unchanged':'verified'),...(mode.from===mode.to?{}:{undo:{type:'media',key:a.key,mode:mode.from,...(a.app?{app:a.app}:{})}})};
    case 'live':throw notStarted(`${what} has no timeline to move in. It may be a live stream.`);
    case 'paused':return verified(`Paused ${what}.`);
    case 'playing':return verified(`Playing ${what}.`);
    case 'stopped':return verified(`Stopped ${what}.`);
    case 'track-changed':return verified(`Now playing ${what}.`);
    case 'track-restarted':return verified(`Restarted ${what}.`);
    case 'already-paused':return verified(session?`Nothing is playing. ${app} is paused.`:'Nothing is playing right now.','unchanged');
    case 'already-stopped':return verified(session?`Nothing is playing. ${app} is already stopped.`:'Nothing is playing right now.','unchanged');
    case 'already-playing':return verified(`Already playing ${what}.`,'unchanged');
    case 'no-session':
      if(a.key==='pause'||a.key==='stop')return verified(a.app?'That player isn’t playing anything Windows can see.':'Nothing is playing right now.','unchanged');
      throw notStarted(a.app?'That player isn’t playing anything Windows can see. Start it there first.':'There’s nothing to control: no player has shared its media with Windows. Start something playing, or say “Play … on Spotify”.');
    case 'unavailable':if(a.mode)throw notStarted(`${app||'The player'} doesn’t let other apps change ${a.key} right now. Use its own ${a.key} button.`);throw notStarted(`${app||'The player'} doesn’t allow ${a.key==='next'?'skipping ahead':a.key==='previous'?'going back':a.key==='stop'?'stopping':a.key==='pause'?'pausing':a.key==='seek'?'other apps to move it':'that'} right now.`);
    case 'rejected':throw notStarted(`${app||'The player'} declined the request. Nothing changed.`);
    default:return {message:`${app||'The player'} accepted the request. Windows didn’t confirm the result yet, so check the player if it matters.`,kind:'media',evidence:{state:'handoff',method:'media-session'}};
  }
}
async function runMedia(action,{host,signal,session=mediaSession}){
  const a=validateMediaStep(action);
  if(a.type==='now-playing')return nowPlaying({host,signal,session});
  let result;
  try{result=await session(SESSION_ACTION[a.key],{app:a.app||'',signal,...(a.key==='seek'?{seek:a}:{}),...(a.mode?{mode:a.mode}:{})});}
  catch(error){
    // Windows' media sessions are out of reach (not Windows, PowerShell missing): fall back to a key.
    if(error?.unavailable&&(a.key==='seek'||a.mode))throw notStarted(`Windows can’t reach the player right now, so nothing was ${a.mode?'changed':'moved'}.`);
    if(error?.unavailable&&!a.app&&host)return pressKey(a,{host,signal});
    throw error;
  }
  return sessionReply(a,result);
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
async function nowPlaying({host,signal,session=mediaSession}){
  // The title and artist the player itself gives Windows; a paused player is reported as paused.
  try{const message=nowPlayingMessage(await session('status',{signal}));if(message)return {message,kind:'media',evidence:{state:'verified',method:'media-session'}};}
  catch(error){signal?.throwIfAborted();}
  if(!host)return {message:'Nothing is playing right now.',kind:'media',evidence:{state:'verified',method:'media-session'}};
  const {windows=[]}=await host.call({action:'apps'},{signal});
  const found=playingFrom(windows);
  return {message:found.length?`From the open windows:\n${found.join('\n')}`:'I can’t see anything playing. Talby reads Spotify, VLC, and YouTube, Netflix, SoundCloud or Twitch when they’re the active browser tab.',kind:'media',evidence:{state:'verified',method:'win32-window-state'}};
}
module.exports={parseMediaCommand,validateMediaStep,runMedia,playingFrom,sessionReply,KEYS,APPS};
