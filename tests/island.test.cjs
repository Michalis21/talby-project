'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createIsland,bounds}=require('../src/core/island.cjs');

const screen={getPrimaryDisplay:()=>({workArea:{x:0,y:0,width:1366,height:728}})};
function fake(){
  const made=[];
  function Window(options){const win={options,visible:false,gone:false,sent:[],ignore:[],
    isDestroyed:()=>win.gone,destroy(){win.gone=true;},isVisible:()=>win.visible,showInactive(){win.visible=true;},hide(){win.visible=false;},
    setIgnoreMouseEvents:v=>win.ignore.push(v),getBounds:()=>bounds(screen.getPrimaryDisplay()),setBounds(){},loadURL:async()=>{},
    webContents:{once:(_,fn)=>{win.load=fn;},send:(_,state)=>win.sent.push(state)}};made.push(win);return win;}
  return {made,island:createIsland({BrowserWindow:Window,screen,preload:'p',secure:()=>{},url:'u'})};
}

test('the island hangs from the top middle of the screen',()=>{
  assert.deepEqual(bounds(screen.getPrimaryDisplay()),{width:640,height:300,x:363,y:0});
});
test('it exists only when turned on, and steps aside for Talby',()=>{
  const {made,island}=fake();
  island.update({settings:{}},false);assert.equal(made.length,0);
  island.update({settings:{island:true}},false);made[0].load();
  assert.equal(made[0].visible,true);assert.equal(made[0].options.focusable,false);
  island.update({settings:{island:true}},true);assert.equal(made[0].visible,false);
  island.update({settings:{island:false}},false);assert.equal(made[0].gone,true);
});
test('the mouse passes through until the pointer is on the shape',()=>{
  const {made,island}=fake();island.update({settings:{island:true}},false);
  assert.deepEqual(made[0].ignore,[true]);island.pointer(true);assert.deepEqual(made[0].ignore,[true,false]);
});
