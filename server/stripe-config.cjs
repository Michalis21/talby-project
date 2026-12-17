'use strict';
const Stripe = require('stripe');
const {Billing} = require('./billing.cjs');
const {offerMismatch} = require('./plan-policy.cjs');

function paymentMode(env) {
  const mode = env.TALBY_PAYMENTS_MODE || 'test';
  if (mode !== 'test' && mode !== 'live') throw new Error('Set TALBY_PAYMENTS_MODE to test or live.');
  if (mode === 'live' && (env.NODE_ENV !== 'production' || env.TALBY_ENABLE_LIVE_PAYMENTS !== 'I_HAVE_VERIFIED_TEST_MODE')) {
    throw new Error('Live payments require production and an explicit deployment release gate.');
  }
  return mode;
}

function createStripeClient(secret, mode) {
  const keyPattern = mode === 'live' ? /^(sk|rk)_live_\w+$/ : /^(sk|rk)_test_\w+$/;
  if (!keyPattern.test(secret || '')) throw new Error('Stripe requires a server key matching the selected payment mode.');
  return new Stripe(secret, {maxNetworkRetries: 2, timeout: 15000});
}

async function verifyStripeAccount(stripe, expectedAccount) {
  if (!/^acct_[a-zA-Z0-9]+$/.test(expectedAccount || '')) throw new Error('Set STRIPE_EXPECTED_ACCOUNT_ID to the Talby account ID.');
  const account = await stripe.accounts.retrieve().catch(() => {
    throw new Error('Stripe account check failed. Check the selected key, account access, and connectivity.');
  });
  if (account.id !== expectedAccount) throw new Error('The Stripe key belongs to a different account.');
  return account;
}

async function verifyStripeConfiguration(env = process.env, createClient = createStripeClient) {
  const mode = paymentMode(env);
  const live = mode === 'live';
  const {STRIPE_SECRET_KEY: key, STRIPE_PRICE_ID: priceId, STRIPE_YEARLY_PRICE_ID: yearlyPriceId,
    STRIPE_PORTAL_CONFIGURATION_ID: portalId,
    STRIPE_WEBHOOK_SECRET: webhookSecret, STRIPE_EXPECTED_ACCOUNT_ID: expectedAccount} = env;
  if (!live && ![key, priceId, yearlyPriceId, portalId, webhookSecret].some(Boolean)) {
    return {stripe: null, mode, live};
  }
  const references = [
    ['STRIPE_EXPECTED_ACCOUNT_ID (account)', expectedAccount, /^acct_[a-zA-Z0-9]+$/],
    ['STRIPE_PRICE_ID (monthly price)', priceId, /^price_[a-zA-Z0-9]+$/],
    // Yearly is required for live sales and optional while testing.
    ...(live || yearlyPriceId ? [['STRIPE_YEARLY_PRICE_ID (yearly price)', yearlyPriceId, /^price_[a-zA-Z0-9]+$/]] : []),
    ['STRIPE_PORTAL_CONFIGURATION_ID (portal configuration)', portalId, /^bpc_[a-zA-Z0-9]+$/],
    ['STRIPE_WEBHOOK_SECRET (webhook signing secret)', webhookSecret, /^whsec_[a-zA-Z0-9]+$/]
  ];
  const invalid = references.filter(([, value, pattern]) => !pattern.test(value || ''));
  if (invalid.length) throw new Error('Correct these Talby Stripe settings before enabling Checkout: '+invalid.map(([name]) => name).join(', '));
  const stripe = createClient(key, mode);
  const account = await verifyStripeAccount(stripe, expectedAccount);
  if (live && (!account.charges_enabled || !account.payouts_enabled)) {
    throw new Error('Talby’s Stripe account must support charges and payouts before live Checkout.');
  }
  const [catalog, portal] = await Promise.all([
    new Billing({stripe, priceId, yearlyPriceId: yearlyPriceId || null, live}).catalog({fresh: true}),
    stripe.billingPortal.configurations.retrieve(portalId)
  ]).catch(() => {
    throw new Error('Stripe could not verify the selected price or portal configuration in this account and mode.');
  });
  const wrong = offerMismatch(catalog);
  if (wrong) throw new Error('Use the Talby launch prices in both modes: '+wrong+'.');
  const features = portal.features;
  if (!portal.active || portal.livemode !== live || !features?.subscription_cancel?.enabled ||
      !features.payment_method_update?.enabled || features.subscription_update?.enabled ||
      features.subscription_cancel.mode !== 'at_period_end') {
    throw new Error('Use an active Talby portal with period-end cancellation, payment method updates, and plan changes disabled.');
  }
  return {stripe, mode, live, priceId, yearlyPriceId: yearlyPriceId || null, portalId, webhookSecret};
}

module.exports = {paymentMode, createStripeClient, verifyStripeAccount, verifyStripeConfiguration};
