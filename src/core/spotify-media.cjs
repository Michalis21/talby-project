'use strict';
const path=require('node:path');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const {spotifyDestination,mediaActions}=require('./spotify-command.cjs');
// Spotify scripts reuse a spare, already-started PowerShell after the first request (see warm-powershell.cjs).
const {WarmPowerShell}=require('./warm-powershell.cjs');
const warmShell=new WarmPowerShell({binary:path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe'),fallback:promisify(execFile)});
const run=(binary,args,options)=>warmShell.run(binary,args,options);
const methods=Object.freeze({play:'TryPlayAsync',pause:'TryPauseAsync',next:'TrySkipNextAsync',previous:'TrySkipPreviousAsync'});
const capability=Object.freeze({play:'IsPlayEnabled',pause:'IsPauseEnabled',next:'IsNextEnabled',previous:'IsPreviousEnabled'});

async function controlSpotify(action,signal,expectedTitle='',runProcess=run){
  if(process.platform!=='win32')throw new Error('Spotify playback controls require Windows.');
  if(!(action==='observe'&&expectedTitle)&&!mediaActions.includes(action))throw new Error('Unsupported Spotify playback action.');
  signal?.throwIfAborted();
  const script=`
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$managerType=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
$asTask=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.IsGenericMethodDefinition -and $_.GetParameters().Length -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\x601'
} | Select-Object -First 1
function Await-Result($operation,$type){
  $task=$asTask.MakeGenericMethod($type).Invoke($null,@($operation))
  if(-not $task.Wait(4000)){throw 'Windows media request timed out.'}
  $task.GetAwaiter().GetResult()
}
$manager=Await-Result ($managerType::RequestAsync()) $managerType
$sessions=@($manager.GetSessions() | Where-Object { $_.SourceAppUserModelId -match '^(Spotify\\.exe|SpotifyAB\\.SpotifyMusic_zpdnekdrzrea0!Spotify)$' })
if($sessions.Count -ne 1){ 'no-session'; exit 0 }
$session=$sessions[0]
$expected=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(expectedTitle,'utf8').toString('base64')}'))
$trackType=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties,Windows.Media.Control,ContentType=WindowsRuntime]
function Read-Track { Await-Result ($session.TryGetMediaPropertiesAsync()) $trackType }
function Normalized($value){ ([string]$value).Normalize([Text.NormalizationForm]::FormD) -replace '\\p{Mn}','' }
function Track-Matches {
  $track=Read-Track
  $title=Normalized $track.Title
  $name=Normalized $expected
  return $title -and ($name -eq $title -or $name -eq "$title by $(Normalized $track.Artist)" -or $name -eq "$title $([char]0x03C4)$([char]0x03BF)$([char]0x03C5) $(Normalized $track.Artist)")
}
function Track-Key($track){
  if($track.Title){ return (ConvertTo-Json -InputObject @($track.Title,$track.Artist,$track.AlbumTitle) -Compress) }
  return ''
}
if('${action}' -eq 'random'){
  $info=$session.GetPlaybackInfo()
  $before=Track-Key (Read-Track)
  if(-not $before -or -not $info.Controls.IsNextEnabled){ 'no-queue'; exit 0 }
  if($info.IsShuffleActive -ne $true){
    if(-not $info.Controls.IsShuffleEnabled -or -not (Await-Result ($session.TryChangeShuffleActiveAsync($true)) ([bool]))){ 'shuffle-unavailable'; exit 0 }
    for($i=0;$i -lt 8 -and $session.GetPlaybackInfo().IsShuffleActive -ne $true;$i++){ Start-Sleep -Milliseconds 100 }
    if($session.GetPlaybackInfo().IsShuffleActive -ne $true){ 'shuffle-unconfirmed'; exit 0 }
  }
  if(-not (Await-Result ($session.TrySkipNextAsync()) ([bool]))){ 'shuffle-skip-rejected'; exit 0 }
  $playRequested=$false
  for($i=0;$i -lt 10;$i++){
    $info=$session.GetPlaybackInfo()
    if($info.IsShuffleActive -ne $true){ break }
    $after=Track-Key (Read-Track)
    if($after -and $before -cne $after){
      if($info.PlaybackStatus -eq 'Playing'){ 'shuffle-playing'; exit 0 }
      if(-not $playRequested -and $info.PlaybackStatus -eq 'Paused' -and $info.Controls.IsPlayEnabled){
        $playRequested=$true
        if(-not (Await-Result ($session.TryPlayAsync()) ([bool]))){ 'shuffle-unverified'; exit 0 }
      }
    }
    Start-Sleep -Milliseconds 150
  }
  'shuffle-unverified'; exit 0
}
if('${action}' -eq 'observe'){
  for($i=0;$i -lt 16;$i++){
    if((Track-Matches) -and $session.GetPlaybackInfo().PlaybackStatus -eq 'Playing'){ 'playing'; exit 0 }
    Start-Sleep -Milliseconds 200
  }
  'unverified'; exit 0
}
if($expected){
  try{ if(-not (Track-Matches)){ 'no-match'; exit 0 } }catch{ 'no-match'; exit 0 }
}
$action = '${action}'
$beforeInfo=$session.GetPlaybackInfo()
if($action -eq 'play' -and $beforeInfo.PlaybackStatus -eq 'Playing'){ 'already-playing'; exit 0 }
if($action -eq 'pause'){
  if($beforeInfo.PlaybackStatus -eq 'Paused'){ 'already-paused'; exit 0 }
  if($beforeInfo.PlaybackStatus -in @('Stopped','Closed')){ 'already-stopped'; exit 0 }
}
if(-not $beforeInfo.Controls.${capability[action]||capability.next}){ 'unavailable'; exit 0 }
$moving=$action -in @('next','previous')
$previousTrack=if($moving){ Track-Key (Read-Track) }else{ '' }
if($moving -and -not $previousTrack){ 'no-queue'; exit 0 }
$beforePosition=if($action -eq 'previous'){ $session.GetTimelineProperties().Position.TotalMilliseconds }else{ 0 }
if(-not (Await-Result ($session.${methods[action]||methods.next}()) ([bool]))){ 'rejected'; exit 0 }
for($i=0;$i -lt 10;$i++){
  $state=$session.GetPlaybackInfo().PlaybackStatus
  if($action -eq 'pause' -and $state -eq 'Paused'){ 'paused'; exit 0 }
  if($action -eq 'play' -and $state -eq 'Playing'){
    if($expected -and -not (Track-Matches)){ 'unverified'; exit 0 }
    'playing'; exit 0
  }
  if($moving){
    $current=Track-Key (Read-Track)
    if($current -and $current -cne $previousTrack){ 'track-changed'; exit 0 }
    if($action -eq 'previous' -and $current -and $beforePosition -ge 3500 -and
       $session.GetTimelineProperties().Position.TotalMilliseconds -lt 1500){
      'track-restarted'; exit 0
    }
  }
  Start-Sleep -Milliseconds 150
}
'accepted'
`;
  const binary=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  let stdout;
  try{
    ({stdout}=await runProcess(binary,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true,timeout:action==='random'?24000:14000,maxBuffer:4096,signal}));
  }catch(error){
    throw Object.assign(new Error('Windows did not confirm the Spotify playback request. Check Spotify before retrying.'),{mayHaveRun:true});
  }
  const outcome=stdout.trim();
  if(expectedTitle&&['no-session','no-match'].includes(outcome))return null;
  if(outcome==='no-session')throw new Error('Windows could not find a single Spotify playback session. Open a song or playlist in Spotify Desktop first.');
  if(outcome==='unavailable')throw Object.assign(new Error('This Spotify session has that control unavailable. Select playable music in Spotify Desktop and try again.'),{notStarted:true});
  if(outcome==='no-queue')throw new Error('Start a playlist in Spotify Desktop so Talby can play from its queue.');
  if(outcome==='shuffle-unavailable')throw new Error('Spotify’s active queue does not expose shuffle to Windows. Turn on shuffle in Spotify and try again.');
  if(outcome==='shuffle-unconfirmed')throw Object.assign(new Error('Spotify accepted the shuffle request. Windows could not confirm that shuffle is on. Check Spotify before trying again.'),{mayHaveRun:true});
  if(outcome==='shuffle-skip-rejected')throw Object.assign(new Error('Shuffle is on in Spotify. Spotify declined the next track request.'),{mayHaveRun:true});
  if(outcome==='shuffle-unverified')throw Object.assign(new Error('Spotify accepted the next track request. Check Spotify to see which track is playing before trying again.'),{mayHaveRun:true});
  if(outcome==='shuffle-playing')return verified('Spotify is playing a different track from its shuffled queue.');
  if(outcome==='unverified')throw Object.assign(new Error('Spotify’s track changed during the request. Check what is playing in Spotify before trying again.'),{mayHaveRun:true});
  if(outcome==='already-playing')return verified(expectedTitle?`Spotify is already playing “${expectedTitle}”.`:'Spotify is already playing.',false);
  if(outcome==='already-paused')return verified('Spotify is already paused.',false);
  if(outcome==='already-stopped')return verified('Spotify playback is already stopped.',false);
  if(outcome==='playing')return verified(expectedTitle?`Spotify is playing “${expectedTitle}”.`:'Spotify is playing.');
  if(outcome==='paused')return verified('Paused Spotify. Windows confirmed the playback state.');
  if(outcome==='track-changed')return verified('Spotify selected a different track. Windows confirmed the change.');
  if(outcome==='track-restarted')return verified('Spotify restarted the current track. Windows confirmed that playback returned to the beginning.');
  if(outcome!=='accepted')throw new Error('Spotify declined the playback request. Check that a track is selected.');
  return {message:action==='play'?'Spotify accepted the play request. Windows could not confirm that playback started.':`Spotify accepted the ${action} request. Playback after the request was not verified.`,
    kind:'app',committed:true,evidence:{state:'handoff',method:'spotify-session'}};
}

function verified(message,committed=true){
  return {message,kind:'app',committed,evidence:{state:'verified',method:'spotify-session'}};
}
async function findSpotify(query,play,signal,open,checkPermission){
  const destination=spotifyDestination(query);
  if(play&&!destination.track){
    const current=await controlSpotify('play',signal,destination.query);
    if(current)return current;
  }
  await open(destination.uri,signal);
  if(play&&!destination.track){
    signal?.throwIfAborted();
    const selectScript=await require('node:fs/promises').readFile(path.join(__dirname,'spotify-selection.ps1'),'utf8');
    const encoded=Buffer.from(destination.query,'utf8').toString('base64');
    const command="$query=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('"+encoded+"'))\n"+selectScript;
    const binary=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
    checkPermission?.();
    try{
      const {stdout}=await run(binary,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(command,'utf16le').toString('base64')],{windowsHide:true,timeout:12000,maxBuffer:8192,signal,encoding:'utf8'});
      if(stdout.trim()==='ambiguous')return {kind:'app',committed:true,message:'Spotify has several exact matches. Choose the recording you want in Spotify Desktop.',evidence:{state:'partial',method:'spotify-search-results'}};
      if(stdout.trim()!=='no-result'){
        const {title,artist}=JSON.parse(stdout);
        if(typeof title!=='string'||typeof artist!=='string'||!title||!artist)throw new Error('Incomplete track metadata');
        const observed=await controlSpotify('observe',signal,title+' by '+artist);
        if(observed?.evidence.state==='verified')return observed;
        throw new Error('Missing playback confirmation');
      }
    }catch(error){
      signal?.throwIfAborted();
      throw Object.assign(new Error('Spotify search opened. Windows could not confirm the requested song is playing. Check Spotify before retrying.',{cause:error}),{mayHaveRun:true});
    }
  }
  return {message:destination.track?'Sent the track link to Spotify Desktop. Use the track’s Play control to start it.':
    `Sent a search for “${destination.query}” to Spotify Desktop. Choose the matching result to start it.`,kind:'app',committed:true,
    evidence:{state:play?'partial':'handoff',method:'spotify-uri'}};
}
// JavaScript twin of Norm/ArtistMatches in spotify-selection.ps1 (which runs inside Spotify's window via UI Automation).
function normalizeTrackText(text){
  return String(text||'').normalize('NFKD').replace(/\p{Mn}/gu,'').replace(/[\u0027\u2018\u2019\u02BC\u0060\u00B4\u0022\u201C\u201D]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim().toLowerCase();
}
function trackMatches(query,title,artists=[]){
  const q=normalizeTrackText(query),t=normalizeTrackText(title);if(!t)return false;
  let rest=null;if(q===t)rest='';else if(q.startsWith(t+' by '))rest=q.slice(t.length+4);else if(q.startsWith(t+' του '))rest=q.slice(t.length+5);
  if(rest===null)return false;if(!rest)return true;
  return artists.some(artist=>{const a=normalizeTrackText(artist);return !!a&&(rest===a||(' '+rest+' ').includes(' '+a+' '));});
}
module.exports={controlSpotify,findSpotify,normalizeTrackText,trackMatches,warmShell};
