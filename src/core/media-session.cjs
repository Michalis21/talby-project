'use strict';
// Any player that shows up in the Windows media flyout (Spotify, YouTube or Netflix in a browser,
// Apple Music, VLC, Media Player, podcasts...) is controlled through Windows' own media sessions
// (GlobalSystemMediaTransportControls), and every change is read back from Windows before Talby
// says it happened. "Pause" only ever pauses, so it can't start music that was already paused,
// which a media key would. Talby never listens to the audio: it reads the title and artist the
// player itself gives Windows.
const path=require('node:path');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const {MODES}=require('./media-modes.cjs');
const {WarmPowerShell}=require('./warm-powershell.cjs');

const ACTIONS=Object.freeze(['status','play','pause','toggle','next','previous','stop','seek','shuffle','repeat','place']);
// Players a person can name: "pause YouTube" means the browser session, whichever browser it is.
const APP_TARGETS=Object.freeze({
  browser:'^(?:chrome|msedge|microsoftedge|firefox|308046b0af4a39cb|brave|opera|vivaldi|arc)(?:\\.exe)?$|^(?:chrome|msedge|brave|vivaldi|opera)\\b|microsoft\\.microsoftedge',
  spotify:'^spotify(?:\\.exe)?$|spotifyab\\.spotifymusic',
  vlc:'^vlc(?:\\.exe)?$|videolan',
  'media-player':'microsoft\\.zunemusic|microsoft\\.zunevideo|microsoft\\.media',
  'apple-music':'appleinc\\.applemusic|^itunes(?:\\.exe)?$',
  'amazon-music':'amazonmobilellc\\.amazonmusic|^amazon music(?:\\.exe)?$',
  deezer:'deezer',tidal:'tidal'
});
const APP_NAMES=[
  [/^308046b0af4a39cb$|firefox/i,'Firefox'],[/msedge|microsoftedge/i,'Edge'],[/^chrome(?:\.exe)?$|chrome/i,'Chrome'],[/brave/i,'Brave'],[/opera/i,'Opera'],[/vivaldi/i,'Vivaldi'],
  [/spotify/i,'Spotify'],[/zunemusic/i,'Media Player'],[/zunevideo/i,'Films & TV'],[/applemusic|itunes/i,'Apple Music'],[/amazonmusic|amazon music/i,'Amazon Music'],
  [/vlc|videolan/i,'VLC'],[/deezer/i,'Deezer'],[/tidal/i,'TIDAL'],[/foobar/i,'foobar2000'],[/musicbee/i,'MusicBee'],[/winamp/i,'Winamp']
];
// "Spotify.exe", "SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify" or "C:\…\Player.exe" → a name people know.
function appName(aumid){
  const id=String(aumid||'').trim();if(!id)return 'a player';
  for(const [pattern,name] of APP_NAMES)if(pattern.test(id))return name;
  const tail=id.split(/[\\/]/).at(-1).split('!').at(-1).replace(/\.exe$/i,'').replace(/_[a-z0-9]{13}$/i,'');
  const name=tail.split('.').filter(Boolean).at(-1)||tail;
  return name.length>1&&name.length<=40?name:'a player';
}
const clip=(value,max)=>{const s=String(value||'').replace(/[\u0000-\u001f\u007f]+/g,' ').replace(/\s+/g,' ').trim();return s.length>max?s.slice(0,max-1).trimEnd()+'…':s;};
// Browsers often give the site as the artist ("YouTube"); it reads better as the place.
function describe(session){
  if(!session)return '';
  const title=clip(session.title,120),artist=clip(session.artist,80),app=appName(session.app);
  if(!title)return app;
  return `“${title}”${artist&&artist.toLowerCase()!==title.toLowerCase()?` by ${artist}`:''} in ${app}`;
}
function normalizeSession(raw){
  if(!raw||typeof raw!=='object')return null;
  const status=['Playing','Paused','Stopped','Changing','Opened','Closed'].includes(raw.status)?raw.status:'Unknown';
  return {app:clip(raw.app,200),status,title:clip(raw.title,200),artist:clip(raw.artist,200),album:clip(raw.album,200)};
}

const powershell=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
const warmShell=new WarmPowerShell({binary:powershell,fallback:promisify(execFile)});
const b64=value=>Buffer.from(String(value||''),'utf8').toString('base64');

