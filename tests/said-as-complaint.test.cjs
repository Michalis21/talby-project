const test=require('node:test'),assert=require('node:assert/strict');
const {parseIntent}=require('../src/core/intent.cjs');
test('a complaint or "shut it off" is the command it means (CAT-A643)',()=>{
  for(const q of ["it's too loud",'too loud','that is way too loud'])assert.deepEqual(parseIntent(q),{type:'system',control:'volume-down'},q);
  assert.deepEqual(parseIntent("it's too bright"),{type:'system',control:'brightness-down'});
  for(const q of ['shut the music off','turn off the music','kill the music'])assert.deepEqual(parseIntent(q),{type:'media',key:'stop'},q);
  assert.notEqual(parseIntent('turn the music down').type,'media');
  assert.equal(parseIntent('is it too loud in a concert').type,'ai');
});
test('too quiet, send to the printer and show battery act on this PC (CAT-A644)',()=>{
  for(const q of ["it's too quiet",'that is far too quiet'])assert.deepEqual(parseIntent(q),{type:'system',control:'volume-up'},q);
  assert.deepEqual(parseIntent('send this to the printer'),parseIntent('print this'));
  assert.deepEqual(parseIntent('show battery'),{type:'system',control:'battery'});
  assert.equal(parseIntent('is it too quiet in here').type,'ai');
});

test('spoken lead-ins and "full volume" are understood',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs');
  for(const said of ['Yeah stop the music','Make it full volume','Volume all the way up','Max out the volume',"what's my battery at",'play the next one']){
    const got=interpretRequest(said);assert.ok(!['ai','clarify'].includes((got.intent||got).type),said);
  }
});
