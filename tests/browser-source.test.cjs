'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {test}=require('node:test');
const {randomUUID}=require('node:crypto');
const {ChromeWorkspace}=require('../src/core/chrome-workspace.cjs');
const {BrowserBridge}=require('../src/core/browser-bridge.cjs');
const {navigationURL,chromeSearchURL}=require('../src/core/browser-url.cjs');
const {executeAction}=require('../src/core/action-executor.cjs');
const {validateAction,validateActionResult}=require('../src/core/action-registry.cjs');
const {prepareTarget}=require('../src/core/action-target.cjs');
const {captureBrowserPage,searchChrome}=require('../src/core/browser-source.cjs');
const {ExtensionPolicy}=require('../src/core/extension-policy.cjs');
const {atomicDocument}=require('../src/core/files.cjs');
const {previewRoute,interpretRequest}=require('../src/core/request-routing.cjs');
const scenarios=require('./fixtures/action-sequences.json');

const url='https://example.test/guide#section';

function fixture({requestedURL=url,landed=requestedURL,observedURL=landed,status=200,afterRead,afterNavigate,afterAttach,afterWorld}={}){
  const bridge=new BrowserBridge({scope:()=> 'local-fixture'});
  const workspace=new ChromeWorkspace({});
  const client={id:randomUUID(),scope:'local-fixture',authenticated:true,ready:true,actions:new Map()};
  Object.assign(bridge,{workspace,workspaceClient:client});
  bridge.clients.set(client.id,client);
  workspace.active=true;
  workspace.context='safe-context';
  const other={type:'page',browserContextId:workspace.context,targetId:'other',url:'https://unrelated.test/',title:'Unrelated page'};
  workspace.targets.set(other.targetId,other);
  workspace.on('targets',targets=>bridge.workspaceTargets(targets));
  bridge.workspaceTargets(workspace.targets);
  const calls=[],source='The supplied article is a controlled browser fixture with verifiable excerpts. <script>fixture text stays text</script>.';
  const frameUrl=new URL(landed);
  let navigating=false;
  workspace.functions={inspectPage:()=>{},actOnPage:()=>{}};
  workspace.pipe={closed:false,end(){this.closed=true;},async send(method,params,session){
    calls.push({method,params,session});
    switch(method){
      case 'Target.createTarget':assert.equal(params.url,'about:blank');return {targetId:'new-target'};
      case 'Target.getTargetInfo':return {targetInfo:{targetId:'new-target',type:'page',browserContextId:'safe-context',url:'about:blank'}};
      case 'Target.attachToTarget':
        assert.equal(params.targetId,'new-target');
        await afterAttach?.();
        return {sessionId:'owned-session'};
      case 'Page.navigate':assert.equal(params.url,requestedURL);navigating=true;afterNavigate?.(bridge);return {frameId:'frame',loaderId:'verified-loader'};
      case 'Page.getFrameTree':return {frameTree:{frame:{id:'frame',url:frameUrl.origin+frameUrl.pathname+frameUrl.search,
        urlFragment:frameUrl.hash,loaderId:'verified-loader'}}};
      case 'Page.createIsolatedWorld':await afterWorld?.();return {executionContextId:42};
      case 'Runtime.evaluate':
        if(params.expression.startsWith('({url:'))return {result:{value:{url:observedURL,ready:'interactive',status}}};
        afterRead?.(bridge);return {result:{value:{url:landed,title:'Fixture source',text:source,snapshotId:randomUUID(),elements:[]}}};
      case 'Target.getTargets':return {targetInfos:navigating?[other,{...other,targetId:'new-target',url:landed,title:'Fixture source'}]:[other]};
      case 'Target.detachFromTarget':return {};
      default:throw new Error('Unexpected protocol command '+method);
    }
  }};
  return {bridge,workspace,calls};
}

function run(action,bridge,save,signal){
  return executeAction(action,{
    signal,
    prepare:input=>prepareTarget(input,{browser:bridge,signal}),
    authorize:async input=>({action:input,policy:'existing'}),
    checkPermission:()=>{},
    dispatch:(input,operationSignal,resource)=>captureBrowserPage(input,{browser:bridge,resource,save,signal:operationSignal})
  });
}

