'use strict';
const {makeTempDir,removeTempDir,copyTree}=require('../scripts/safe-temp.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const os=require('node:os');
const path=require('node:path');
const {setTimeout:wait}=require('node:timers/promises');
const {BrowserBridge}=require('../src/core/browser-bridge.cjs');

async function until(read,description){
  for(let i=0;i<50;i++){const value=await read();if(value)return value;await wait(100);}
  throw new Error('Timed out waiting for '+description);
}
async function run(){
  const temp=path.resolve(os.tmpdir());
  const dir=makeTempDir('chrome-fixture');
  const server=http.createServer((_request,response)=>{
    response.setHeader('Content-Type','text/html; charset=utf-8');
    response.end('<title>Talby Chrome fixture</title><p id="status">Ready to test</p><button onclick="status.textContent=\'Clicked by Talby\'">Update fixture</button><input aria-label="Project name" oninput="document.getElementById(\'status\').textContent=this.value"><input type="password" aria-label="Password"><div style="height:2400px"></div>'.replace("status.textContent","document.getElementById('status').textContent"));
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const url='http://127.0.0.1:'+server.address().port+'/fixture#start';
  let scope='local',pipe;
  const bridge=new BrowserBridge({dir,resources:path.join(__dirname,'../browser'),scope:()=>scope});
  try{
    assert.equal(bridge.snapshot().enabled,false);
    const connected=await bridge.enableWorkspace();
    assert.equal(connected.workspace,true);
    assert.equal(connected.extensionEnabled,false);
    assert.deepEqual(connected.shared,[]);
    pipe=bridge.workspace.pipe;
    const {targetId}=await pipe.send('Target.createTarget',{url});
    const tab=await until(()=>bridge.snapshot().shared.find(item=>item.title==='Talby Chrome fixture'),'the fixture tab');
    const read=await until(async()=>{
      const page=await bridge.read(tab.id);
      return page.elements.some(element=>element.label==='Update fixture')?page:null;
    },'the loaded fixture controls');
    assert.match(read.text,/Ready to test/);
    assert.equal(read.elements.some(element=>element.label==='Password'),false);
    const button=read.elements.findIndex(element=>element.label==='Update fixture')+1;
    assert.ok(button);
    const click=bridge.interact(tab.id,{action:'click',index:button});
    const approval=bridge.snapshot().approval;
    assert.equal(approval.label,'Update fixture');
    bridge.approve(approval.id,true);
    assert.equal((await click).completed,true);
    const reread=await bridge.read(tab.id);
    assert.match(reread.text,/Clicked by Talby/);
    const input=reread.elements.findIndex(element=>element.label==='Project name')+1;
    assert.ok(input);
    const typing=bridge.interact(tab.id,{action:'type',index:input,value:'verified fixture text'});
    bridge.approve(bridge.snapshot().approval.id,true);
    assert.equal((await typing).completed,true);
    assert.match((await bridge.read(tab.id)).text,/verified fixture text/);
    assert.equal((await bridge.scroll(tab.id,'down')).moved,true);
    assert.equal((await bridge.scroll(tab.id,'up')).moved,true);
    const {browserContextId}=await pipe.send('Target.createBrowserContext');
    await pipe.send('Target.createTarget',{url:url.replace('#start','#private'),browserContextId});
    await wait(1400);
    assert.deepEqual(bridge.snapshot().shared.map(item=>item.id),[tab.id]);
    await pipe.send('Target.disposeBrowserContext',{browserContextId});
    await bridge.read(tab.id);
    const pending=assert.rejects(bridge.interact(tab.id,{action:'click',index:button}),/sharing ended/);
    await bridge.disable();
    await pending;
    assert.equal(bridge.snapshot().enabled,false);
    assert.deepEqual(bridge.snapshot().shared,[]);
    await assert.rejects(bridge.read(tab.id),/open a webpage/i);
    assert.equal((await pipe.send('Target.getTargets')).targetInfos.some(tab=>tab.targetId===targetId),true);
    await bridge.enableWorkspace();
    const reopened=await until(()=>bridge.snapshot().shared.find(item=>item.title==='Talby Chrome fixture'),'access to the original tab');
    assert.notEqual(reopened.id,tab.id);
    assert.match((await bridge.read(reopened.id)).text,/verified fixture text/);
    await pipe.send('Browser.close').catch(()=>{});
    await until(()=>!bridge.snapshot().workspace,'Chrome disconnection');
    assert.equal(bridge.snapshot().connected,0);
    await assert.rejects(bridge.read(reopened.id),/open a webpage/i);
    assert.equal((await bridge.enableWorkspace()).workspace,true);
    pipe=bridge.workspace.pipe;
    await pipe.send('Target.createTarget',{url});
    const reconnected=await until(()=>bridge.snapshot().shared.find(item=>item.title==='Talby Chrome fixture'),'a new Chrome connection');
    assert.notEqual(reconnected.id,reopened.id);
    assert.match((await bridge.read(reconnected.id)).text,/Ready to test/);
    scope='another-account';
    bridge.resetContext();
    await assert.rejects(bridge.read(reconnected.id),/open a webpage/i);
    assert.equal(bridge.snapshot().workspace,false);
    console.log('PASS: signed Chrome, one-switch connection, actual DOM read/scroll/click/type, protected inputs, private context exclusion, revocation, re-enable and scope reset.');
  }finally{
    const ownedChrome=pipe?.child;
    if(pipe&&!pipe.closed)await pipe.send('Browser.close').catch(()=>{});
    bridge.dispose();
    if(ownedChrome&&ownedChrome.exitCode===null&&ownedChrome.signalCode===null)ownedChrome.kill();
    const closed=new Promise(resolve=>server.close(resolve));
    server.closeAllConnections();await closed;
    try{removeTempDir(dir);}catch(error){console.error(error.message);}
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
