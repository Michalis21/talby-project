const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const source=fs.readFileSync(path.join(__dirname,'..','src','ui','guide.js'),'utf8');

test('the guide opens and turns by voice, without taking over other commands',()=>{
  for(const said of ['Open the guide','Show me the beginner guide','Teach me Talby','Open the tutorial'])assert.deepEqual(interpretRequest(said),{type:'help',topic:'guide',op:'open'},said);
  assert.equal(interpretRequest('Next guide page').op,'next');
  assert.equal(interpretRequest('Close the tutorial').op,'close');
  assert.notEqual(interpretRequest('Next guide step').topic,'guide');
});
test('every request the guide asks people to try is one Talby handles on its own',()=>{
  const says=[...source.matchAll(/\{say:'([^']+)'/g)].map(m=>m[1]);
  assert.ok(says.length>=11);
  for(const said of says)assert.ok(!['ai','clarify','start-app'].includes(interpretRequest(said).type),`${said} -> ${interpretRequest(said).type}`);
});