test('new productivity commands route to capability contracts without changing negative instructions',()=>{
  for(const {text,expect} of scenarios){
    const actual=previewRoute(text);
    for(const [key,value] of Object.entries(expect))assert.deepEqual(actual[key],value,text);
  }
  assert.equal(interpretRequest('Open https://example.test in Chrome and then summarize the active Chrome tab.').type,'blocked');
  assert.equal(interpretRequest('Save note Do not open Chrome and then delete files').type,'note');
  assert.deepEqual(interpretRequest('Open Spotify and then play Blinding Lights by The Weeknd.').steps[1],{
    type:'spotify-find',query:'Blinding Lights by The Weeknd',play:true
  });
  assert.equal(interpretRequest('Find in Spotify Rock and Roll and then set a timer for two minutes.').steps[0].query,'Rock and Roll');
  assert.equal(interpretRequest('Open Spotify and then play it on Apple Music.').type,'blocked');
});

test('workspace navigation rejects local, credential-bearing and non-HTTPS destinations',()=>{
  for(const value of ['file:///C:/private.txt','https://user@site.test/','https://127.0.0.1/','https://0x7f000001/','https://[::1]/',
    'https://service.localhost/','https://service.home.arpa','http://example.test/','https://a.test:5555/','https://a.test\\x']){
    assert.throws(()=>navigationURL(value),Error,value);
  }
  assert.equal(navigationURL('https://example.test:443/Guide?q=Talby#Source'),'https://example.test/Guide?q=Talby#Source');
  assert.throws(()=>validateAction({type:'browser-capture',mode:'pdf',url,tab:1}));
  assert.throws(()=>validateActionResult('browser-capture',{kind:'browser',message:'Done',evidence:{state:'verified',method:'chrome-current-page'}},{mode:'pdf'}));
});

test('named Chrome searches preserve the query and stay out of the text model',()=>{
  const expected={type:'search',query:'Talby',browser:'chrome'};
  for(const text of ['Now I want you to search in Chrome Talby.','Search Google for Talby in Chrome',
    'Could you search for Talby using Chrome?','Open Chrome and search for Talby']){
    assert.deepEqual(interpretRequest(text),expected);
  }
  assert.deepEqual(interpretRequest('Ψάξε στο Chrome για Ρυθμός & φως.'),{...expected,query:'Ρυθμός & φως'});
  assert.deepEqual(interpretRequest('Search Talby in Talby Chrome'),{...expected,browser:'talby-chrome'});
  assert.deepEqual(interpretRequest('How can I give you directly the permission in Chrome?'),{type:'help',topic:'chrome'});
  assert.equal(interpretRequest('How do I search for Talby in Chrome?').type,'ai');
  assert.equal(interpretRequest('Do not search for Talby in Chrome').type,'ai');
  assert.equal(interpretRequest('Search for Talby').browser,undefined);
});

test('Chrome Google search sends the encoded query only to the verified workspace and checks the landed query',async()=>{
  const query='Ρυθμός & + #';
  const action={type:'search',query,browser:'talby-chrome'};
  const requestedURL=chromeSearchURL(query);
  const wrong=new URL(requestedURL);
  wrong.searchParams.set('q','different');
  assert.equal(new URL(requestedURL).searchParams.get('q'),query);
  assert.equal(new URL(requestedURL).searchParams.size,1);
  for(const landed of [requestedURL,wrong.href]){
    const {bridge,calls}=fixture({requestedURL,landed});
    try{
      const execute=executeAction(action,{
        prepare:input=>prepareTarget(input,{browser:bridge}),
        authorize:async input=>({action:input,policy:'existing'}),
        checkPermission:()=>{},
        dispatch:(input,signal,resource,checkPermission)=>searchChrome(input.query,{browser:bridge,signal,resource,checkPermission})
      });
      if(landed===requestedURL)assert.equal((await execute).evidence.method,'chrome-page-load');
      else await assert.rejects(execute,{code:'browser-navigation-unverified',mayHaveRun:true});
      assert.equal(calls.filter(call=>call.method==='Page.navigate').length,1);
    }finally{bridge.dispose();}
  }
  await assert.rejects(prepareTarget(action,{}),{code:'resource-permission',notStarted:true});
  for(const landed of ['https://www.google.com/sorry/index','https://consent.google.com/m']){
    const {bridge,calls}=fixture({requestedURL,landed});
    try{
      await assert.rejects(bridge.openPage(requestedURL,bridge.prepareNavigation()),{
        code:'browser-input-needed',needsInput:true,mayHaveRun:true
      });
      assert.equal(calls.some(call=>call.method==='Runtime.evaluate'),false);
    }finally{bridge.dispose();}
  }
  const changed=fixture({requestedURL,observedURL:'https://www.google.com/sorry/index'});
  try{
    await assert.rejects(changed.bridge.openPage(requestedURL,changed.bridge.prepareNavigation()),{needsInput:true});
    assert.equal(changed.calls.filter(call=>call.method==='Runtime.evaluate').length,1);
  }finally{changed.bridge.dispose();}
});

