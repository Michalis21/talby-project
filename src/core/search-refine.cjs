'use strict';
// Search, then refine (CAT-A316; engine brief trial 5): "search for pizza near me", then "make it vegan" / "only open now" /
// "try YouTube instead" keeps the context and changes only what you asked; "search A and then search B" runs both
// searches instead of one garbled query. Signature: the refined search says what it kept ("vegan pizza near me").
// Decided on the PC from the previous search request, no AI. Only fires when the request would otherwise go to the AI.
const SITES={youtube:'youtube','google maps':'maps',maps:'maps',amazon:'amazon',wikipedia:'wikipedia',reddit:'reddit',github:'github',ebay:'ebay',google:'google'};
const clean=t=>String(t||'').replace(/[’‘]/g,"'").replace(/[.!?]+$/,'').replace(/\s+/g,' ').trim().replace(/^(?:hey |ok |okay )?(?:talby|tolby)[,!]?\s*/i,'').replace(/\s+please$/i,'');
const bare=q=>String(q||'').replace(/^(?:search|look up|find|google)(?: for)?\s+/i,'').trim();
function lastSearch(messages,text,parse){
  const users=(messages||[]).filter(m=>m&&m.role==='user'&&typeof m.text==='string').map(m=>m.text);
  if(users.length&&clean(users[users.length-1])===clean(text))users.pop();
  for(const u of users.slice(-4).reverse()){let i;try{i=parse(u);}catch{continue;}if(i&&i.type==='search'&&i.query)return {...i,query:bare(i.query)};}
  return null;
}
// "search A and then search B" → two searches.
function splitSearches(text){
  const m=clean(text).match(/^((?:search|look up|find|google)\b.{2,120}?)\s+(?:and then|then|and also|and)\s+((?:search|look up|find|google)\b.{2,120})$/i);
  return m?[m[1],m[2]]:null;
}
function refine(text,intent,messages,parse){
  const t=clean(text);
  if(intent&&intent.type==='search'&&/\s+instead$/i.test(intent.query||''))return {...intent,query:intent.query.replace(/\s+instead$/i,'').trim()};
  if(intent&&intent.type==='search'){
    const parts=splitSearches(text);
    if(parts){const a=parse(parts[0]),b=parse(parts[1]);if(a?.type==='search'&&b?.type==='search'&&a.query&&b.query)return {type:'plan',steps:[{...a,query:bare(a.query)},{...b,query:bare(b.query)}]};}
    return null;
  }
  if(!intent||intent.type!=='ai')return null;
  {const lead=t.match(/^(?:also|and|then|and then)[, ]+((?:search|look up|find|google)\b.+)$/i);if(lead){const i=parse(lead[1]);if(i?.type==='search'&&i.query)return {...i,query:bare(i.query)};}}
  const prev=lastSearch(messages,text,parse);if(!prev)return null;
  let m=t.match(/^(?:(?:and|now|also|then)[, ]+)?(?:try|use|search|do it on|do it in|on)\s+(youtube|google maps|maps|amazon|wikipedia|reddit|github|ebay|google)(?:\s+instead|\s+again)$/i);
  if(m)return {type:'search',query:prev.query,site:SITES[m[1].toLowerCase()]};
  // "And on Google": the same search somewhere else.
  m=t.match(/^(?:(?:and|now|also|then)[, ]+)?(?:(?:try|search|do it) )?on (youtube|google maps|maps|amazon|wikipedia|reddit|github|ebay|google)$/i);
  if(m)return {type:'search',query:prev.query,site:SITES[m[1].toLowerCase()]};
  m=t.match(/^(?:search again(?: with| for)?|now|and|also|but|only|just|add|with|make it|make that|narrow (?:it )?(?:down )?to|refine (?:it )?to)\s+(.{2,30}?)(?: ones?| options?| results?)?$/i);
  if(m){const term=m[1].replace(/^(?:only|just|the|more|some)\s+/i,'').trim();
    if(term&&!/^(?:search|look up|find|google)\b/i.test(term)&&term.split(' ').length<=3&&!/^(?:ok|okay|yes|no|thanks|thank you|sure|please|that|this|it)$/i.test(term)){
      const query=/^(?:near|in|at|with|under|open|for|nearby)\b/i.test(term)?`${prev.query} ${term}`:`${term} ${prev.query}`;
      const out={type:'search',query:query.trim()};if(prev.site)out.site=prev.site;return out;}}
  return null;
}
module.exports={refine,splitSearches,lastSearch};
