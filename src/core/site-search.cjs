'use strict';
const {rx}=require('./rx.cjs');
// "Search YouTube for mrbeast", "ψάξε στο YouTube mrbeast": opens that site's own results page.
// Only these fixed search addresses are used; the query is encoded into them.
const SITES=Object.freeze({
  google:{name:'Google',url:'https://www.google.com/search?q='},
  youtube:{name:'YouTube',url:'https://www.youtube.com/results?search_query='},
  wikipedia:{name:'Wikipedia',url:'https://en.wikipedia.org/w/index.php?search='},
  'greek-wikipedia':{name:'Greek Wikipedia',url:'https://el.wikipedia.org/w/index.php?search='},
  amazon:{name:'Amazon',url:'https://www.amazon.com/s?k='},
  ebay:{name:'eBay',url:'https://www.ebay.com/sch/i.html?_nkw='},
  skroutz:{name:'Skroutz',url:'https://www.skroutz.gr/search?keyphrase='},
  github:{name:'GitHub',url:'https://github.com/search?q='},
  reddit:{name:'Reddit',url:'https://www.reddit.com/search/?q='},
  maps:{name:'Google Maps',url:'https://www.google.com/maps/search/'},
  // The way there, with the time and the traffic, not just the place on a map.
  directions:{name:'Google Maps',url:'https://www.google.com/maps/dir/?api=1&destination='},
  bing:{name:'Bing',url:'https://www.bing.com/search?q='},
  duckduckgo:{name:'DuckDuckGo',url:'https://duckduckgo.com/?q='},
  images:{name:'Google Images',url:'https://www.google.com/search?tbm=isch&q='},
  news:{name:'Google News',url:'https://news.google.com/search?q='}
});
const ALIASES={google:'google',γκουγκλ:'google',youtube:'youtube','you tube':'youtube',γιουτιουμπ:'youtube',wikipedia:'wikipedia',βικιπαιδεια:'greek-wikipedia','greek wikipedia':'greek-wikipedia','ελληνικη wikipedia':'greek-wikipedia',amazon:'amazon',ebay:'ebay',skroutz:'skroutz',σκρουτζ:'skroutz',github:'github',reddit:'reddit','google maps':'maps',maps:'maps',χαρτες:'maps','google images':'images',images:'images',εικονες:'images','google news':'news',ειδησεις:'news',bing:'bing',duckduckgo:'duckduckgo'};
const NAMES=Object.keys(ALIASES).sort((a,b)=>b.length-a.length).map(n=>n.replace(/ /g,'\\s+')).join('|');
const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
function siteSearchURL(site,query){
  if(!Object.hasOwn(SITES,site))throw new Error('Unsupported search site.');
  if(typeof query!=='string'||!query.trim()||query.length>500||/[\x00-\x1f\x7f]/.test(query))throw new Error('Say what to search for, in up to 500 characters.');
  if(site==='directions')return directionsURL(query.trim());
  return SITES[site].url+encodeURIComponent(query.trim()).replace(/%20/g,'+');
}
// "from Athens to Patras by train", "the airport on foot": the parts Google Maps takes as separate values.
const TRAVEL=[[/ (?:by |in (?:the |my )?|with (?:the |my )?)(?:car|taxi|cab)$/i,'driving'],[/ (?:by |on (?:the )?)(?:bus|train|metro|subway|tram|public transport|public transit|transit)$/i,'transit'],[/ (?:on|by) foot$| walking$/i,'walking'],[/ (?:by (?:bike|bicycle)|on (?:my |a )?bike|cycling)$/i,'bicycling']];
function directionsURL(query){
  const enc=v=>encodeURIComponent(v.trim().replace(/^the\s+/i,'')).replace(/%20/g,'+');let mode='';
  for(const [re,name] of TRAVEL)if(!mode&&re.test(query)){query=query.replace(re,'');mode=name;}
  const m=/^from (.+?) to (.+)$/i.exec(query);
  return SITES.directions.url+enc(m?m[2]:query)+(m?'&origin='+enc(m[1]):'')+(mode?'&travelmode='+mode:'');
}
// "How do I get to know someone", "to the settings", "to the end of the document": not somewhere on a map.
const NOT_PLACES=/^(?:know|sleep|bed|be|do|see|use|make|have|work (?:with|on|for)|like|a |an |level|the (?:next|last|first|bottom|top|end|start|beginning|other|previous) )|\b(?:settings?|menu|page|tab|file|folder|document|desktop|bios|recycle bin|control panel|taskbar|website|app|slide|chapter|inbox)\b/;
// The query keeps the person's own spelling and case; only the command words are matched folded.
function parseSiteSearch(text){
  const original=String(text||'').trim().replace(/[.!?;]+$/,'').replace(/\s+/g,' ');const s=fold(original);
  const P=[
    rx(`^(?:please )?(?:search|look|find|look up)(?: (?:in|on|at|inside))? (${NAMES})(?: for| about)? (.+)$`,'d'),
    rx(`^(?:please )?(${NAMES}) search(?: for)? (.+)$`,'d'),
    rx(`^(?:please )?(?:search(?: for)?|look up|find|look for) (.+?) (?:on|in|at) (${NAMES})$`,'d'),
    rx(`^(?:ψαξε|αναζητησε|βρες)(?: μου)? (?:στο|στη|στην|στον|στα|σε) (${NAMES})(?: για)? (.+)$`,'d'),
    rx(`^(?:ψαξε|αναζητησε|βρες)(?: μου)?(?: για)? (.+?) (?:στο|στη|στην|στον|στα|σε) (${NAMES})$`,'d')
  ];
  for(const [i,re] of P.entries()){
    const m=re.exec(s);if(!m)continue;
    const swapped=i===2||i===4,siteWord=(swapped?m[2]:m[1]).replace(/\s+/g,' '),q=swapped?1:2;
    const site=ALIASES[siteWord];if(!site)continue;
    const [from,to]=m.indices[q];
    const query=original.slice(from,to).replace(site==='images'?/^(?:for|about|of|για)\s+/i:/^(?:for|about|για)\s+/i,'').trim();
    // “Search YouTube and open Notepad”: the words after “and” are the next step, not the search.
    if(!query||/^(?:and|then)\s+(?:then\s+)?(?:open|play|show|find|watch|go|put|set|close|pause)\b/i.test(query))return null;
    return {type:'search',query:query.slice(0,500),site};
  }
  // "youtube cats", "wikipedia black holes": a site name and nothing else before the query.
  let m=/^(?:please )?(youtube|you tube|wikipedia|amazon|ebay|reddit) (.+)$/d.exec(s);
  if(m&&!/^(?:is|are|was|were|isn't|doesn't|won't|not|has|have|music|premium|prime|studio|kids|tv|shorts|app|account|search|video|videos|channel|com|org|settings|login|sign in)\b/.test(m[2])){
    const query=original.slice(m.indices[2][0]).trim();if(query)return {type:'search',query:query.slice(0,500),site:ALIASES[m[1].replace(/\s+/g,' ')]};
  }
  // "directions to the airport", "navigate to Times Square": the place opens in Google Maps.
  m=/^(?:please )?(?:(?:get |give me |show me |find )?(?:the )?(?:directions|route|way)|navigate|how (?:do|can|would) (?:i|we) get) from (.{2,120}?) to (.{2,120})$/d.exec(s);
  if(m&&!/^(?:here|my location|where i am)$/.test(m[1])&&!/^(?:here|there|it|this|that)$/.test(m[2]))return {type:'search',query:('from '+original.slice(m.indices[1][0],m.indices[1][1]).trim()+' to '+original.slice(m.indices[2][0]).trim()).slice(0,500),site:'directions'};
  m=/^(?:please )?(?:(?:(?:get |give me |show me |find )?(?:the )?(?:directions|route)|navigate|drive|how (?:do|can|would) (?:i|we) get)(?: from (?:here|my location|where i am))?|how long (?:does it|will it|would it) take (?:(?:me|us) )?to (?:get|drive|walk|go)|how(?:'s| is) (?:the )?traffic|(?:the )?traffic) to (.+)$/d.exec(s);
  // A website's name after "navigate to" is the website, not a place on the map.
  if(m&&/^(?:youtube|amazon|gmail|netflix|facebook|instagram|reddit|github|twitter|linkedin|google)(?:\.com)?$/.test(m[1]))return {type:'website',target:m[1].replace(/\.com$/,''),url:'https://'+(m[1]==='gmail'?'mail.google.com':'www.'+m[1].replace(/\.com$/,'')+'.com')+'/'};
  if(m&&!NOT_PLACES.test(m[1])){const walk=/ to walk to /.test(s);const query=original.slice(m.indices[1][0]).trim();if(query&&!/^(?:here|there|it|this|that)$/i.test(query))return {type:'search',query:(query+(walk?' on foot':'')).slice(0,500),site:'directions'};}
  // "where can I get coffee", "find me a hotel near the airport": also a place, also Maps.
  m=/^where (?:can|could|do|should) (?:i|we) (?:get|buy|eat|grab) (?:an? |some |the )?(?!(?:it|this|that|these|those|them)\b)(.{2,60}?)(?: (?:here|near here|around here|near me|nearby|close by))?$/d.exec(s);
  if(m&&!/\b(?:file|files|folder|document|setting|settings|option|button|menu|license|licence|key|password|download|update|info|information|help|answer|online|on (?:my|this)|in (?:word|excel|windows|chrome|the))\b/.test(m[1]))return {type:'search',query:(original.slice(m.indices[1][0],m.indices[1][1]).trim()+' near me').slice(0,500),site:'maps'};
  m=/^(?:please )?(?:find|show|get|look up|search for) (?:me )?(?:an? |some )?((?:cheap |good |nice |great |quiet |open )?(?:hotels?|restaurants?|cafes?|coffee shops?|bars?|pubs?|gyms?|pharmac(?:y|ies)|supermarkets?|bakery|bakeries|parking|gas stations?|petrol stations?|hospitals?|dentists?|banks?|atms?|hostels?) (?:near|close to|around|by|next to) .{2,60})$/d.exec(s);
  if(m)return {type:'search',query:original.slice(m.indices[1][0]).trim().slice(0,500),site:'maps'};
  // "where is the nearest pharmacy", "find a coffee shop near me": a place nearby opens in Google Maps.
  m=/^(?:where(?:'s| is| are) (?:the )?(?:nearest|closest)|(?:find|show)(?: me)? (?:the )?(?:nearest|closest)) (.{2,80})$/d.exec(s);
  if(m)return {type:'search',query:(original.slice(m.indices[1][0]).trim()+' near me').slice(0,500),site:'maps'};
  m=/^(?:(?:please )?(?:(?:can|could) you )?(?:find|show|get|look up|look for|search for|search|google|give)(?: me)? |(?:are there|is there) )?(?:any |an? |some |the )?(.{2,80}?) (?:near me|nearby|close by|around here)$/d.exec(s);
  if(m&&!/^(?:anyone|anybody|someone|something)$/.test(m[1]))return {type:'search',query:(original.slice(m.indices[1][0],m.indices[1][1]).trim()+' near me').slice(0,500),site:'maps'};
  return null;
}
const wayTo=query=>'Opened the way '+(/^from /i.test(query)?query:/^(?:home|work)\b/i.test(query)?query.replace(/^work/i,'to work'):'to '+query);
module.exports={wayTo,SITES,parseSiteSearch,siteSearchURL};
