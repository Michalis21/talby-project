const test=require('node:test'),assert=require('node:assert/strict');
const {fixMisheard}=require('../src/core/misheard.cjs');
const {parseIntent}=require('../src/core/intent.cjs');
test('a short command that came back as a sound-alike is repaired',()=>{
  assert.equal(fixMisheard('Pass the music.'),'Pause the music.');assert.equal(fixMisheard('Cause the music'),'Pause the music.');
  assert.equal(fixMisheard('Newt.'),'Mute.');assert.equal(fixMisheard('Nude the sound.'),'Mute the sound.');assert.equal(fixMisheard('On mute.'),'Unmute.');
  for(const said of ['Pass the music.','Newt.','On mute.'])assert.ok(!['ai','clarify','blocked'].includes(parseIntent(fixMisheard(said)).type),said);
});
test('real sentences with those words are left exactly as spoken',()=>{
  for(const said of ['Pass the salt.','What is a newt?','Meet Anna at five.','Cause and effect','Search for newt pictures','Open the music pass','','Pause the music.'])assert.equal(fixMisheard(said),said);
  assert.equal(fixMisheard(null),null);
});
