'use strict';
const test=require('node:test'),assert=require('node:assert'),{createAim}=require('../src/core/aim.cjs');
test('the ring shows on the spot and is gone before the click',async()=>{
  const log=[];
  class W{setAlwaysOnTop(){}setIgnoreMouseEvents(v){log.push('through '+v);}async loadURL(){}setBounds(b){log.push(b.x+','+b.y);}showInactive(){log.push('show');}hide(){log.push('hide');}isDestroyed(){return false;}}
  const aim=createAim({BrowserWindow:W,screen:{},wait:async()=>{}});
  await aim.show({x:100,y:200,width:40,height:20});await aim.show({x:NaN,y:1});
  assert.deepStrictEqual(log,['through true','84,174','show','hide']);
});
