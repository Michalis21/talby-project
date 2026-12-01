'use strict';
// Play, pause and skip for whatever is playing (videos, podcasts, any player), using
// the keyboard's media keys through TalbySystemHost. "What's playing?" reads the
// titles of Spotify, browser and player windows; Talby never listens to the audio.
const fold=v=>String(v).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const KEYS=Object.freeze(['play-pause','next','previous','stop']);
// Songs and music keep their existing flow (Spotify follow-ups, or Talby asks which player).
// Media keys cover videos, podcasts and other players.
const MEDIA='(?:the )?(?:video|media|playback|podcast|movie|film|episode|player)';

function parseMediaCommand(clean){
  if(typeof clean!=='string')return null;
  const s=fold(clean).replace(/[.!?;]+$/,'');
  if(/spotify/.test(s))return null; // Spotify has its own verified commands.
  if(/^what(?:'s| is)(?: currently)? playing(?: (?:right )?now)?$|^what (?:song|track|music) is (?:this|playing)$|^τι (?:παιζει|ακουγεται)(?: τωρα)?$|^ποιο τραγουδι παιζει$/.test(s))return {type:'now-playing'};
  if(new RegExp(`^(?:pause|resume|play|unpause|continue) ${MEDIA}$|^(?:παυσε|σταματα προσωρινα|συνεχισε|παιξε) (?:το βιντεο|το podcast|την αναπαραγωγη|την ταινια|το επεισοδιο)$`).test(s))return {type:'media',key:'play-pause'};
  if(new RegExp(`^(?:next|skip)(?: the| this| that)? (?:video|episode)(?: please)?$|^(?:επομενο (?:βιντεο|επεισοδιο))$`).test(s))return {type:'media',key:'next'};
  if(/^(?:previous|last|go back(?: a| one)?) (?:video|episode)$|^(?:προηγουμενο (?:βιντεο|επεισοδιο))$/.test(s))return {type:'media',key:'previous'};
  if(new RegExp(`^stop ${MEDIA}$|^σταματα (?:το βιντεο|την αναπαραγωγη)$`).test(s))return {type:'media',key:'stop'};
  // Music without a named player goes to whatever is playing now (Windows' active media session),
  // so "pause the music" pauses Spotify, a browser tab or any other player without asking.
  const MUSIC='(?: (?:the |my |this )?(?:music|song|track|audio|playback))?';
  if(new RegExp(`^(?:pause|hold)${MUSIC}(?: please)?$|^(?:pause|stop) (?:playing|the playback)$|^stop (?:the |my |this )?(?:music|song|track|audio)(?: please)?$`).test(s)||/^παυσε(?: (?:τη |την |το )?(?:μουσικη|τραγουδι|αναπαραγωγη))?$|^(?:σταματα|σταματησε) (?:τη |την |το )?(?:μουσικη|τραγουδι|αναπαραγωγη)$|^παυση$/.test(s))return {type:'media',key:'play-pause'};
  if(new RegExp(`^(?:resume|unpause|continue|keep playing)${MUSIC}(?: please)?$|^(?:continue|resume) playing$`).test(s)||/^(?:συνεχισε)(?: (?:τη |την |το )?(?:μουσικη|τραγουδι|αναπαραγωγη))?$/.test(s))return {type:'media',key:'play-pause'};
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
const SENT={'play-pause':'Pressed play/pause','next':'Skipped to the next track','previous':'Went back a track','stop':'Stopped playback'};
async function runMedia(action,{host,signal}){
  const a=validateMediaStep(action);
  if(a.type==='now-playing')return nowPlaying({host,signal});
  await host.call({action:'media',key:a.key},{signal});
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
async function nowPlaying({host,signal}){
  const {windows=[]}=await host.call({action:'apps'},{signal});
  const found=playingFrom(windows);
  return {message:found.length?`From the open windows:\n${found.join('\n')}`:'I can’t see anything playing. Talby reads Spotify, VLC, and YouTube, Netflix, SoundCloud or Twitch when they’re the active browser tab.',kind:'media',evidence:{state:'verified',method:'win32-window-state'}};
}
module.exports={parseMediaCommand,validateMediaStep,runMedia,playingFrom,KEYS};
