'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {ChromeWorkspace}=require('../src/core/chrome-workspace.cjs');

const url='https://example.test/article#part';
const waiting={id:'main',url:'about:blank'};
const committed={id:'main',url:'https://example.test/article',urlFragment:'#part'};

function fixture(frames,{onFrame,onEvaluate}={}){
  const workspace=new ChromeWorkspace({});
  const abort=new AbortController();
  const calls=[];
  workspace.active=true;
  workspace.targets.set('tab',{url});
  workspace.sessions.set('tab',{url,id:'session'});
  workspace.functions={inspectPage:()=>{},actOnPage:()=>{},scrollPage:()=>{}};
  workspace.pipe={async send(method){
    calls.push(method);
    if(method==='Page.getFrameTree'){
      const frame=frames.shift()||waiting;
      onFrame?.(workspace,abort);
      return {frameTree:{frame}};
    }
    if(method==='Page.createIsolatedWorld')return {executionContextId:1};
    if(method==='Runtime.evaluate'){
      onEvaluate?.(workspace,abort);
      return {result:{value:{text:'Same page'}}};
    }
    throw new Error('Unexpected method: '+method);
  }};
  return {calls,perform:action=>workspace.perform({targetId:'tab',url,action},abort.signal)};
}

test('Chrome waits for the current page to commit before returning its contents',async()=>{
  const browser=fixture([waiting,committed]);
  assert.deepEqual(await browser.perform('read'),{text:'Same page'});
  assert.deepEqual(browser.calls,['Page.getFrameTree','Page.getFrameTree','Page.createIsolatedWorld','Runtime.evaluate']);
});

test('Chrome rejects cursor-changing actions on a different frame without a retry',async()=>{
  for(const action of ['click','type','scroll']){
    const browser=fixture([waiting,committed]);
    await assert.rejects(browser.perform(action),{notStarted:true});
    assert.deepEqual(browser.calls,['Page.getFrameTree']);
  }
});

test('Chrome drops read results when access changes, including during evaluation',async()=>{
  const expired=fixture([waiting,committed],{onFrame:(_workspace,abort)=>abort.abort()});
  await assert.rejects(expired.perform('read'),{notStarted:true});
  assert.deepEqual(expired.calls,['Page.getFrameTree']);

  const revoked=fixture([committed],{onEvaluate:workspace=>workspace.targets.clear()});
  await assert.rejects(revoked.perform('read'),{notStarted:true});
});
