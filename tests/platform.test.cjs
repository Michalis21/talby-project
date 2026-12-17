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

test('available memory on a Mac counts reclaimable pages', () => {
  const vm = 'Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages free:      1000.\nPages inactive:  60000.\nPages speculative: 500.\nPages purgeable: 500.\n';
  const mem = platform.availableMemory({ freemem: () => 16384 * 1000 }, 'darwin', () => vm, () => 1e12);
  assert.equal(mem, 62000 * 16384);
  assert.equal(platform.availableMemory({ freemem: () => 123 }, 'win32'), 123);
});
