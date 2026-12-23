const test=require('node:test'),assert=require('node:assert/strict');
const notes=require('../src/core/problem-notes.cjs'),{parseIntent}=require('../src/core/intent.cjs');
test('“That didn’t work” is noted with the request before it, and the report can be read before it is sent',()=>{
  for(const said of ['That didn\'t work','that did not work.','no, it didn’t work','This doesn\'t work','That failed'])assert.equal(parseIntent(said).op,'flag',said);
  assert.equal(parseIntent('Copy the problem report').op,'copy');assert.equal(parseIntent('clear my problem notes').op,'clear');
  for(const other of ['that didn\'t work so try the other folder','why did that fail','report a problem with my printer'])assert.notEqual(parseIntent(other).topic,'problem',other);
  const chat=[{role:'user',text:'open spotify'},{role:'assistant',text:'Spotify is not installed.'},{role:'user',text:'that didn\'t work'},{role:'assistant',text:'Noted.'},{role:'user',text:'that didn\'t work'}];
  const list=notes.add([],notes.lastExchange(chat),0);
  assert.equal(list.length,1);assert.equal(list[0].asked,'open spotify');assert.equal(list[0].said,'Spotify is not installed.');
  assert.match(notes.report(list,{version:'1.0'}),/1\. 1970-01-01 00:00 UTC\n\s+I asked: open spotify\n\s+Talby said: Spotify is not installed\./);
  assert.equal(notes.lastExchange([{role:'user',text:'that failed'}]),null);
  assert.match(notes.add([],{asked:'my password is tiger12',said:'Saved.'},0)[0].asked,/left out/);
  assert.equal(notes.clean(Array.from({length:50},(_,i)=>({at:i,asked:'a',said:'b'}))).length,notes.MAX);
});
