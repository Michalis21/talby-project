'use strict';
const DEFAULT_PLANS=Object.freeze({
  free:Object.freeze({name:'Talby Free',dailyRequests:10,periodRequests:10,period:'day',maxInput:6000,maxOutput:1200,budgetMicro:100000}),
  premium:Object.freeze({name:'Talby Premium',dailyRequests:100,periodRequests:1000,period:'subscription',maxInput:12000,maxOutput:2400,budgetMicro:2700000})
});
// Launch prices decided by the owner on 15 Dec 2026: EUR 9.99 / USD 9.99 a month,
// EUR 89.99 / USD 89.99 a year (25% off twelve months). EUR is tax inclusive
// (EU rule); USD follows US custom, with sales tax added at checkout. One Stripe
// price per interval carries both currencies through currency_options.
// The Premium AI budget (2.7 M micro-USD, about EUR 2.50) is a hard cap: the
// worst case still leaves Talby about EUR 4.63 a month (docs/v3/TOLBY_AND_PREMIUM_PLAN.md).
const LAUNCH_OFFERS=Object.freeze({
  month:Object.freeze({interval:'month',currencies:Object.freeze({eur:Object.freeze({amount:999,taxBehavior:'inclusive'}),usd:Object.freeze({amount:999,taxBehavior:'exclusive'})})}),
  year:Object.freeze({interval:'year',currencies:Object.freeze({eur:Object.freeze({amount:8999,taxBehavior:'inclusive'}),usd:Object.freeze({amount:8999,taxBehavior:'exclusive'})})})
});
const LAUNCH_OFFER=Object.freeze({amount:LAUNCH_OFFERS.month.currencies.eur.amount,currency:'eur',taxBehavior:'inclusive'});
// Share of a year saved by paying yearly, for honest "save N%" copy.
function yearlySaving(currency='eur'){const m=LAUNCH_OFFERS.month.currencies[currency],y=LAUNCH_OFFERS.year.currencies[currency];if(!m||!y)return 0;return Math.round(100*(1-y.amount/(12*m.amount)));}
// Names the first launch-offer mismatch, or returns '' when the catalog matches:
// EUR 9.99 / USD 9.99 a month and EUR 89.99 / USD 89.99 a year.
function offerMismatch(catalog) {
  for (const [interval, offer] of Object.entries(LAUNCH_OFFERS)) {
    const got = catalog.offers?.[interval];
    if (!got) { if (interval === 'month') return 'monthly price missing'; continue; }
    if (got.currency !== 'eur') return interval+'ly price must be in EUR first';
    for (const [currency, want] of Object.entries(offer.currencies)) {
      const price = got.prices?.[currency];
      const tax = want.taxBehavior === 'inclusive' ? 'Tax included.' : 'Taxes calculated at checkout.';
      if (!price || price.amount !== want.amount || price.tax !== tax) {
        return `${interval}ly ${currency.toUpperCase()} ${(want.amount/100).toFixed(2)} (${want.taxBehavior})`;
      }
    }
  }
  return '';
}

function validatePlans(plans=DEFAULT_PLANS){
  if(!plans||Object.keys(plans).sort().join(',')!=='free,premium')throw new Error('Configure exactly the Free and Premium plans.');
  const result={};for(const [id,p] of Object.entries(plans)){
    if(!p||typeof p.name!=='string'||p.name.length<1||p.name.length>60||p.period!==(id==='free'?'day':'subscription'))throw new Error('Invalid plan definition.');
    for(const [key,max] of Object.entries({dailyRequests:100000,periodRequests:1000000,maxInput:80000,maxOutput:16000,budgetMicro:1000000000}))if(!Number.isSafeInteger(p[key])||p[key]<1||p[key]>max)throw new Error(`Invalid ${id} plan ${key}.`);
    result[id]=Object.freeze({...p});
  }return Object.freeze(result);
}
module.exports={DEFAULT_PLANS,LAUNCH_OFFER,LAUNCH_OFFERS,offerMismatch,yearlySaving,validatePlans};
