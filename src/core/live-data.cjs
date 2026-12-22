'use strict';
const {rx}=require('./rx.cjs');
// Questions whose answer changes by the hour (news, prices, scores, exchange rates, traffic).
// An on-device model only knows what it learned before it shipped, so it would answer these
// with stale facts in a confident voice. Talby opens a live web search instead: current,
// instant, and honest about where the answer comes from.
const CURRENCY='(?:us |american |canadian |australian )?(?:dollars?|usd|\\$|euros?|eur|€|pounds?(?: sterling)?|gbp|£|yen|jpy|francs?|chf|yuan|cny|rupees?|inr|pesos?|mxn|lira|try|zloty|pln|kronor|kroner|sek|nok|dkk|cad|aud|bitcoin|btc)';
const CODE={dollar:'USD',dollars:'USD',usd:'USD',$:'USD','us dollars':'USD','american dollars':'USD','canadian dollars':'CAD',cad:'CAD','australian dollars':'AUD',aud:'AUD',euro:'EUR',euros:'EUR',eur:'EUR','€':'EUR',pound:'GBP',pounds:'GBP','pounds sterling':'GBP',gbp:'GBP','£':'GBP',yen:'JPY',jpy:'JPY',franc:'CHF',francs:'CHF',chf:'CHF',yuan:'CNY',cny:'CNY',rupee:'INR',rupees:'INR',inr:'INR',peso:'MXN',pesos:'MXN',mxn:'MXN',lira:'TRY',try:'TRY',zloty:'PLN',pln:'PLN',kronor:'SEK',sek:'SEK',kroner:'NOK',nok:'NOK',dkk:'DKK',bitcoin:'BTC',btc:'BTC'};
const code=w=>CODE[String(w).trim()]||CODE[String(w).trim().replace(/^(?:us|american) /,'')]||String(w).trim().toUpperCase();
const ASSET='(bitcoin|btc|ethereum|eth|solana|dogecoin|gold|silver|oil|crude oil|brent|natural gas)';

function parseLiveData(text){
  if(typeof text!=='string')return null;
  const t=text.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[’‘]/g,"'").replace(/[?.!]+$/,'').replace(/\s+/g,' ').trim()
    .replace(/^(?:hey |ok |okay )?talby[,!]?\s*/,'').replace(/^(?:please |can you (?:tell me |check )?|could you (?:tell me |check )?|tell me )/,'');
  if(!t||t.length>90)return null;
  let m;
  const q=query=>({type:'search',query});
  // News
  if(/^(?:what'?s|what is) (?:in )?the news(?: today| right now)?$|^(?:show me |read me |give me |get me )?(?:today'?s |the latest |latest |the top |top |breaking )?(?:news|headlines)(?: today| now)?$|^(?:what'?s|what are) (?:the )?(?:latest |top |today'?s )?headlines(?: today)?$|^what'?s happening in the world(?: today)?$/.test(t))return q('news today');
  if((m=t.match(/^(?:what'?s the |the )?(?:latest|recent) news (?:about|on|from) (.{2,50})$|^what'?s the latest (?:news )?(?:on|about|with) (.{2,50})$|^(?:any )?news (?:about|on) (.{2,50})$/)))return q(((m[1]||m[2]||m[3]).trim())+' news');
  // Prices: crypto, metals, oil, stocks
  if((m=t.match(rx(`^(?:what'?s |what is |check )?(?:the )?(?:current |live |today'?s )?(?:price of |value of )${ASSET}(?: today| now| right now)?$|^${ASSET} price(?: today| now| right now)?$|^how much is (?:a |one |1 )?${ASSET}(?: worth)?(?: today| now| right now)?$`))))return q(((m[1]||m[2]||m[3]).trim())+' price');
  if((m=t.match(/^(?:what'?s |what is |check )?(?:the )?(?:current |live |today'?s )?(?:stock|share) price (?:of|for) ([a-z0-9&.' -]{2,30})$|^([a-z0-9&.' -]{2,30}?) (?:stock|share) price(?: today| now)?$|^how (?:is|are) ([a-z0-9&.' -]{2,30}?) (?:stock|shares) doing(?: today)?$|^how (?:is|did) the (stock market|dow|nasdaq|s&p 500|s and p 500|ftse) (?:doing|do)(?: today)?$/)))return q(((m[1]||m[2]||m[3]||m[4]).trim())+(m[4]?' today':' stock price'));
  // Exchange rates
  if((m=t.match(rx(`^(?:convert |change |what'?s |what is |how much is )?(\\d[\\d,.]*) ?(${CURRENCY}) (?:to|into|in) (${CURRENCY})$`))))return q(`${m[1].replace(/,/g,'')} ${code(m[2])} to ${code(m[3])}`);
  if((m=t.match(rx(`^(?:what'?s |what is )?(?:the )?(?:exchange rate|rate) (?:of |for |from )?(${CURRENCY}) (?:to|into|and|vs) (${CURRENCY})(?: today)?$`))))return q(`${code(m[1])} to ${code(m[2])}`);
  // Sports
  if((m=t.match(/^who won (?:the )?(.{3,40}?)(?: game| match)?(?: last night| yesterday| today| tonight)?$/))&&!/\b(?:war|election|nobel|oscar|world war|argument)\b/.test(m[1]))return q('who won '+m[1].trim()+' '+(/(?:last night|yesterday)$/.test(t)?'yesterday':'today').trim());
  if(/^(?:what'?s|what is) the score$|^(?:live )?scores$/.test(t))return q('live scores');
  if((m=t.match(/^(?:what'?s|what is) the score (?:of |in |for )?(?:the )?(.{3,40}?)(?: game| match)?$|^did (?:the )?(.{3,30}) win(?: last night| yesterday| today)?$/)))return q((m[1]||m[2]).trim()+' score');
  // Traffic
  if((m=t.match(/^(?:how'?s|how is|what'?s|what is) (?:the )?traffic(?: like)?(?: (?:to|on|near|around|in) (.{2,50}))?(?: right now| now| today)?$/)))return q('traffic'+(m[1]?' to '+m[1].trim().replace(/^the /,''):' near me'));
  return null;
}
module.exports={parseLiveData};
