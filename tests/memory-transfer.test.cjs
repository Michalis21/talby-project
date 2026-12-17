'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {exportPrompt,parseReply}=require('../src/core/memory-transfer.cjs');
test('the prompt works for any assistant and asks it to leave private details out',()=>{
  assert.match(exportPrompt,/Category \| fact/);assert.match(exportPrompt,/Leave out passwords/);assert.doesNotMatch(exportPrompt,/ChatGPT|Claude|Gemini/);
});
test('accepts the formats assistants actually reply in',()=>{
  const chatgpt='Here is what I know about you:\n\n**Work**\n- Teaches physics at a high school\n- Runs a small YouTube channel\n\n**Interests**\n- Chess\n\nHope this helps!';
  assert.deepEqual(parseReply(chatgpt).items.map(i=>i.label),['Work · Teaches physics at a high school','Work · Runs a small YouTube channel','Interests · Chess']);
  const claude='```\nAbout | Lives in Athens.\nStyle: Prefers short, direct answers.\nLanguage | English\nAnswers | concise\n```';
  assert.deepEqual(parseReply(claude).items.map(i=>i.label),['About · Lives in Athens.','Style · Prefers short, direct answers.','Answer language · English','Answer length · Concise']);
  const numbered='## Hobbies\n1. Rock climbing\n2. Jazz piano\n## Tools\n1. Uses VS Code and Figma';
  assert.deepEqual(parseReply(numbered).items.map(i=>i.category),['Interests','Interests','Tools']);
});
test('drops credentials, contact details and special-category data',()=>{
  const r=parseReply('About | Email is anna@example.com\nAbout | IBAN GR16 0110 1250 0000 0001 2300 695\nAbout | Takes medication for anxiety\nAbout | Votes for the Green party politically\nWork | Is an architect');
  assert.deepEqual(r.items.map(i=>i.text),['Is an architect']);assert.equal(r.skipped.sensitive,4);
});
test('chatter outside the list is ignored',()=>{const r=parseReply('Sure! Here’s a summary:\n- Loves hiking\nLet me know if you want more.');assert.deepEqual(r.items.map(i=>i.text),['Loves hiking']);});
