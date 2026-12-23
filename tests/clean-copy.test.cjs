const test=require('node:test'),assert=require('node:assert');
const {cleanCopy,cleanLink}=require('../src/core/clean-copy.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');

test('tracking tags and redirect wrappers go; the rest of the address is untouched',()=>{
  assert.equal(cleanLink('https://example.com/p?id=7&q=a+b%20c&utm_source=x&fbclid=y#top').link,'https://example.com/p?id=7&q=a+b%20c#top');
  assert.equal(cleanLink('https://youtu.be/abc?si=123&t=9').link,'https://youtu.be/abc?t=9');
  assert.equal(cleanLink('https://shop.example.com/?si=large').link,'https://shop.example.com/?si=large');
  assert.equal(cleanLink('https://www.google.com/url?q=https%3A%2F%2Fexample.com%2Fdoc%3Fgclid%3D1&sa=D').link,'https://example.com/doc');
  assert.equal(cleanLink('mailto:a@b.c'),null);
});

test('lines a PDF broke are rejoined, lists and short lines stay',()=>{
  const broken='The committee agreed that the new sched-\nule will start in March and that every team\nshould send its plan.\n\n- first point\n- second point\nRegards\nanna';
  const {text,notes}=cleanCopy(broken);
  assert.equal(text,'The committee agreed that the new schedule will start in March and that every team should send its plan.\n\n- first point\n- second point\nRegards\nanna');
  assert.deepEqual(notes,['rejoined 2 broken lines']);
  assert.deepEqual(cleanCopy('plain line').notes,[]);
});

test('the phrases reach the clipboard action',()=>{
  for(const said of ['clean what I copied','Clean up what I copied','clean the link I copied','remove tracking from the copied link','fix the line breaks in what I copied'])
    assert.deepEqual(interpretRequest(said),{type:'clipboard',op:'transform',transform:'clean'},said);
});
