'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { MacBridge } = require('../src/core/mac-bridge.cjs');

function fake(replyFor) {
  return () => {
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stdin = { write: line => { const req = JSON.parse(line); setImmediate(() => child.stdout.write(replyFor(req) + '\n')); } };
    child.kill = () => { child.killed = true; };
    return child;
  };
}

test('mac bridge sends one JSON line per call and parses the reply', async () => {
  const seen = [];
  const bridge = new MacBridge({ helperPath: '/x', spawnProcess: fake(req => { seen.push(req); return JSON.stringify({ ok: true, clicked: true, matches: 1, window: { app: 'Notes', pid: 4 } }); }) });
  assert.equal((await bridge.clickFront('Archive')).clicked, true);
  assert.deepEqual(await bridge.foreground(), { app: 'Notes', pid: 4 });
  assert.deepEqual(seen.map(r => r.action), ['click-front', 'foreground']);
  bridge.close();
});

test('mac bridge fails closed with a readable message', async () => {
  const bridge = new MacBridge({ helperPath: '/x', spawnProcess: fake(() => JSON.stringify({ ok: false, error: 'Accessibility permission is off.' })) });
  await assert.rejects(bridge.clickPoint(1, 2), /Accessibility permission is off/);
  const bad = new MacBridge({ helperPath: '/x', spawnProcess: fake(() => 'not json') });
  await assert.rejects(bad.version(), /invalid reply/);
  bridge.close(); bad.close();
});

test('mac bridge times out instead of hanging', async () => {
  const bridge = new MacBridge({ helperPath: '/x', timeout: 30, spawnProcess: () => { const c = new EventEmitter(); c.stdout = new PassThrough(); c.stdin = { write() {} }; c.kill = () => {}; return c; } });
  await assert.rejects(bridge.version(), /did not respond in time/);
});