function script(action,pattern,seek={},mode=''){
  return `
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$managerType=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
$propsType=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties,Windows.Media.Control,ContentType=WindowsRuntime]
$asTask=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.IsGenericMethodDefinition -and $_.GetParameters().Length -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\x601'
} | Select-Object -First 1
function Await-Result($operation,$type){
  $task=$asTask.MakeGenericMethod($type).Invoke($null,@($operation))
  if(-not $task.Wait(4000)){throw 'Windows media request timed out.'}
  $task.GetAwaiter().GetResult()
}
$action='${action}'
$by=${seek.by==null?'$null':Math.round(seek.by*1000)}
$at=${seek.at==null?'$null':Math.round(seek.at*1000)}
$part=${seek.part==null?'$null':Number(seek.part)}
$want='${mode}'
$pattern=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64(pattern)}'))
$manager=Await-Result ($managerType::RequestAsync()) $managerType
$all=@($manager.GetSessions())
if($pattern){ $all=@($all | Where-Object { $_.SourceAppUserModelId -match $pattern }) }
function Props($s){ try{ Await-Result ($s.TryGetMediaPropertiesAsync()) $propsType }catch{ $null } }
function Describe($s){
  $p=Props $s
  [ordered]@{app=[string]$s.SourceAppUserModelId;status=[string]$s.GetPlaybackInfo().PlaybackStatus;title=[string]$p.Title;artist=[string]$p.Artist;album=[string]$p.AlbumTitle}
}
function Track-Key($s){ $p=Props $s; if($p -and $p.Title){ return (ConvertTo-Json -InputObject @($p.Title,$p.Artist,$p.AlbumTitle) -Compress) }; '' }
function Emit($outcome,$s){
  $o=[ordered]@{outcome=$outcome}
  if($s){ $o.session=Describe $s }
  ConvertTo-Json -InputObject $o -Compress -Depth 4
  exit 0
}
$current=$null
try{ $current=$manager.GetCurrentSession() }catch{}
$currentId=if($current){ [string]$current.SourceAppUserModelId }else{ '' }
if($action -eq 'status'){
  $list=@($all | ForEach-Object { Describe $_ })
  ConvertTo-Json -InputObject ([ordered]@{outcome='status';current=$currentId;sessions=$list}) -Compress -Depth 4
  exit 0
}
if($all.Count -eq 0){ Emit 'no-session' $null }
$playing=@($all | Where-Object { $_.GetPlaybackInfo().PlaybackStatus -eq 'Playing' })
# Windows' own choice (the media flyout's session) wins when it fits; a playing session beats a paused one.
$pick=$null
if($action -eq 'play'){
  if($playing.Count -gt 0){ Emit 'already-playing' $playing[0] }
  $pick=@($all | Where-Object { $_.SourceAppUserModelId -eq $currentId })[0]
  if(-not $pick){ $pick=@($all | Where-Object { $_.GetPlaybackInfo().PlaybackStatus -eq 'Paused' })[0] }
  if(-not $pick){ $pick=$all[0] }
}else{
  if($playing.Count -gt 0){
    $pick=@($playing | Where-Object { $_.SourceAppUserModelId -eq $currentId })[0]
    if(-not $pick){ $pick=$playing[0] }
  }else{
    if($action -eq 'pause'){ Emit 'already-paused' (@($all | Where-Object { $_.SourceAppUserModelId -eq $currentId })[0]) }
    if($action -eq 'stop'){ Emit 'already-stopped' (@($all | Where-Object { $_.SourceAppUserModelId -eq $currentId })[0]) }
    $pick=@($all | Where-Object { $_.SourceAppUserModelId -eq $currentId })[0]
    if(-not $pick){ $pick=$all[0] }
  }
}
$info=$pick.GetPlaybackInfo()
$controls=$info.Controls
$allowed=switch($action){
  'play'{ $controls.IsPlayEnabled }
  'pause'{ $controls.IsPauseEnabled }
  'toggle'{ $controls.IsPlayPauseToggleEnabled -or $controls.IsPlayEnabled -or $controls.IsPauseEnabled }
  'next'{ $controls.IsNextEnabled }
  'previous'{ $controls.IsPreviousEnabled }
  'stop'{ $controls.IsStopEnabled -or $controls.IsPauseEnabled }
  'seek'{ $controls.IsPlaybackPositionEnabled }
  'shuffle'{ $controls.IsShuffleEnabled }
  'repeat'{ $controls.IsRepeatEnabled }
}
# Players tell Windows their place only now and then, so while playing the time since then is added.
function Place($s){
  $t=$s.GetTimelineProperties();$ms=$t.Position.TotalMilliseconds;$i=$s.GetPlaybackInfo()
  if([string]$i.PlaybackStatus -eq 'Playing' -and $t.LastUpdatedTime.Year -gt 2000){
    $rate=1.0;if($i.PlaybackRate){ $rate=[double]$i.PlaybackRate }
    $ms+=[Math]::Max(0,([DateTimeOffset]::UtcNow-$t.LastUpdatedTime).TotalMilliseconds)*$rate
  }
  $end=$t.EndTime.TotalMilliseconds;if($end -gt 0){ $ms=[Math]::Min($ms,$end) }
  [double]$ms
}
if($action -eq 'place'){
  $t=$pick.GetTimelineProperties();$start=$t.StartTime.TotalMilliseconds;$end=$t.EndTime.TotalMilliseconds
  ConvertTo-Json -InputObject ([ordered]@{outcome='place';session=(Describe $pick);at=[long]((Place $pick)-$start);end=[long][Math]::Max(0,$end-$start)}) -Compress -Depth 4
  exit 0
}
if($action -eq 'seek'){
  $t=$pick.GetTimelineProperties();$start=$t.StartTime.TotalMilliseconds;$end=$t.EndTime.TotalMilliseconds
  if($end -le $start){ Emit 'live' $pick }
  if(-not $allowed){ Emit 'unavailable' $pick }
  $from=Place $pick
  $target=if($null -ne $by){ $from+$by }elseif($null -ne $at){ $start+$at }else{ $start+($end-$start)*$part }
  # Never past the end by a hair: many players would jump to the next item.
  $target=[Math]::Max($start,[Math]::Min([Math]::Max($start,$end-1000),$target))
  $stamp=$t.LastUpdatedTime
  if(-not (Await-Result ($pick.TryChangePlaybackPositionAsync([long]($target*10000))) ([bool]))){ Emit 'rejected' $pick }
  for($i=0;$i -lt 20;$i++){
    $now=$pick.GetTimelineProperties()
    if($now.LastUpdatedTime -ne $stamp -or $now.Position -ne $t.Position){
      $to=Place $pick
      if([Math]::Abs($to-$target) -lt 4000){
        ConvertTo-Json -InputObject ([ordered]@{outcome='sought';session=(Describe $pick);seek=[ordered]@{from=[long]($from-$start);to=[long]($to-$start);length=[long]($end-$start)}}) -Compress -Depth 4
        exit 0
      }
    }
    Start-Sleep -Milliseconds 100
  }
  Emit 'accepted' $pick
}
if(-not $allowed){ Emit 'unavailable' $pick }
if($action -in @('shuffle','repeat')){
  function Mode-Of($s){
    $i=$s.GetPlaybackInfo()
    if($action -eq 'shuffle'){ if($i.IsShuffleActive -eq $true){ 'on' }else{ 'off' } }
    else{ switch([string]$i.AutoRepeatMode){ 'Track'{ 'one' } 'List'{ 'all' } default{ 'off' } } }
  }
  $was=Mode-Of $pick;$now=$was
  if($was -ne $want){
    $done=if($action -eq 'shuffle'){ Await-Result ($pick.TryChangeShuffleActiveAsync($want -eq 'on')) ([bool]) }else{
      $modes=[Windows.Media.MediaPlaybackAutoRepeatMode,Windows.Media,ContentType=WindowsRuntime]
      Await-Result ($pick.TryChangeAutoRepeatModeAsync([Enum]::Parse($modes,$(switch($want){ 'one'{ 'Track' } 'all'{ 'List' } default{ 'None' } })))) ([bool])
    }
    if(-not $done){ Emit 'rejected' $pick }
    for($i=0;$i -lt 20 -and $now -ne $want;$i++){ Start-Sleep -Milliseconds 80;$now=Mode-Of $pick }
    if($now -ne $want){ Emit 'accepted' $pick }
  }
  ConvertTo-Json -InputObject ([ordered]@{outcome='mode';session=(Describe $pick);mode=[ordered]@{from=$was;to=$now}}) -Compress -Depth 4
  exit 0
}
$before=Track-Key $pick
$beforeStatus=[string]$info.PlaybackStatus
$beforePosition=0
try{ $beforePosition=$pick.GetTimelineProperties().Position.TotalMilliseconds }catch{}
# A player without a Stop control (most browsers) is paused instead: same result for the person.
$ok=switch($action){
  'play'{ Await-Result ($pick.TryPlayAsync()) ([bool]) }
  'pause'{ Await-Result ($pick.TryPauseAsync()) ([bool]) }
  'toggle'{ Await-Result ($pick.TryTogglePlayPauseAsync()) ([bool]) }
  'next'{ Await-Result ($pick.TrySkipNextAsync()) ([bool]) }
  'previous'{ Await-Result ($pick.TrySkipPreviousAsync()) ([bool]) }
  'stop'{ if($controls.IsStopEnabled){ Await-Result ($pick.TryStopAsync()) ([bool]) }else{ Await-Result ($pick.TryPauseAsync()) ([bool]) } }
}
if(-not $ok){ Emit 'rejected' $pick }
for($i=0;$i -lt 14;$i++){
  $state=[string]$pick.GetPlaybackInfo().PlaybackStatus
  if($action -eq 'pause' -and $state -eq 'Paused'){ Emit 'paused' $pick }
  if($action -eq 'stop' -and $state -in @('Stopped','Paused','Closed')){ Emit 'stopped' $pick }
  if($action -eq 'play' -and $state -eq 'Playing'){ Emit 'playing' $pick }
  if($action -eq 'toggle' -and $state -ne $beforeStatus -and $state -in @('Playing','Paused')){ Emit $(if($state -eq 'Playing'){'playing'}else{'paused'}) $pick }
  if($action -in @('next','previous')){
    $now=Track-Key $pick
    if($now -and $now -cne $before){ Emit 'track-changed' $pick }
    if($action -eq 'previous' -and $beforePosition -ge 3500){
      try{ if($pick.GetTimelineProperties().Position.TotalMilliseconds -lt 1500){ Emit 'track-restarted' $pick } }catch{}
    }
  }
  Start-Sleep -Milliseconds 120
}
Emit 'accepted' $pick
`;
}

