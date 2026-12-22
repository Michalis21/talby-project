const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');

test('live updates do not carry the description of every action; a window gets it once when it opens',()=>{
  const main=read('src/main.cjs'),body=main.split('\n').find(line=>line.startsWith('function snapshot()'));
  assert.ok(body&&!body.includes('describeActions'),'330 KB per spoken word');
  assert.match(main,/handle\('snapshot',\(\)=>\{bridgeReady=true;return \{\.\.\.snapshot\(\),actions:describeActions\(\)\};\}\)/);
});

test('the extensions view keeps the actions it was given when an update leaves them out',()=>{
  const source=read('src/ui/extensions-ui.js'),accept=source.split('\n').find(line=>line.trim().startsWith('function accept('));
  const scope={latest:{extensions:[],actions:[],extensionPolicy:{}}};vm.createContext(scope);
  vm.runInContext(accept,scope);
  scope.accept({extensions:[1],actions:[{id:'a'}],extensionPolicy:{ready:true}});
  scope.accept({extensions:[2],extensionPolicy:{ready:false}});
  assert.deepEqual(JSON.parse(JSON.stringify(scope.latest)),{extensions:[2],actions:[{id:'a'}],extensionPolicy:{ready:false}});
  scope.accept({extensions:'bad',extensionPolicy:{}});assert.equal(scope.latest.extensions[0],2);
});

// A merge once kept a call to a function it had removed: approvals then failed the moment they were shown.
test('every window update is made by a function that exists',()=>{
  const main=read('src/main.cjs'),makers=[...main.matchAll(/send\('talby:update',(\w+)\(/g)].map(found=>found[1]);
  assert.ok(makers.length>0);
  for(const name of new Set(makers))assert.match(main,new RegExp(`(?:function ${name}\\(|const ${name}=)`),name);
});
