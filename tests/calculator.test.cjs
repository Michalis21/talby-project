'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {interpretRequest, previewRoute, routeMetadata} = require('../src/core/request-routing.cjs');
const {TaskRuntime} = require('../src/core/runtime.cjs');

test('short arithmetic reaches a deterministic local answer through the desktop route', async () => {
  const request = 'What is 3 times 12 plus 4 times 7 minus 5? Answer with only the number.';
  const action = interpretRequest(request);
  assert.deepEqual(action, {type: 'calculation', result: '59'});
  assert.deepEqual(previewRoute(request), {route: 'control', type: 'calculation'});
  assert.deepEqual(routeMetadata(action, {configured: true, signedIn: true}), {
    route: 'control', category: 'control', reason: 'local-control',
  });
  const runtime = new TaskRuntime();
  await runtime.run(() => ({message: action.result}), {kind: action.type});
  assert.equal(runtime.taskSnapshot().status, 'completed');
  assert.equal(runtime.taskSnapshot().message, '59');
});

test('arithmetic preserves precedence and exact decimal, fraction and integer values', () => {
  for (const [text, result] of [
    ['Calculate (2 + 3) × -4', '-20'],
    ['What is 0.1 + .2?', '0.3'],
    ['7 ÷ 3', '7/3 ≈ 2.3333333333'],
    ['Calculate 12 / 3 / 2', '2'],
    ['Evaluate 1 / -8', '-0.125'],
    ['Calculate 9999999999999999 + 2', '10000000000000001'],
    ['Πόσο κάνει 1,5 επί 3 μείον 2;', '2,5'],
    ['Hey Talby, could you calculate 12 divided by 3?', '4'],
  ]) assert.deepEqual(interpretRequest(text), {type: 'calculation', result}, text);
});

test('invalid expressions stay local and get a clear error', () => {
  assert.match(interpretRequest('Calculate 1 / (2 - 2)').error, /zero/i);
  assert.match(interpretRequest('Calculate (2 + 3').error, /parentheses/i);
  assert.match(interpretRequest('Calculate 2 +').error, /operators/i);
});

test('dates, explanations, literal text and regular actions keep their own routes', () => {
  for (const text of [
    'What is 2026-11-17?', 'Explain why 2 + 2 = 4', 'Calculate spreadsheet totals',
    'Do not calculate 2 + 2', 'What is 2 + 2 in Python?', '“Calculate 2 + 2”',
  ]) assert.notEqual(previewRoute(text).type, 'calculation', text);
  assert.equal(interpretRequest('Save a note saying Calculate 2 + 2').type, 'note');
  assert.equal(interpretRequest('Open Calculator').type, 'app');
});

test('Everyday calculator wording: repeating decimals, x, powers and more lead words', () => {
  const {calculationRequest} = require('../src/core/calculator.cjs');
  const {quickAnswer} = require('../src/core/quick-answers.cjs');
  for (const [said, result] of [
    ["What's 100 divided by 7", '100/7 ≈ 14.2857142857'], ['2/3', '2/3 ≈ 0.6666666667'], ['-1/3', '-1/3 ≈ -0.3333333333'],
    ['Calculate 12 x 37', '444'], ['Compute 2+2', '4'], ['Work out 6 times 7', '42'], ['What is 2 to the power of 10', '1024'],
    ['5 squared', '25'], ['3 cubed plus 1', '28'], ['2^3^2', '512'], ['2^-2', '0.25'], ['What is 0.1+0.2', '0.3'],
  ]) assert.equal(calculationRequest(said)?.result, result, said);
  assert.match(calculationRequest('2 to the power of 5000').error, /whole-number power/);
  assert.match(calculationRequest('0^-1').error, /zero/i);
  assert.equal(quickAnswer('Work out 15% of 80')?.result, '15% of 80 is 12.');
  assert.equal(calculationRequest('Box 2 x 4'), null, 'words around an x are not a sum');
});

test('Which day a holiday falls on, however it is asked', () => {
  const {quickAnswer} = require('../src/core/quick-answers.cjs');const now = new Date(2026, 11, 9);
  for (const [said, result] of [['What day is Christmas this year?', 'Friday, 25 December 2026.'], ['When is Christmas?', 'Friday, 25 December 2026.'], ['What day does Christmas fall on?', 'Friday, 25 December 2026.'], ['What day is Christmas next year?', 'Saturday, 25 December 2027.'], ['When is New Year?', 'Friday, 1 January 2027.']])
    assert.equal(quickAnswer(said, {now})?.result, result, said);
  for (const said of ['When is my meeting?', 'When is the next bus?']) assert.equal(quickAnswer(said, {now}), null, said);
});

test('“Turn off the timer” cancels it instead of being refused', () => {
  for (const said of ['Turn off the timer', 'Switch off all timers', 'Silence the timer']) assert.equal(interpretRequest(said).type, 'timer-cancel', said);
});
