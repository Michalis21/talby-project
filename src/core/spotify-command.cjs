'use strict';
const {normalizeRequest}=require('./command-request.cjs');

function spotifyQuery(value){
  if(typeof value!=='string'||!value.isWellFormed()||/[\x00-\x1f\x7f]/.test(value)||!value.trim()||value.trim().length>200)throw new Error('Enter a Spotify search or track link up to 200 characters.');
  return value.trim().normalize('NFC');
}
function trackUri(value){
  if(/^spotify:track:[A-Za-z0-9]{22}$/.test(value))return value;
  try{
    const url=new URL(value),match=url.pathname.match(/^\/track\/([A-Za-z0-9]{22})\/?$/);
    if(url.origin==='https://open.spotify.com'&&!url.username&&!url.password&&match)return 'spotify:track:'+match[1];
  }catch{}
  return null;
}
function spotifyDestination(value){
  const query=spotifyQuery(value),track=trackUri(query);
  return {query,uri:track||'spotify:search:'+encodeURIComponent(query),track:!!track};
}
// Spoken filler before the title is dropped: "and more specifically play Spotify, Passing Fruit by Drake".
function cleanQuery(query){
  let q=String(query||'').trim(),before;
  do{before=q;q=q.replace(/^(?:and|so|then|ok(?:ay)?|well|um+|uh+)\b[,\s]*/i,'').replace(/^(?:more specifically|specifically|i mean|actually|namely|exactly|precisely|δηλαδη|συγκεκριμενα|ειδικοτερα)\b[,:\s]*/iu,'').replace(/^(?:play|πα[ίι]ξε)\b[,\s]*/iu,'').replace(/^(?:(?:on|in|στο)\s+)?(?:spotify|σποτιφ[άα][ιϊ])\b[,:\s]*/iu,'').replace(/^(?:the song|the track|song|track|το τραγουδι)\b[,:\s]+/iu,'').trim();}while(q&&q!==before);
  return q||String(query||'').trim();
}
function lookup(query,play){
  // A Spotify search plays the top match: that is what people expect when they ask Spotify for a song.
  try{return {type:'spotify-find',query:spotifyQuery(cleanQuery(query)),play:true};}
  catch(error){return {type:'clarify',message:error.message};}
}
const searchVerb=/^(?:search(?: for)?|find|look up|ψ[άα]ξε(?:ις)?(?: για)?|βρες|αναζ[ήη]τησε)\s+(.+)$/iu;
const anyMusic=/^(?:play|resume)\s+(?:(?:some |any )?music|playback|(?:the )?current (?:song|track)|(?:any|(?:a )?random) (?:song|track))(?:\s*[,;]\s*i (?:don['’]t|do not) care (?:what|which) (?:song|track) it is(?:\s*[,;]\s*(?:that['’]s\s+)?(?:just\s+)?a random (?:song|track)(?: on (?:my |the )?spotify account)?)?)?$/i;
function playbackRequest(text){
  if(/^(?:πα[ίι]ξε|β[άα]λε)(?: μου)? (?:[έε]να )?τυχα[ίι]ο τραγο[ύυ]δι$/iu.test(text))return {type:'spotify-media',action:'random'};
  if(!anyMusic.test(text))return null;
  return {type:'spotify-media',action:/\b(?:random|any) (?:song|track)\b/i.test(text)?'random':'play'};
}
function transportRequest(command){
  const controls = [
    ['pause', /^(?:pause|stop)(?: (?:the |my )?(?:music|song|track|playback))?$/i],
    ['next', /^(?:skip(?: (?:this|the current) (?:song|track))?|(?:skip to |play )?(?:the )?next (?:song|track))$/i],
    ['previous', /^(?:go back to |play )?(?:the )?previous (?:song|track)$/i],
    ['play', /^(?:play|resume)(?: (?:the |my )?(?:music|playback))?$/i]
  ];
  // Greek transport phrases, matched without accents.
  const greek = [
    ['pause', /^(?:παυσε|σταματα)(?: (?:τη|την|το) (?:μουσικη|τραγουδι|αναπαραγωγη))?$|^παυση$/],
    ['next', /^(?:(?:βαλε |παιξε )?(?:το )?επομενο(?: τραγουδι| κομματι)?|αλλαξε (?:τραγουδι|κομματι))$/],
    ['previous', /^(?:(?:βαλε |παιξε )?(?:το )?προηγουμενο(?: τραγουδι| κομματι)?)$/],
    ['play', /^(?:συνεχισε|παιξε)(?: (?:τη|την) (?:μουσικη|αναπαραγωγη))?$/]
  ];
  const folded = command.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[.!?;;]+$/,'').trim();
  const match = controls.find(([, pattern]) => pattern.test(command)) || greek.find(([, pattern]) => pattern.test(folded));
  return match ? {type:'spotify-media',action:match[0]} : null;
}
function parseSpotifyLookup(text){
  const request=text.replace(/[.!?]+$/,'').trim();
  const qualified=request.match(/^(.+?)\s+(?:on|in)\s+(?:(?:my|the)\s+)?spotify(?: desktop)?$/i);
  const transport=qualified && transportRequest(qualified[1]);
  if(transport)return transport;
  const front=request.match(/^(?:(?:on|in|στο)\s+(?:spotify|σποτιφ[άα][ιϊ])(?=[:,\s])|spotify(?=[:,]))[,:\s]+(.+)$/iu);
  if(front){
    const command=normalizeRequest(front[1]);
    const playback=transportRequest(command)||playbackRequest(command);
    if(playback)return playback;
    if(/^(?:play|resume|πα[ίι]ξε|συν[έε]χισε)(?:\s+μουσικ[ήη])?$/iu.test(command))return {type:'spotify-media',action:'play'};
    if(/^(?:pause|stop)(?: music| playback)?$/i.test(command))return {type:'spotify-media',action:'pause'};
    const search=command.match(searchVerb);
    if(search)return lookup(search[1],false);
    if(/^(?:play|resume) (?:music|some music|any music|playback)\s*[,;]/i.test(command))return {type:'clarify',message:'Say “Play Spotify” to resume the current selection, or tell me which song to look up.'};
    const play=command.match(/^(?:play|πα[ίι]ξε|β[άα]λε)\s+(.+)$/iu);
    if(play)return lookup(play[1],true);
  }
  const prefix=request.match(/^(?:(?:play|find|search(?: for)?|look up)\s+(?:(?:on|in)\s+)?spotify\s+(?:for\s+)?|(?:πα[ίι]ξε|πα[ίι]ξεις|β[άα]λε|ψ[άα]ξε|βρες)\s+(?:στο\s+)?(?:spotify|σποτιφ[άα][ιϊ])\s+(?:για\s+)?)(.+)$/iu);
  const suffix=request.match(/^(play|resume|find|search(?: for)?|look up|πα[ίι]ξε|πα[ίι]ξεις|β[άα]λε|ψ[άα]ξε|βρες)\s+(.+?)\s+(?:(?:on|in)\s+spotify|στο\s+(?:spotify|σποτιφ[άα][ιϊ]))$/iu);
  const playback=suffix&&playbackRequest(suffix[1]+' '+suffix[2]);
  if(playback)return playback;
  if(suffix?.[1].toLowerCase()==='resume')return null;
  const direct=request.match(/^(?:open|play|[άα]νοιξε|πα[ίι]ξε)\s+(\S+)$/iu);
  const query=prefix?.[1]||suffix?.[2]||(direct&&trackUri(direct[1])?direct[1]:null);
  if(!query)return null;
  const play=/^(?:play\b|πα[ίι]ξε(?:ις)?\s|β[άα]λε\s)/iu.test(request);
  return lookup(query,play);
}
function parseSpotifyFollowup(text){
  const request=normalizeRequest(text).replace(/^(?:okay|ok)[,:]\s*/i,'').replace(/^to\s+/i,'').replace(/[.!?]+$/,'').trim();
  const playback=transportRequest(request)||playbackRequest(request);
  if(playback)return playback;
  const match=request.match(searchVerb);
  if(match)return lookup(match[1],false);
  const named=request.match(/^(?:play|πα[ίι]ξε|β[άα]λε)\s+(.+)$/iu);
  // "Play some jazz" searches for jazz; "play some music" stays a plain play request.
  if(named&&/^some\s+(?!music\b|songs?\b|tunes\b|thing\b)\S/iu.test(named[1]))named[1]=named[1].replace(/^some\s+/iu,'');
  if(named&&!/^(?:it|this|that|some|something|anything|music|the music|playback|αυτο|κάτι)(?:\s|$)/iu.test(named[1])&&
    !/\b(?:on|in)\s+(?!spotify\b)(?:apple music|youtube|deezer|tidal|soundcloud)\b/iu.test(named[1])){
    return lookup(named[1],true);
  }
  return null;
}
const mediaActions=Object.freeze(['play','pause','next','previous','random']);
module.exports={spotifyQuery,spotifyDestination,parseSpotifyLookup,parseSpotifyFollowup,mediaActions};
