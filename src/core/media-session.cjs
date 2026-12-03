'use strict';
// Any player, confirmed. Windows keeps one "media session" per app that plays something
// (Spotify, a YouTube tab in Chrome or Edge, VLC, Media Player, podcasts…), with its title,
// artist and play state. Talby reads and controls that session directly, so "pause the music"
// works on whatever is playing and Windows confirms the new state. Nothing is listened to or
// recorded: only the title, artist, app and state that Windows already shows in its own
// volume flyout are read, and only when the person asks.
// When this Windows has no media sessions (older builds, some servers) callers fall back to
// media keys and window titles.
const path=require('node:path');

const ACTIONS=Object.freeze(['read','play','pause','play-pause','next','previous','stop']);
const powershell=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
// Shares Spotify's spare, already-started PowerShell (closed when Talby quits), so a media request
// after the first one skips PowerShell's start-up and one idle helper serves both.
const defaultRun=(binary,args,options)=>require('./spotify-media.cjs').warmShell.run(binary,args,options);

// Friendly names for the session's app id (an exe name or a Store app id).
const APPS=[[/spotify/i,'Spotify'],[/chrome/i,'Chrome'],[/msedge|microsoftedge/i,'Edge'],[/firefox|^308046B0AF4A39CB$/i,'Firefox'],[/brave/i,'Brave'],[/opera/i,'Opera'],[/vivaldi/i,'Vivaldi'],
  [/vlc/i,'VLC'],[/ZuneMusic|Media\.?Player/i,'Media Player'],[/ZuneVideo/i,'Films & TV'],[/AppleMusic|itunes/i,'Apple Music'],[/foobar/i,'foobar2000'],[/discord/i,'Discord'],
  [/tidal/i,'TIDAL'],[/deezer/i,'Deezer'],[/amazon.*music/i,'Amazon Music'],[/audible/i,'Audible'],[/winamp/i,'Winamp'],[/musicbee/i,'MusicBee'],[/aimp/i,'AIMP'],[/potplayer/i,'PotPlayer'],[/mpc-?hc|mpc-?be/i,'MPC']];
function appName(id){
  const raw=String(id||'').trim();if(!raw)return 'a player';
  for(const [pattern,name] of APPS)if(pattern.test(raw))return name;
  const base=raw.split('!')[0].split('\\').pop().replace(/\.exe$/i,'').replace(/_[a-z0-9]{13}$/i,'').split('.').pop();
  return base?base.slice(0,40):'a player';
}

// One script reads every session, optionally acts on the chosen one, then reads its state back.
// The chosen session is the one that is playing (newest first), else Windows' current session.
function script(action){
  return `
$ErrorActionPreference='Stop'
try{
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$managerType=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
$propsType=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties,Windows.Media.Control,ContentType=WindowsRuntime]
}catch{ '{"unsupported":true}'; exit 0 }
$asTask=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.IsGenericMethodDefinition -and $_.GetParameters().Length -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\x601'
} | Select-Object -First 1
function Await-Result($operation,$type){
  $task=$asTask.MakeGenericMethod($type).Invoke($null,@($operation))
  if(-not $task.Wait(3000)){throw 'timeout'}
  $task.GetAwaiter().GetResult()
}
function Describe($s){
  $title='';$artist=''
  try{$p=Await-Result ($s.TryGetMediaPropertiesAsync()) $propsType;$title=[string]$p.Title;$artist=[string]$p.Artist}catch{}
  $info=$s.GetPlaybackInfo();$c=$info.Controls
  [ordered]@{app=[string]$s.SourceAppUserModelId;title=$title;artist=$artist;status=[string]$info.PlaybackStatus;
    canPlay=[bool]$c.IsPlayEnabled;canPause=[bool]$c.IsPauseEnabled;canNext=[bool]$c.IsNextEnabled;canPrevious=[bool]$c.IsPreviousEnabled;canStop=[bool]$c.IsStopEnabled}
}
$manager=Await-Result ($managerType::RequestAsync()) $managerType
$all=@($manager.GetSessions())
$current=$manager.GetCurrentSession()
$target=@($all | Where-Object { $_.GetPlaybackInfo().PlaybackStatus -eq 'Playing' } | Select-Object -Last 1)
$target=if($target.Count){$target[0]}elseif($current){$current}elseif($all.Count){$all[-1]}else{$null}
$sessions=@($all | ForEach-Object { $d=Describe $_; $d.chosen=($target -and $_.SourceAppUserModelId -eq $target.SourceAppUserModelId); $d })
$action='${action}'
$result=[ordered]@{sessions=$sessions;outcome='read'}
if($action -ne 'read'){
  if(-not $target){ $result.outcome='no-session' }
  else{
    $before=Describe $target
    $want=switch($action){'play-pause'{ if($before.status -eq 'Playing'){'pause'}else{'play'} } default{$action}}
    $key=($before.title,$before.artist) -join '|'
    if($want -eq 'pause' -and $before.status -ne 'Playing'){ $result.outcome='already-paused' }
    elseif($want -eq 'play' -and $before.status -eq 'Playing'){ $result.outcome='already-playing' }
    else{
      $allowed=switch($want){'play'{$before.canPlay}'pause'{$before.canPause}'next'{$before.canNext}'previous'{$before.canPrevious}'stop'{$before.canStop -or $before.canPause}}
      if(-not $allowed){ $result.outcome='unavailable' }
      else{
        $op=switch($want){'play'{$target.TryPlayAsync()}'pause'{$target.TryPauseAsync()}'next'{$target.TrySkipNextAsync()}'previous'{$target.TrySkipPreviousAsync()}'stop'{ if($before.canStop){$target.TryStopAsync()}else{$target.TryPauseAsync()} }}
        if(-not (Await-Result $op ([bool]))){ $result.outcome='rejected' }
        else{
          $result.outcome='accepted'
          for($i=0;$i -lt 12;$i++){
            Start-Sleep -Milliseconds 100
            $now=Describe $target
            if($want -eq 'pause' -and $now.status -ne 'Playing'){ $result.outcome='confirmed'; break }
            if($want -eq 'stop' -and $now.status -ne 'Playing'){ $result.outcome='confirmed'; break }
            if($want -eq 'play' -and $now.status -eq 'Playing'){ $result.outcome='confirmed'; break }
            if($want -in @('next','previous') -and (($now.title,$now.artist) -join '|') -cne $key -and $now.title){ $result.outcome='confirmed'; break }
          }
        }
      }
      $result.after=Describe $target
    }
    $result.want=$want;$result.before=$before
  }
}
$result | ConvertTo-Json -Depth 4 -Compress
`;
}

