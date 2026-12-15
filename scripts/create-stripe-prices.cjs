'use strict';
// Creates the Talby Premium prices in Stripe exactly as the launch offer defines them
// (server/plan-policy.cjs LAUNCH_OFFERS): EUR 9.99 / month and EUR 89.99 / year, tax included,
// each with a USD 9.99 / 89.99 currency option, taxes calculated at checkout.
//
//   STRIPE_SECRET_KEY=sk_test_… node scripts/create-stripe-prices.cjs          (dry run: prints what it would create)
//   STRIPE_SECRET_KEY=sk_live_… node scripts/create-stripe-prices.cjs --create (creates; refuses to run twice)
//
// The key is read from the environment only and never printed. Prices are created once, with
// idempotency keys, then the script prints the two env lines to set on the server.
const {LAUNCH_OFFERS}=require('../server/plan-policy.cjs');
const key=process.env.STRIPE_SECRET_KEY||'';
if(!/^(?:sk|rk)_(?:test|live)_/.test(key)){console.error('Set STRIPE_SECRET_KEY to a Stripe secret or restricted key (test or live).');process.exit(1);}
const live=/_live_/.test(key),create=process.argv.includes('--create');
const Stripe=require('stripe'),stripe=new Stripe(key);
const body=offer=>({currency:'eur',unit_amount:offer.currencies.eur.amount,tax_behavior:offer.currencies.eur.taxBehavior,
  recurring:{interval:offer.interval},
  currency_options:{usd:{unit_amount:offer.currencies.usd.amount,tax_behavior:offer.currencies.usd.taxBehavior}}});
(async()=>{
  console.log(`Mode: ${live?'LIVE':'test'}. Monthly EUR ${LAUNCH_OFFERS.month.currencies.eur.amount/100} / USD ${LAUNCH_OFFERS.month.currencies.usd.amount/100}; yearly EUR ${LAUNCH_OFFERS.year.currencies.eur.amount/100} / USD ${LAUNCH_OFFERS.year.currencies.usd.amount/100}.`);
  const existing=await stripe.products.search({query:"metadata['talby']:'premium' AND active:'true'"});
  if(existing.data.length){console.error(`A Talby Premium product already exists (${existing.data[0].id}). Nothing created; reuse its prices.`);process.exit(2);}
  if(!create){console.log('Dry run: nothing created. Add --create to create the product and both prices.');return;}
  const product=await stripe.products.create({name:'Talby Premium',description:'Tolby daily agent, cloud AI included, deeper answers.',metadata:{talby:'premium'}},{idempotencyKey:'talby-premium-product-v1'});
  const month=await stripe.prices.create({product:product.id,nickname:'Talby Premium monthly',...body(LAUNCH_OFFERS.month)},{idempotencyKey:'talby-premium-month-v1'});
  const year=await stripe.prices.create({product:product.id,nickname:'Talby Premium yearly',...body(LAUNCH_OFFERS.year)},{idempotencyKey:'talby-premium-year-v1'});
  console.log(`\nCreated in ${live?'LIVE':'test'} mode. Set these on the Talby server:\nSTRIPE_PRICE_ID=${month.id}\nSTRIPE_YEARLY_PRICE_ID=${year.id}`);
})().catch(e=>{console.error('Stripe said: '+(e.message||e));process.exit(1);});
