'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {FirebaseAccount} = require('../src/core/firebase-account.cjs');

test('Google sign-in serves the bundled page and closes the callback after a cancelled attempt', async () => {
  const cancelled = new Error('Test browser closed');
  let previousPath;
  const client = new FirebaseAccount({
    firebase: {authDomain:'example.invalid', projectId:'fixture'},
    async open(url) {
      const {pathname} = new URL(url);
      assert.notEqual(pathname, previousPath);
      previousPath = pathname;
      const response = await fetch(url);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      const html = await response.text();
      assert.match(html, /Continue with Google/);
      assert.doesNotMatch(html, /%%(?:NONCE|CONFIG)%%/);
      assert.ok(html.includes('nonce="' + pathname.slice(1) + '"'));
      assert.ok(response.headers.get('content-security-policy').includes("'nonce-" + pathname.slice(1) + "'"));
      const logo = await fetch(url + '/wordmark');
      assert.equal(logo.status, 200);
      assert.equal(logo.headers.get('content-type'), 'image/png');
      assert.ok((await logo.arrayBuffer()).byteLength > 0);
      throw cancelled;
    }
  });
  for (let attempt = 0; attempt < 2; attempt++) {
    await assert.rejects(client.signIn(), error => error === cancelled);
    assert.equal(client.snapshot().signingIn, false);
    assert.equal(client.snapshot().signedIn, false);
  }
});
