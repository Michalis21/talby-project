'use strict';
// "Search YouTube and open MrBeast's show", "Go to YouTube and play the latest MrBeast video":
// people name the place first and what they want second. That is one request, straight to the
// best match on that site, not a search for the words "and open MrBeast's show".
const {canOpenTop}=require('./search-open.cjs');
const SITES={youtube:'youtube','you tube':'youtube',wikipedia:'wikipedia',amazon:'amazon',ebay:'ebay',reddit:'reddit',github:'github',google:'google',bing:'bing',skroutz:'skroutz'};
const NAMES=Object.keys(SITES).sort((a,b)=>b.length-a.length).map(n=>n.replace(' ','\\s+')).join('|');
const HEAD=new RegExp(`^(?:please\\s+)?(search|browse|open(?:\\s+up)?|go\\s+(?:to|on)|get\\s+on|launch|visit)\\s+(?:in\\s+|on\\s+|through\\s+)?(${NAMES})(?:\\.com)?(?:\\s*,?\\s+(?:and\\s+then|and|then|to)\\s+|\\s*,\\s*)(?:please\\s+)?(.+)$`,'i');
const VERB=/^(search(?:\s+up)?(?:\s+for)?|look(?:\s+up|\s+for)|find(?:\s+me)?|open(?:\s+up)?|show(?:\s+me)?|pull\s+up|bring\s+up|go\s+to|play(?:\s+me)?|watch|put\s+on)\s+(.+)$/i;
const TOP=/^(.+?)\s*,?\s+(?:and\s+then|and|then)\s+(?:open|play|show\s+me|click|watch)\s+(?:me\s+)?(?:the\s+)?(?:very\s+)?(?:first|top|best|1st)(?:\s+(?:result|video|one|link|hit|page|article))?$/i;
// Words that only make sense for something found on the site, so "Open YouTube and open Photoshop" still opens Photoshop.
const FOUND_THERE=/['’]s\b|\b(?:channel|video|videos|show|episode|song|clip|trailer|playlist|podcast|livestream|stream|interview|documentary|tutorial|article|page|repo|repository|subreddit|review|latest|newest)\b/i;
// "it", "my subscriptions" and "settings" are not something to look up, and "a new tab" is the browser's.
const NOT_A_SEARCH=/^(?:it|this|that|them|those|these|one|something|anything|music|(?:the\s+)?(?:settings|music|next|previous)|(?:a\s+)?new\s+.+|my\s+.+)$/i;
// A second request after the first ("play lofi and set a timer") is a plan, not part of the title.
const ANOTHER_STEP=/\s*(?:,|\band\b|\bthen\b)\s*(?:then\s+)?(?:open|close|set|start|remind|turn|mute|pause|play|search|send|type|write|email|message|call|tell|show|stop|lock|take|add|make|delete|click|maximi[sz]e|minimi[sz]e)\b/i;
function parseSiteThen(text,isKnown=()=>false){
  const clean=String(text||'').trim().replace(/[.!?;]+$/,'').replace(/\s+/g,' ');
  if(!clean||clean.length>400)return null;
  const alone=new RegExp(`^(?:please )?(?:search|browse) (?:in |on |through )?(${NAMES})$`,'i').exec(clean);
  if(alone)return {open:SITES[alone[1].toLowerCase().replace(/\s+/g,' ')]};
  const head=HEAD.exec(clean);if(!head)return null;
  const verb=VERB.exec(head[3]);if(!verb)return null;
  const site=SITES[head[2].toLowerCase().replace(/\s+/g,' ')],searching=/^(?:search|browse)/i.test(head[1]),asks=verb[1].toLowerCase().split(/\s/)[0];
  if(!canOpenTop(site))return null;
  const looks=/^(?:search|look|find)$/.test(asks),plays=/^(?:play|watch|put)$/.test(asks);
  if(plays&&site!=='youtube')return null;
  let query=verb[2],lucky=!looks;
  const top=TOP.exec(query);if(top&&looks){query=top[1];lucky=true;}
  query=query.replace(/^(?:for|me)\s+/i,'').replace(/^(?:some|(?:the|an?)(?=\s+(?:latest|newest|new|video|song)\b))\s+/i,'').replace(/^["“'‘]|["”]$/g,'').trim();
  if(!query||NOT_A_SEARCH.test(query)||ANOTHER_STEP.test(query))return null;
  // "Search YouTube and open Notepad" really is two things: an app or site Talby knows by name.
  if(!looks&&!plays&&(isKnown(query)||!searching&&!FOUND_THERE.test(query)))return null;
  return {type:'search',query:query.slice(0,500),...(site==='google'?{}:{site}),...(lucky?{lucky:true}:{})};
}
module.exports={parseSiteThen};
