'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const platform = require('../src/core/platform.cjs');

test('platform layer reports honest capabilities per system', () => {
  assert.equal(platform.supports('windowHelper', 'win32'), true);
  assert.equal(platform.supports('windowHelper', 'darwin'), false);
  assert.equal(platform.supports('localAi', 'darwin'), true);
  assert.equal(platform.supports('nonsense', 'win32'), false);
  assert.equal(platform.modifierKey('darwin'), 'Cmd');
  assert.equal(platform.modifierKey('win32'), 'Ctrl');
  assert.equal(platform.describe('linux').platform, 'linux');
});
