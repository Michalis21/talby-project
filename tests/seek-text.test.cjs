'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),{Writable}=require('node:stream');
const {DesktopBridge}=require('../src/core/desktop-bridge.cjs');
const area={x:10,y:20,width:300,height:200},window={handle:'A1',pid:5,started:'639000000000000000',className:'Notepad',title:'Page',app:'notepad',minimized:false,maximized:false,resizable:true,bounds:area};
function bridgeWith(data,sent){
  const spawnProcess=()=>{const child=new EventEmitter();Object.assign(child,{stdout:new EventEmitter(),stderr:new EventEmitter(),kill(){}});
    child.stdin=new Writable({write(chunk,_,done){sent.push(JSON.parse(chunk));done();},final(done){done();setImmediate(()=>{child.stdout.emit('data',Buffer.from(JSON.stringify({ok:true,data:{window,...data}})));child.emit('close',0);});}});return child;};
  return new DesktopBridge({resources:'/x',scope:()=>'local',spawnProcess,serve:false});
}
test('words are looked up in the app’s own text, and every other answer falls back safely (CAT-A606)',async()=>{
  const ask=async(data,options={query:' pricing ',way:'up'})=>{const sent=[],bridge=bridgeWith(data,sent),r=await bridge.seekText(options,{talbyPid:9});await bridge.dispose?.();delete r.window;return [r,sent[0]];};
  const [found,packet]=await ask({state:'found',moved:true,name:'Pricing',bounds:area});
  assert.deepEqual(found,{state:'found',moved:true,name:'Pricing',bounds:area});assert.deepEqual(packet,{action:'seek-text',query:'pricing',up:true,talbyPid:9});
  assert.deepEqual((await ask({state:'absent',whole:true}))[0],{state:'absent',whole:true});
  assert.deepEqual((await ask({state:'absent'}))[0],{state:'absent',whole:false},'a web page may still load more');
  assert.deepEqual((await ask({state:'something new'}))[0],{state:'unsupported'});
  assert.equal((await ask({state:'absent'},{query:'x'}))[1].up,undefined);
  await assert.rejects(bridgeWith({state:'found',bounds:{x:1}},[]).seekText({query:'x'}));
  await assert.rejects(bridgeWith({},[]).seekText({query:''}),/Say the words/);
});