// Runs one request against Windows' media sessions. Resolves {outcome, session?, sessions?}.
// Throws {unavailable:true} when Windows' media sessions can't be reached at all, so the caller
// can fall back to a media key; throws {mayHaveRun:true} when the request may have reached the player.
async function mediaSession(action,{app='',seek,mode='',signal,runProcess=(b,a,o)=>warmShell.run(b,a,o),platform=process.platform}={}){
  if(!ACTIONS.includes(action))throw new Error('Unsupported media request.');
  if(app&&!Object.hasOwn(APP_TARGETS,app))throw new Error('Unsupported player.');
  if(action==='shuffle'||action==='repeat'?!MODES[action].includes(mode):mode)throw new Error('Unsupported media request.');
  if(platform!=='win32')throw Object.assign(new Error('Media sessions need Windows.'),{unavailable:true});
  signal?.throwIfAborted();
  let stdout;
  try{
    ({stdout}=await runProcess(powershell,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script(action,app?APP_TARGETS[app]:'',seek,mode),'utf16le').toString('base64')],{windowsHide:true,timeout:9000,maxBuffer:64*1024,signal,encoding:'utf8'}));
  }catch(error){
    signal?.throwIfAborted();
    if(action==='status'||action==='place')throw Object.assign(new Error('Windows didn’t answer the media request.'),{unavailable:true,cause:error});
    throw Object.assign(new Error('Windows didn’t confirm the media request. Check your player before trying again.'),{mayHaveRun:true,cause:error});
  }
  let value;
  try{value=JSON.parse(String(stdout).trim().split(/\r?\n/).at(-1));}catch{throw Object.assign(new Error('Windows gave an unreadable media answer.'),{unavailable:action==='status',mayHaveRun:action!=='status'});}
  const outcome=typeof value?.outcome==='string'?value.outcome:'';
  if(outcome==='status')return {outcome,current:clip(value.current,200),sessions:(Array.isArray(value.sessions)?value.sessions:[]).map(normalizeSession).filter(Boolean).slice(0,12)};
  if(outcome==='place'){
    const at=Number(value.at),end=Number(value.end),ok=Number.isFinite(at)&&at>=0&&Number.isFinite(end)&&end>0;
    return {outcome,session:normalizeSession(value.session),at:ok?Math.min(at,end):0,end:ok?end:0};
  }
  if(outcome==='sought'){
    const place=Object.fromEntries(['from','to','length'].map(k=>[k,Number(value.seek?.[k])]));
    if(Object.values(place).some(n=>!Number.isFinite(n)||n<0))throw Object.assign(new Error('Windows gave an unreadable media answer.'),{mayHaveRun:true});
    return {outcome,session:normalizeSession(value.session),seek:place};
  }
  if(outcome==='mode'){
    const {from,to}=value.mode||{};
    if(!MODES[action]?.includes(from)||to!==mode)throw Object.assign(new Error('Windows gave an unreadable media answer.'),{mayHaveRun:true});
    return {outcome,session:normalizeSession(value.session),mode:{from,to}};
  }
  return {outcome,session:normalizeSession(value.session)};
}

// What's playing, newest-first as Windows ranks it: playing sessions first, then paused ones.
function nowPlayingMessage(status){
  const sessions=(status?.sessions||[]).filter(s=>s.title||s.status==='Playing');
  if(!sessions.length)return null;
  const rank=s=>s.status==='Playing'?0:s.app===status.current?1:2;
  const lines=[...sessions].sort((a,b)=>rank(a)-rank(b)).slice(0,4).map(s=>{
    const what=s.title?`“${clip(s.title,120)}”${s.artist&&s.artist.toLowerCase()!==s.title.toLowerCase()?` by ${clip(s.artist,80)}`:''}`:'something';
    return `${s.status==='Playing'?'Now playing':s.status==='Paused'?'Paused':'Open'} in ${appName(s.app)}: ${what}.`;
  });
  return lines.join('\n');
}

module.exports={mediaSession,nowPlayingMessage,appName,describe,ACTIONS,APP_TARGETS,warmShell,_script:script};
