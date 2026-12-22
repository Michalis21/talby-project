'use strict';
// "Search for the asyncio docs and open the first result", "I'm feeling lucky: tiny desk
// concerts", "open the top YouTube result for lofi": one step straight to the best match.
// The browser goes there through DuckDuckGo's “\” shortcut, which forwards to the top result,
// so no results page is scraped, nothing runs in the background and no account is needed.
// "Open the first result" right after a search reuses that search.
const {SITES}=require('./site-search.cjs');
const LUCKY='https://duckduckgo.com/?q=';
// Sites whose top result can be chosen with a site: filter. Maps, Images and News stay
// ordinary searches: their “result” is a map or a grid, not one page.
const DOMAINS=Object.freeze({youtube:'youtube.com',wikipedia:'en.wikipedia.org','greek-wikipedia':'el.wikipedia.org',amazon:'amazon.com',ebay:'ebay.com',skroutz:'skroutz.gr',github:'github.com',reddit:'reddit.com'});
const ENGINES=new Set(['google','bing','duckduckgo']);
const canOpenTop=site=>!site||ENGINES.has(site)||Object.hasOwn(DOMAINS,site);
function luckyURL(query,site){
  if(typeof query!=='string'||!query.trim()||query.length>500||/[\x00-\x1f\x7f]/.test(query))throw new Error('Say what to search for, in up to 500 characters.');
  if(site&&!canOpenTop(site))throw new Error('That site has no single top result to open.');
  const filter=site&&DOMAINS[site]?'site:'+DOMAINS[site]+' ':'';
  return LUCKY+encodeURIComponent('\\ '+filter+query.trim()).replace(/%20/g,'+');
}
const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const SITE_WORDS={google:'google',youtube:'youtube','you tube':'youtube',wikipedia:'wikipedia',amazon:'amazon',ebay:'ebay',github:'github',reddit:'reddit',skroutz:'skroutz',bing:'bing',duckduckgo:'duckduckgo',γιουτιουμπ:'youtube',βικιπαιδεια:'greek-wikipedia',σκρουτζ:'skroutz'};
const SITE='(google|youtube|you tube|wikipedia|amazon|ebay|github|reddit|skroutz|bing|duckduckgo|γιουτιουμπ|βικιπαιδεια|σκρουτζ)';
const RESULT='(?:(?:very |most )?(?:first|top|1st|best|most relevant|main|number one|#1) )(?:search )?(?:result|link|hit|match|one|video|page|answer)';
const GR_RESULT='(?:το )?(?:πρωτο|καλυτερο|κορυφαιο|πιο σχετικο) (?:αποτελεσμα|βιντεο|λινκ|συνδεσμο)';
const TAIL_SITE=new RegExp(` (?:on|in) ${SITE}$`);
// Patterns on the folded text; the query is cut from the person's own words by position.
const PATTERNS=[
  // search (YouTube) for X and open the first result
  [new RegExp(`^(?:please )?(?:search|google|look up|find)(?: (?:on|in) ${SITE}| ${SITE}(?= for ))?(?: for)? (.+?),? (?:and|then) (?:open|show|go to|take me to|play|click) (?:me )?(?:the )?${RESULT}$`,'d'),3,[1,2]],
  // open (me) the first (YouTube) result for X
  [new RegExp(`^(?:please )?(?:open|show me|go to|take me to|play|pull up|bring up|give me) (?:me )?(?:the )?(?:(?:very |most )?(?:first|top|1st|best|most relevant|number one|#1) )(?:${SITE} )?(?:search )?(?:result|link|hit|match|video|page)(?: on ${SITE})? (?:for|about|on) (.+)$`,'d'),3,[1,2]],
  // I'm feeling lucky (with) X
  [new RegExp(`^(?:i'?m feeling lucky|im feeling lucky|feeling lucky|feelin lucky)(?: on ${SITE})?[:,]? (?:with |for |search )?(.+)$`,'d'),2,1],
  // Greek: ψάξε X και άνοιξε το πρώτο αποτέλεσμα
  [new RegExp(`^(?:ψαξε|αναζητησε|βρες)(?: μου)?(?: (?:στο|στη|στην) ${SITE})?(?: για)? (.+?),? και (?:ανοιξε|δειξε|παιξε)(?: μου)? ${GR_RESULT}$`,'d'),2,1],
  // Greek: άνοιξε το πρώτο αποτέλεσμα για X
  [new RegExp(`^(?:ανοιξε|δειξε|παιξε)(?: μου)? ${GR_RESULT}(?: (?:στο|στη|στην) ${SITE})? (?:για|σχετικα με) (.+)$`,'d'),2,1]
];
const BARE=new RegExp(`^(?:please )?(?:(?:ok(?:ay)?|now|great|thanks)[, ]+)?(?:open|show me|go to|take me to|play|click(?: on)?|pull up)(?: me)? (?:the )?${RESULT}(?: (?:please|then|for me))?$|^(?:ανοιξε|δειξε|παιξε)(?: μου)? ${GR_RESULT}$`);
function parseSearchOpen(text){
  const original=String(text||'').trim().replace(/[.!?;]+$/,'').replace(/\s+/g,' ');
  if(!original||original.length>600)return null;
  let s=fold(original);
  if(/^(?:please )?(?:search|google|look up|find)\b.*\btalby chrome\b/.test(s)&&/\b(?:first|top|best|most relevant|lucky)\b/.test(s))return {type:'clarify',message:'Opening the top result works in your regular browser. Say “Search for … and open the first result”.',clarification:{kind:'command'}};
  // "Search in Chrome for X and open the first result": the same, in Chrome.
  const inChrome=/^(?:please )?(?:search|google|look up|find) (?:in|on|with|using) (?:google )?chrome (?=.)/.exec(s);
  if(inChrome){const rest=parseSearchOpen(original.slice(0,original.toLowerCase().indexOf(' ')+1)+original.slice(inChrome[0].length));return rest?.type==='search'?{...rest,browser:'chrome'}:null;}
  if(BARE.test(s))return {type:'clarify',message:/[Ͱ-Ͽ]/.test(original)?'Ποια αναζήτηση; Πες «Άνοιξε το πρώτο αποτέλεσμα για …».':'Which search? Say “Open the first result for …”, or search first and then say “open the first result”.',clarification:{kind:'search-open'}};
  for(const [re,q,siteGroup] of PATTERNS){
    const m=re.exec(s);if(!m)continue;
    const siteWord=[].concat(siteGroup).map(i=>m[i]).find(Boolean);
    let site=siteWord?SITE_WORDS[siteWord.replace(/\s+/g,' ')]:undefined,[from,to]=m.indices[q];
    // "Search Mr Beast on YouTube and open the first video": the site named after the words counts too.
    const after=site?null:TAIL_SITE.exec(s.slice(from,to));if(after){site=SITE_WORDS[after[1]];to=from+after.index;}
    const query=original.slice(from,to).replace(/^(?:for|about|για)\s+/i,'').replace(/^["“'‘]|["”'’]$/g,'').trim();
    if(!query||/^(?:it|this|that|them|αυτο)$/i.test(query))return null;
    return {type:'search',query:query.slice(0,500),...(site&&site!=='google'?{site}:{}),lucky:true};
  }
  return null;
}
// "Open the first result" within ten minutes of a search Talby ran opens that search's top result.
const FOLLOWUP_MS=10*60000;
function resolveSearchFollowup(intent,messages,parse,now=Date.now()){
  if(intent?.type!=='clarify'||intent.clarification?.kind!=='search-open')return null;
  const recent=[...(messages||[])].reverse().filter(m=>m?.role==='user'&&typeof m.text==='string'&&Number.isFinite(m.time)&&now-m.time>=0&&now-m.time<=FOLLOWUP_MS).slice(0,3);
  for(const message of recent){
    let anchor;try{anchor=parse(message.text);}catch{continue;}
    if(anchor?.type==='search'&&anchor.query&&canOpenTop(anchor.site))return {type:'search',query:anchor.query,...(anchor.site&&anchor.site!=='google'?{site:anchor.site}:{}),lucky:true};
  }
  return null;
}
// "Watch Mr Beast on YouTube", "I want to see cat videos on YouTube", "show me YouTube": plain words for a search or the site
// itself. "Watch for…" and "watch my…" stay with the tools that keep an eye on things.
const WATCH=/^(?:please )?(?:(?:i(?:'d| would) like to|i (?:want to|wanna)|let(?:'s| us|s)|can we|can i) )?(?:watch|see|show me|find me|get me) (?!(?:for|out|my|this|that|it|these|if|when|over)\b)(.+?) (?:on|in) (youtube|you tube)$/d;
function parseWatch(text){
  const original=String(text||'').trim().replace(/[.!?;]+$/,'').replace(/[’]/g,"'").replace(/\s+/g,' ');if(!original||original.length>300)return null;
  const s=fold(original);if(s.length!==original.length)return null;
  if(/^(?:please )?show me (?:youtube|you tube)$/.test(s))return {type:'open',name:'youtube'};
  const m=WATCH.exec(s);if(!m)return null;
  const query=original.slice(...m.indices[1]).replace(/^(?:some|a few) /i,'').trim();
  return query&&!/ (?:and|then) (?:open|play|search|show|set|turn|close|start|pause|send|type|click)\b/i.test(query)?{type:'search',query,site:'youtube'}:null;
}
const siteName=site=>site?SITES[site]?.name||'Google':'the web';
module.exports={parseSearchOpen,parseWatch,resolveSearchFollowup,luckyURL,canOpenTop,siteName,DOMAINS};
