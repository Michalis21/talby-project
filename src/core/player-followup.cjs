'use strict';
// "Play this specific song" → "Which player?" → "Spotify": the answer is joined with the
// original request, and "this song" is taken from what was said just before, instead of
// asking again for the complete command.
const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[.!?;]+$/,'').replace(/\s+/g,' ').trim();
const GENERIC=/^(?:(?:some )?music|something|anything|a song|songs|μουσικη|κατι)$/;
const VAGUE=/^(?:(?:this|that|the|my)(?: specific| particular| same| exact)? (?:song|track|one|music)|it|that one|this one|the song i (?:said|mentioned)|αυτο(?: το)?(?: συγκεκριμενο)?(?: τραγουδι)?|το τραγουδι|εκεινο(?: το τραγουδι)?)$/;
function playerOf(reply){
  const s=fold(reply);
  if(/\bspotify\b|σποτιφαι/.test(s))return 'spotify';
  if(/\byou ?tube\b|γιουτιουμπ/.test(s))return 'youtube';
  return null;
}
// The title in "play X", without the verb, the player and polite words.
function titleOf(request){
  return String(request||'').trim().replace(/[.!?;]+$/,'').replace(/^(?:ok(?:ay)?[,:]?\s*)?(?:(?:can|could) you\s+|please\s+)?(?:play|put on|start playing|(?:find|search for|look for|recommend)(?: me)?(?:\s+(?:a|an|some))?|πα[ίι]ξε(?: μου)?|β[άα]λε(?: μου)?)\s+/iu,'').replace(/\s+(?:on|in|στο)\s+(?:spotify|youtube|σποτιφ[άα][ιϊ])$/iu,'').replace(/\s+please$/i,'').replace(/^some\s+(?=\S)/i,'').trim();
}
// Looks back through the conversation (newest first) for a named song: "X by Y" or "play X".
function earlierSong(messages,skipText){
  for(const m of [...(messages||[])].reverse()){
    if(m.role!=='user'||typeof m.text!=='string'||m.text===skipText)continue;
    const t=m.text.trim().replace(/[.!?;]+$/,'');
    const by=t.match(/\b(?:play|love|like|hear|listen(?:ing)? to|song|track|called|named|is|was|πα[ίι]ξε)\s+([^,:]{2,80}?\s+by\s+[^,:]{2,60})$/iu)||t.match(/(?:^|[,:]\s*)([^,:]{2,80}?\s+by\s+[^,:]{2,60})$/iu);
    if(by&&!/^(?:i|we|you|they|he|she|it)\b/i.test(by[1]))return by[1].replace(/^(?:the song|song|track)\s+/i,'').trim();
    const title=titleOf(t);
    if(title!==t&&title&&!VAGUE.test(fold(title))&&title.length<=100)return title;
  }
  return null;
}
function playerFollowup(request,reply,messages){
  const player=playerOf(reply);if(!player)return null;
  let title=titleOf(request);
  if(GENERIC.test(fold(title)))title='';
  else if(!title||VAGUE.test(fold(title))||title===String(request||'').trim())title=earlierSong(messages,request)||'';
  // "Find a playlist for studying" opens the search for the person to choose; "Play …" starts it.
  const browse=/^(?:(?:ok(?:ay)?[,:]?\s*)?(?:find|search for|look for|recommend))\b/i.test(String(request||'').trim());
  if(player==='spotify')return title?{type:'spotify-find',query:title.slice(0,200),play:!browse}:{type:'spotify-media',action:'play'};
  return title?{type:'search',site:'youtube',query:title.slice(0,500)}:{type:'website',target:'youtube',url:'https://www.youtube.com/'};
}
// "Play Drake" asks which player once; after that the person's choice is remembered.
// Naming a player ("…on YouTube") always wins and becomes the new choice.
function rememberPlayer({text,intent,answeredPlayer=false,preferred=null,messages=[]}){
  // Only a music request that names its player counts; a question that mentions Spotify does not.
  const musicAction=['spotify-find','spotify-media'].includes(intent?.type)||intent?.type==='search'&&intent.site==='youtube';
  const named=answeredPlayer||musicAction&&/(?:^|\s)(?:on|in|with|στο)\s+(?:spotify|you ?tube|σποτιφαι|γιουτιουμπ)(?:\s|$|[.!?])/i.test(String(text||''))?playerOf(text):null;
  const choice=named||(['spotify','youtube'].includes(preferred)?preferred:null);
  if(!choice||intent?.type!=='clarify'||intent.clarification?.kind!=='player')return {intent,preferred:choice,note:''};
  const joined=playerFollowup(intent.clarification.slots?.request,choice,messages);
  if(!joined)return {intent,preferred:choice,note:''};
  const name=choice==='spotify'?'Spotify':'YouTube',other=name==='Spotify'?'YouTube':'Spotify';
  const note=/[\u0370-\u03ff]/.test(String(text||''))?` (Με ${name}, όπως την προηγούμενη φορά. Πες «στο ${other}» για αλλαγή.)`:` (Using ${name}, like last time. Say “on ${other}” to switch.)`;
  return {intent:joined,preferred:choice,note};
}
module.exports={playerFollowup,earlierSong,titleOf,playerOf,rememberPlayer};