test('open-to-PDF verifies the new page and renders its own source, independent of a previously selected tab',async()=>{
  const {bridge,calls}=fixture();
  const old=bridge.snapshot().selected;
  let saved;
  try{
    const result=await run({type:'browser-capture',url,mode:'pdf'},bridge,async(html,_signal,options)=>{
      assert.equal(options.exclusive,true);
      options.beforeSave();
      saved=html;
      return {message:'Fixture writer accepted the rendered document',kind:'report',saved:true,committed:true};
    });
    assert.equal(result.evidence.method,'file-read-back');
    assert.notEqual(bridge.snapshot().selected,old);
    assert.match(saved,/Fixture source/);
    assert.match(saved,/https:\/\/example\.test\/guide/);
    assert.match(saved,/&lt;script&gt;/);
    assert.doesNotMatch(saved,/Unrelated page|https:\/\/unrelated\.test/);
    assert.equal(calls.filter(call=>call.method==='Page.navigate').length,1);
    assert.equal(calls.filter(call=>call.method==='Runtime.evaluate').length,2);
  }finally{bridge.dispose();}
});

test('a same-origin redirect commits the exact landed source and reports its final address',async()=>{
  const landed='https://example.test/guide/canonical';
  const {bridge}=fixture({landed});
  try{
    const result=await run({type:'browser-capture',url,mode:'read'},bridge);
    assert.equal(result.evidence.method,'chrome-current-page');
    assert.ok(result.message.includes(landed));
    assert.ok(result.message.includes('controlled browser fixture'));
  }finally{bridge.dispose();}
});

test('cross-site redirects and failed HTTP responses do not read or save a different page',async()=>{
  for(const change of [{landed:'https://different.test/final'},{status:404}]){
    const {bridge,calls}=fixture(change);
    try{
      await assert.rejects(run({type:'browser-capture',url,mode:'pdf'},bridge,async()=>assert.fail('Cannot save an unverified page.')),
        {mayHaveRun:true,code:'browser-navigation-unverified'});
      assert.equal(calls.filter(call=>call.method==='Page.navigate').length,1);
      assert.equal(calls.filter(call=>call.method==='Runtime.evaluate'&& !call.params.expression.startsWith('({url:')).length,0);
    }finally{bridge.dispose();}
  }
});

test('cancellation or workspace disconnection prevents dependent page reads and file writes',async()=>{
  const controller=new AbortController();
  const a=fixture({afterNavigate:()=>controller.abort()});
  try{
    await assert.rejects(run({type:'browser-capture',url,mode:'pdf'},a.bridge,async()=>assert.fail(),controller.signal),
      {cancelled:true,mayHaveRun:true});
    assert.equal(a.calls.some(call=>call.method==='Runtime.evaluate'),false);
  }finally{a.bridge.dispose();}
  const b=fixture({afterRead:bridge=>bridge.stopWorkspace()});
  try{
    await assert.rejects(run({type:'browser-capture',url,mode:'pdf'},b.bridge,async()=>assert.fail()),
      {mayHaveRun:true,message:/remaining action did not complete/});
  }finally{b.bridge.dispose();}
});

