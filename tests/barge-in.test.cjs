'use strict';
// Talby stops talking the moment the person starts a new request (wake word, shortcut or button),
// and never starts reading an answer aloud over a recording that is already under way.
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const main=fs.readFileSync(path.join(__dirname,'..','src','main.cjs'),'utf8');
test('every activation silences Talby before the microphone opens',()=>{
  const body=main.slice(main.indexOf('function activate(sendCapture=true){'),main.indexOf('function requireVoiceReview('));
  assert.ok(body.indexOf('speechEngine.stop()')>-1&&body.indexOf('speechEngine.stop()')<body.indexOf("voice?.send({type:'capture'})"));
});
test('reading aloud is skipped while a new request is being recorded',()=>{
  const body=main.slice(main.indexOf('async function readAloud('),main.indexOf('async function readAloud(')+600);
  assert.match(body,/!\['starting','capturing'\]\.includes\(voicePhase\)/);
});
