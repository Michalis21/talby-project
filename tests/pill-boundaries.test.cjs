'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {pillView,pillBounds}=require('../src/core/runtime.cjs');
const {externalLink}=require('../src/core/external-link.cjs');
test('adaptive pill validates renderer measurements and clamps them to an offset work area',()=>{
  for(const value of [null,[],{}, {mode:'other',width:300,height:100},{mode:'idle',width:NaN,height:100},{mode:'idle',width:300,height:Infinity}])assert.throws(()=>pillView(value));
  assert.deepEqual(pillView({mode:'approval',width:9000,height:9000}),{mode:'approval',width:364,height:160});
  for(const workArea of [{x:-1920,y:-1080,width:1920,height:1040},{x:2560,y:40,width:320,height:180},{x:0,y:0,width:20,height:10}]){
    const result=pillBounds({workArea,scaleFactor:2},{mode:'responding',width:444,height:220});
    assert.ok(result.x>=workArea.x&&result.y>=workArea.y);assert.ok(result.x+result.width<=workArea.x+workArea.width);assert.ok(result.y+result.height<=workArea.y+workArea.height);
  }
});
test('response links cannot execute local protocols, credentials or local network destinations',()=>{
  for(const url of ['javascript:alert(1)','file:///C:/test','https://user:pass@example.com','https://localhost/a','http://127.0.0.1:3000','http://2130706433','http://[::1]','http://192.168.1.2','https://machine.local/a','https://example.com/\nattack'])assert.throws(()=>externalLink(url),url);
  assert.equal(externalLink('https://example.com/path?q=%CE%B1'),'https://example.com/path?q=%CE%B1');
});
