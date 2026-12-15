'use strict';
// Premium launch offer (decided 15 Dec 2026): EUR 9.99 / USD 9.99 a month and
// EUR 89.99 / USD 89.99 a year, one Stripe price per interval with currency_options.
const test=require('node:test'),assert=require('node:assert/strict');
const {Store}=require('../server/store.cjs'),{Billing}=require('../server/billing.cjs');
const {LAUNCH_OFFERS,DEFAULT_PLANS,yearlySaving,offerMismatch}=require('../server/plan-policy.cjs');

const price=(id,interval,eur,usd,{live=false,usdTax='exclusive'}={})=>({id,active:true,type:'recurring',livemode:live,
  recurring:{interval,interval_count:1,usage_type:'licensed'},billing_scheme:'per_unit',unit_amount:eur,currency:'eur',tax_behavior:'inclusive',
  currency_options:{eur:{unit_amount:eur,tax_behavior:'inclusive'},...(usd?{usd:{unit_amount:usd,tax_behavior:usdTax}}:{})}});
function fakeStripe(prices){
  const created=[];
  return {created,
    prices:{retrieve:async(id,opts)=>{assert.deepEqual(opts,{expand:['currency_options']});const p=prices[id];if(!p)throw new Error('missing');return p;}},
    customers:{create:async()=>({id:'cus_1'})},
    subscriptions:{list:async()=>({data:[],has_more:false})},
    checkout:{sessions:{list:async()=>({data:[],has_more:false}),create:async(body)=>{created.push(body);return {status:'open',url:'https://checkout.stripe.com/c/pay/cs_test_1'};}}}};
}

test('the launch offer is 9.99 a month and 89.99 a year in EUR and USD, saving 25%',()=>{
  assert.equal(LAUNCH_OFFERS.month.currencies.eur.amount,999);assert.equal(LAUNCH_OFFERS.month.currencies.usd.amount,999);
  assert.equal(LAUNCH_OFFERS.year.currencies.eur.amount,8999);assert.equal(LAUNCH_OFFERS.year.currencies.usd.amount,8999);
  assert.equal(LAUNCH_OFFERS.month.currencies.eur.taxBehavior,'inclusive','EU prices include VAT');
  assert.equal(yearlySaving('eur'),25);assert.equal(yearlySaving('usd'),25);
  // Hard AI cap: 2.7 M micro-USD is about EUR 2.50, so the worst case keeps Talby profitable.
  assert.equal(DEFAULT_PLANS.premium.budgetMicro,2700000);
});

test('catalog returns both intervals and currencies, and live mode accepts the exact launch prices',async()=>{
  const stripe=fakeStripe({price_m:price('price_m','month',999,999,{live:true}),price_y:price('price_y','year',8999,8999,{live:true})});
  const billing=new Billing({stripe,priceId:'price_m',yearlyPriceId:'price_y',live:true});
  const c=await billing.catalog({fresh:true});
  assert.equal(c.amount,999);assert.equal(c.interval,'month');assert.equal(c.tax,'Tax included.');
  assert.equal(c.offers.year.amount,8999);assert.equal(c.offers.year.prices.usd.amount,8999);
  assert.equal(c.offers.month.prices.usd.tax,'Taxes calculated at checkout.');
  assert.equal(c.yearlySavingPercent,25);
  assert.equal(offerMismatch(c),'');
});

test('live mode refuses the old 14.99 price, a missing USD option, or a wrong yearly amount',async()=>{
  for(const [m,y] of [[price('price_m','month',1499,1499,{live:true}),price('price_y','year',8999,8999,{live:true})],
    [price('price_m','month',999,null,{live:true}),price('price_y','year',8999,8999,{live:true})],
    [price('price_m','month',999,999,{live:true}),price('price_y','year',9999,9999,{live:true})],
    [price('price_m','month',999,999,{live:true,usdTax:'inclusive'}),price('price_y','year',8999,8999,{live:true})]]){
    const billing=new Billing({stripe:fakeStripe({price_m:m,price_y:y}),priceId:'price_m',yearlyPriceId:'price_y',live:true});
    await assert.rejects(billing.catalog({fresh:true}),/being verified/);
  }
});

test('a yearly price on a monthly slot is refused, and offerMismatch names what is wrong in test mode',async()=>{
  const wrongSlot=new Billing({stripe:fakeStripe({price_m:price('price_m','year',8999,8999)}),priceId:'price_m'});
  await assert.rejects(wrongSlot.catalog({fresh:true}),/not available/);
  const test=new Billing({stripe:fakeStripe({price_m:price('price_m','month',1499,null)}),priceId:'price_m'});
  const c=await test.catalog({fresh:true});
  assert.match(offerMismatch(c),/monthly EUR 9\.99/);
  assert.equal(c.offers.year,undefined,'no yearly offer without a yearly price');
});

test('checkout uses the chosen interval’s price and records it; yearly without a price fails kindly',async t=>{
  const store=new Store(':memory:');t.after(()=>store.close());
  const user=store.identity('a','a@example.invalid');
  const stripe=fakeStripe({price_m:price('price_m','month',999,999),price_y:price('price_y','year',8999,8999)});
  const billing=new Billing({store,stripe,priceId:'price_m',yearlyPriceId:'price_y',origin:'https://talby.invalid'});
  await billing.checkout(user,{interval:'year'});
  assert.equal(stripe.created[0].line_items[0].price,'price_y');
  assert.deepEqual(stripe.created[0].metadata,{talby_price:'price_y',talby_interval:'year'});
  await billing.checkout(user);
  assert.equal(stripe.created[1].line_items[0].price,'price_m');
  await assert.rejects(billing.checkout(user,{interval:'week'}),/monthly or yearly/);
  const monthOnly=new Billing({store,stripe,priceId:'price_m',origin:'https://talby.invalid'});
  await assert.rejects(monthOnly.checkout(user,{interval:'year'}),/Yearly Premium is not available yet\. Monthly still works\./);
});

test('a paid yearly subscription grants Premium like a monthly one',async t=>{
  let now=Date.parse('2027-01-01T00:00:00Z');
  const store=new Store(':memory:',()=>now);t.after(()=>store.close());
  const user=store.identity('a','a@example.invalid');store.db.prepare('UPDATE users SET customer=? WHERE id=?').run('cus_1',user.id);
  const end=Math.floor(now/1000)+365*86400;
  const stripe={subscriptions:{list:async()=>({has_more:false,data:[{id:'sub_1',livemode:false,status:'active',metadata:{talby_user:user.id},
    latest_invoice:{status:'paid',amount_paid:8999},items:{data:[{price:{id:'price_y'},current_period_start:Math.floor(now/1000),current_period_end:end}]}}]})}};
  const billing=new Billing({store,stripe,priceId:'price_m',yearlyPriceId:'price_y'});
  await billing.reconcile('cus_1');
  const after=store.user(user.id);assert.equal(after.plan,'premium');assert.equal(after.paid_until,end*1000);
});