function clean(text,max=120){return String(text||'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);}
function normalize(session){
  if(!session||typeof session!=='object')return null;
  return {app:appName(session.app),title:clean(session.title),artist:clean(session.artist,80),status:['Playing','Paused','Stopped','Closed','Opened','Changing'].includes(session.status)?session.status:'Unknown',
    chosen:Boolean(session.chosen),canPlay:!!session.canPlay,canPause:!!session.canPause,canNext:!!session.canNext,canPrevious:!!session.canPrevious,canStop:!!session.canStop};
}
// "“One More Time” by Daft Punk" or the app name when the player shares no title.
function label(s){
  if(!s?.title)return '';
  return s.artist&&!s.title.toLowerCase().includes(s.artist.toLowerCase())?`“${s.title}” by ${s.artist}`:`“${s.title}”`;
}

async function querySessions(action='read',{signal,runProcess=defaultRun,platform=process.platform}={}){
  if(!ACTIONS.includes(action))throw new Error('Unsupported media action.');
  if(platform!=='win32')return {unsupported:true,sessions:[]};
  signal?.throwIfAborted();
  let stdout;
  try{({stdout}=await runProcess(powershell,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script(action),'utf16le').toString('base64')],{windowsHide:true,timeout:9000,maxBuffer:65536,signal,encoding:'utf8'}));}
  catch(error){signal?.throwIfAborted();return {unsupported:true,failed:true,sessions:[],mayHaveRun:action!=='read'};}
  let data;try{data=JSON.parse(String(stdout).trim()||'{}');}catch{return {unsupported:true,failed:true,sessions:[],mayHaveRun:action!=='read'};}
  if(data.unsupported)return {unsupported:true,sessions:[]};
  const sessions=(Array.isArray(data.sessions)?data.sessions:data.sessions?[data.sessions]:[]).map(normalize).filter(Boolean).slice(0,8);
  return {sessions,outcome:String(data.outcome||'read'),want:data.want,before:normalize(data.before),after:normalize(data.after)};
}

const DONE={pause:'Paused',play:'Playing',stop:'Stopped',next:'Skipped to the next track',previous:'Went back a track'};
// Turns a control result into Talby's answer. Returns null when the caller should fall back to media keys.
function describeControl(r){
  if(!r||r.unsupported)return null;
  if(r.outcome==='no-session')return null;
  const s=r.after||r.before,where=s?` in ${s.app}`:'',what=label(s);
  const verified=(message,committed=true)=>({message,kind:'media',committed,evidence:{state:committed?'verified':'unchanged',method:'media-session'}});
  if(r.outcome==='already-paused')return verified(`Nothing is playing${where}${what?` (${what} is paused)`:''}, so there was nothing to pause.`,false);
  if(r.outcome==='already-playing')return verified(`${what||'It'} is already playing${where}.`,false);
  if(r.outcome==='unavailable')return {message:`${s?.app||'The player'} doesn’t allow that right now${what?` for ${what}`:''}. Try the control in the player itself.`,kind:'media',committed:false,evidence:{state:'unchanged',method:'media-session'}};
  if(r.outcome==='rejected')return {message:`${s?.app||'The player'} declined the request. Nothing changed.`,kind:'media',committed:false,evidence:{state:'unchanged',method:'media-session'}};
  const want=r.want;
  if(r.outcome==='confirmed'){
    if(want==='next'||want==='previous')return verified(`${DONE[want]}${where}${what?`: now ${what}`:''}.`);
    return verified(`${DONE[want]}${what?` ${what}`:''}${where}.`);
  }
  // Accepted but not seen yet: honest handoff wording.
  return {message:`${s?.app||'The player'} accepted the ${want==='play'?'play':want} request. Windows hasn’t shown the change yet, so check the player if it matters.`,kind:'media',committed:true,evidence:{state:'handoff',method:'media-session'}};
}

function describeSessions(sessions){
  const shown=sessions.filter(s=>s.title||s.status==='Playing');
  const order=s=>(s.status==='Playing'?0:1)+(s.chosen?0:0.5);
  return [...shown].sort((a,b)=>order(a)-order(b)).slice(0,5).map(s=>`${label(s)||'Something'} in ${s.app}${s.status==='Playing'?'':s.status==='Paused'?' (paused)':''}`);
}
module.exports={querySessions,describeControl,describeSessions,appName,label,ACTIONS,script};
