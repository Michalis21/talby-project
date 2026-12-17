'use strict';
const {createHmac, timingSafeEqual} = require('node:crypto');
const {fail} = require('./policy.cjs');

const prefix = '/v1/preview/billing';
const previewOrigin = 'http://127.0.0.1:8787';
const hexKey = /^[0-9a-f]{64}$/;
const firebaseJwks = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

function readPreviewSettings(env, {origin, host, port, routes, trustLoopbackProxy}) {
  if (!env.TALBY_PREVIEW_BILLING || env.TALBY_PREVIEW_BILLING === '0') return null;
  if (env.TALBY_PREVIEW_BILLING !== '1' || env.TALBY_PAYMENTS_MODE !== 'test' ||
      env.NODE_ENV === 'production' || origin !== previewOrigin || host !== '127.0.0.1' ||
      port !== 8787 || routes.length || trustLoopbackProxy || !env.TALBY_DATA) {
    throw new Error('Preview billing requires explicit test mode, a private data directory and a direct loopback gateway with no cloud routes.');
  }
  if (!hexKey.test(env.TALBY_PREVIEW_BILLING_KEY || '')) {
    throw new Error('Set a 32-byte lowercase hex pairing key for preview billing.');
  }
  if (!/^[a-z][a-z0-9-]{4,29}$/.test(env.TALBY_FIREBASE_PROJECT_ID || '')) {
    throw new Error('Set the Firebase project ID for preview billing.');
  }
  return {
    key: Buffer.from(env.TALBY_PREVIEW_BILLING_KEY, 'hex'),
    projectId: env.TALBY_FIREBASE_PROJECT_ID
  };
}

function createFirebaseVerifier({jwtVerify, createRemoteJWKSet}, projectId, now = Date.now) {
  const issuer = 'https://securetoken.google.com/'+projectId;
  const keys = createRemoteJWKSet(new URL(firebaseJwks), {timeoutDuration: 4000});
  return async token => {
    const {payload, protectedHeader} = await jwtVerify(token, keys, {
      issuer, audience: projectId, algorithms: ['RS256'],
      requiredClaims: ['iat', 'exp', 'sub', 'auth_time']
    });
    const seconds = Math.floor(now()/1000);
    if (!protectedHeader.kid || payload.aud !== projectId ||
        !Number.isInteger(payload.iat) || payload.iat > seconds ||
        !Number.isInteger(payload.auth_time) || payload.auth_time < 0 || payload.auth_time > seconds ||
        typeof payload.sub !== 'string' || !payload.sub.trim() || payload.sub.length > 128 ||
        payload.email_verified !== true || typeof payload.email !== 'string' ||
        !payload.email.includes('@') || payload.email.length > 254 ||
        payload.firebase?.sign_in_provider !== 'google.com' || payload.firebase.tenant) {
      throw new Error('Firebase account verification failed.');
    }
    return {subject: 'firebase-preview:'+projectId+':'+payload.sub, email: payload.email};
  };
}

function createPreviewBilling({key, verifyIdentity, store, billing}) {
  return async (req, url, send, read) => {
    if (req.socket.remoteAddress !== '127.0.0.1' || req.headers.host !== '127.0.0.1:8787' ||
        req.headers.origin || req.headers['x-forwarded-for'] || req.headers.forwarded) {
      fail(403, 'preview_local', 'Billing preview is available only from the local Talby app.');
    }
    const route = req.method+' '+url.pathname.slice(prefix.length);
    if (route === 'GET /proof') {
      const challenge = url.searchParams.get('challenge') || '';
      if (!hexKey.test(challenge)) fail(400, 'preview_challenge', 'Invalid billing challenge.');
      const proof = createHmac('sha256', key).update('talby-billing-preview-v1:'+challenge, 'ascii').digest('hex');
      return send(200, {proof});
    }

    if (!['GET /account', 'POST /checkout', 'POST /portal'].includes(route)) fail(404, 'route', 'Not found.');
    const sentKey = req.headers['x-talby-preview-key'];
    if (!hexKey.test(sentKey || '') || !timingSafeEqual(Buffer.from(sentKey, 'hex'), key)) {
      fail(401, 'preview_key', 'The desktop app is not paired to billing preview.');
    }
    const token = /^Bearer ([A-Za-z0-9_.-]{1,8192})$/.exec(req.headers.authorization || '')?.[1];
    if (!token) fail(401, 'preview_auth', 'Sign in to Talby with Google to use the billing preview.');
    const identity = await verifyIdentity(token).catch(() => null);
    if (!identity) fail(401, 'preview_auth', 'Your Google sign-in could not be verified. Please sign in again.');
    const user = store.identity(identity.subject, identity.email);
    if (route === 'GET /account') {
      const {plan} = store.usage(user);
      const catalog = await billing.catalog().catch(() => ({available: false, temporarilyUnavailable: true}));
      if (catalog.available && catalog.test !== true) fail(503, 'billing', 'The test billing catalog is unavailable.');
      return send(200, {catalog, usage: {plan, name: plan === 'premium' ? 'Talby Premium (test)' : 'Talby Free'}});
    }
    const body = await read(req);
    const result = await (route === 'POST /checkout'
      ? billing.checkout(user, {interval: body?.interval === 'year' ? 'year' : 'month'})
      : billing.portal(user));
    const target = new URL(result.url);
    const expectedHost = route === 'POST /checkout' ? 'checkout.stripe.com' : 'billing.stripe.com';
    if (target.protocol !== 'https:' || target.hostname !== expectedHost || target.port ||
        target.username || target.password) fail(503, 'billing', 'Stripe returned an invalid destination.');
    return send(200, {url: target.href});
  };
}

module.exports = {prefix, readPreviewSettings, createFirebaseVerifier, createPreviewBilling};