test('composed Chrome work inherits blocked and ask policies and rechecks them before dispatch',async()=>{
  const scope='fixture',taskId=randomUUID();
  let stored=null;
  const policy=new ExtensionPolicy({scope:()=>scope,task:()=>taskId,load:async()=>stored,save:async value=>{stored=value;}});
  const action={type:'browser-capture',mode:'pdf',url};
  await policy.policy(scope,{tool:'talby.report',policy:'blocked'});
  await assert.rejects(policy.authorize(action,{taskId}),{code:'permission-denied'});
  assert.equal((await policy.authorize({...action,mode:'open'},{taskId})).policy,'existing');
  await policy.policy(scope,{tool:'talby.report',policy:'ask'});
  const approved=new Promise(resolve=>policy.once('update',resolve));
  const pending=policy.authorize(action,{taskId});
  const view=await approved;
  assert.equal(view.pending.tool,'talby.browser-capture');
  await policy.approve({id:view.pending.id,allowed:true});
  const receipt=await pending;
  assert.equal(receipt.policy,'ask');
  assert.doesNotThrow(()=>policy.assertDispatchAllowed(receipt.action,{taskId,receipt}));
  await policy.policy(scope,{tool:'talby.browser-read',policy:'blocked'});
  assert.throws(()=>policy.assertDispatchAllowed(receipt.action,{taskId,receipt}),{code:'permission-denied'});
  policy.dispose();
});

test('Chrome rechecks app permissions after creating the tab and before navigating',async()=>{
  let revoked=false;
  const {bridge,calls}=fixture({afterAttach:()=>{revoked=true;}});
  try{
    const check=()=>{if(revoked)throw Object.assign(new Error('Permission revoked.'),{code:'permission-denied',notStarted:true});};
    await assert.rejects(bridge.openPage(url,bridge.prepareNavigation(),undefined,check),
      {mayHaveRun:true,code:'browser-navigation-unverified',message:/blank tab/});
    assert.equal(calls.some(call=>call.method==='Target.createTarget'),true);
    assert.equal(calls.some(call=>call.method==='Page.navigate'),false);
  }finally{bridge.dispose();}
});

test('revoked tool permission stops an approved Chrome click before page evaluation',async()=>{
  const taskId=randomUUID();
  const scope='local-fixture';
  const policy=new ExtensionPolicy({scope:()=>scope,task:()=>taskId,load:async()=>null,save:async()=>{}});
  const tool='talby.browser-click';
  const {bridge,workspace,calls}=fixture({afterWorld:()=>policy.policy(scope,{tool,policy:'blocked'})});
  try{
    const action={type:'browser-click',index:1};
    const receipt=await policy.authorize(action,{taskId});
    const selected=bridge.snapshot().selected;
    const grant=bridge.grant(selected);
    const frameUrl=new URL(url);
    grant.url=url;
    const target=workspace.targets.get(grant.targetId);
    target.url=frameUrl.href;
    workspace.sessions.set(grant.targetId,{url,id:'owned-session'});
    grant.snapshot={id:randomUUID(),elements:[{ref:randomUUID(),label:'Fixture link',role:'link',editable:false}]};
    const clicking=bridge.interact(selected,{action:'click',index:1},undefined,
      ()=>policy.assertDispatchAllowed(action,{taskId,receipt}));
    bridge.approve(bridge.snapshot().approval.id,true);
    await assert.rejects(clicking,{code:'permission-denied',notStarted:true});
    assert.equal(calls.some(call=>call.method==='Runtime.evaluate'),false);
    assert.equal(bridge.pending.size,0);
  }finally{bridge.dispose();policy.dispose();}
});

test('the actual document writer verifies new bytes and never replaces a file if a save or grant is contested',async()=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'talby-report-fixture-'));
  const filename=path.join(dir,'Brief.txt');
  const pending=path.join(dir,'Another brief.txt');
  try{
    await atomicDocument(filename,'Verified source text',{exclusive:true});
    await assert.rejects(atomicDocument(filename,'Changed text',{exclusive:true}),{notStarted:true,message:/already exists/});
    const abort=new AbortController();
    await assert.rejects(atomicDocument(pending,'cancelled write',{
      exclusive:true,signal:abort.signal,beforePublish:()=>abort.abort()
    }),{name:'AbortError',notStarted:true});
    await assert.rejects(atomicDocument(pending,'revoked write',{
      exclusive:true,beforePublish:()=>{throw new Error('Browser access was revoked.');}
    }),{notStarted:true,message:/revoked/});
    assert.deepEqual(await fs.readdir(dir),['Brief.txt']);
    assert.equal(await fs.readFile(filename,'utf8'),'Verified source text');
  }finally{
    await fs.rm(filename,{force:true});
    await fs.rmdir(dir);
  }
});
