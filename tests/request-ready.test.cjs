const test=require('node:test'),assert=require('node:assert/strict');
const {readyPause,READY}=require('../src/core/request-ready.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const pause=text=>readyPause(text,interpretRequest);
test('a whole request ends the wait early',()=>{
  for(const said of ['Open Spotify.','Set a timer for 10 minutes','Maximize Notepad','Remind me to call Anna at five.','Turn the volume down to 30%.',"Search YouTube and open MrBeast's show.",'Search for flights to Rome','Take a note buy milk','What is the capital of France?'])assert.equal(pause(said),READY,said);
});
test('an unfinished or unclear request keeps the normal pause',()=>{
  for(const said of ['Remind me to call Anna','Set a timer','Email Anna','I was thinking about the trip','Open Spotify,','','x'.repeat(300)])assert.equal(pause(said),null,said);
  assert.equal(readyPause('Open Spotify',()=>{throw new Error('x');}),null);
});
test('changing your mind ends the wait early too, once it is whole',()=>{
  for(const said of ['No, never mind.','Never mind','Actually, no','No, make it thirty.','No, make it 15 minutes','Wait, I meant 70%'])assert.equal(pause(said),READY,said);
  for(const said of ['No','No,','Actually','No, make it','No, I meant','No, I meant the','Wait'])assert.equal(pause(said),null,said);
});
