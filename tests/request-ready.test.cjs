const test=require('node:test'),assert=require('node:assert/strict');
const {readyPause,READY,QUICK,ANSWER}=require('../src/core/request-ready.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const pause=text=>readyPause(text,interpretRequest);
test('a whole request ends the wait early',()=>{
  for(const said of ['Open Spotify.','Set a timer for 10 minutes','Remind me to call Anna at five.',"Search YouTube and open MrBeast's show.",'Search for flights to Rome','Take a note buy milk','What is the capital of France?'])assert.equal(pause(said),READY,said);
});
test('an unfinished or unclear request keeps the normal pause',()=>{
  for(const said of ['Remind me to call Anna','Set a timer','Email Anna','I was thinking about the trip','Open Spotify,','','x'.repeat(300)])assert.equal(pause(said),null,said);
  assert.equal(readyPause('Open Spotify',()=>{throw new Error('x');}),null);
});
test('changing your mind ends the wait early too, once it is whole',()=>{
  for(const said of ['No, never mind.','Never mind','Actually, no','No, make it thirty.','No, make it 15 minutes','Wait, I meant 70%'])assert.equal(pause(said),READY,said);
  for(const said of ['No','No,','Actually','No, make it','No, I meant','No, I meant the','Wait'])assert.equal(pause(said),null,said);
});
test('controls that are done and undone in a moment wait least',()=>{
  for(const said of ['Mute the sound','Unmute','Pause the music.','Next song','Volume up','Louder','Turn the volume down to 30%.','Maximize Notepad','Minimize this window'])assert.equal(pause(said),QUICK,said);
  // Anything that saves, closes, locks, opens or may still get a number keeps the longer pause.
  for(const said of ['Turn the volume down','Turn up the brightness and open Spotify','Close Notepad','Lock the computer','Set a timer for 10 minutes','Open Spotify','Take a note buy milk'])assert.notEqual(pause(said),QUICK,said);
});
test('a question answered on the spot waits less than anything that acts (CAT-A379)',()=>{
  assert.ok(QUICK<ANSWER&&ANSWER<READY);
  for(const said of ['What time is it?','What is 15% of 200?','What is the weather in Athens?','How much battery do I have?','What is using my CPU?','What song is this?','What does ubiquitous mean?','10 am London time in Athens','Call an ambulance.','What are my timers?'])assert.equal(pause(said),ANSWER,said);
  for(const said of ['Thank you.','Good job.'])assert.equal(pause(said),READY,said);
  for(const said of ['What is 5 plus','What is 15% of','What time is it in'])assert.equal(pause(said),null,said);
  for(const said of ['Set a timer for 5 minutes','Remind me to call Anna at five.','Empty the recycle bin','Shut down the computer'])assert.notEqual(pause(said),ANSWER,said);
});
