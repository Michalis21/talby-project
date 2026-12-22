'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs'),{clickPointer}=require('../src/core/pointer-click.cjs');
const route=t=>interpretRequest(t,{messages:[]});
test('the mouse shows the place and the voice does the rest (CAT-A327)',()=>{
  for(const t of ['right click','right click here','right-click this'])assert.deepEqual(route(t),{type:'click',name:'the pointer',at:'pointer',how:'right'},t);
  assert.equal(route('double click this').how,'double');
  for(const t of ['click here',"click where I'm pointing",'click under the mouse'])assert.deepEqual(route(t),{type:'click',name:'the pointer',at:'pointer'},t);
  assert.deepEqual(route('right click report'),{type:'click',name:'report',how:'right'});
  assert.notEqual(route('click it').at,'pointer','“it” can mean the thing just talked about');
  for(const t of ['save as pdf','export this as pdf','save this as pdf'])assert.deepEqual(route(t),{type:'browser-capture',mode:'pdf'},t);
});
const setup=(seen={},error)=>{const clicks=[];return {clicks,options:{point:{x:5,y:6},talbyPid:99,bridge:{
  foregroundWindow:async()=>({handle:'A',app:'Notes'}),lookPoint:async()=>{if(error)throw new Error(error);return {name:'',kind:'Document',...seen};},clickPoint:async p=>{clicks.push(p);}}}};};
test('the spot is read before it is pressed, and says why when it is left alone',async()=>{
  const ok=setup({});assert.equal((await clickPointer({how:'right'},ok.options)).message,'Right-clicked where the mouse is in Notes.');
  assert.deepEqual(ok.clicks,[{x:5,y:6,handle:'A',how:'right'}]);
  const button=setup({name:'Bold',kind:'Button'});assert.match((await clickPointer({},button.options)).message,/^Clicked “Bold”/);
  for(const [s,why] of [[setup({name:'Send',kind:'Button'}),/can’t be taken back/],[setup({kind:'Button'}),/doesn’t tell Windows/],[setup({},'Something is covering that spot, so nothing was clicked.'),/isn’t over Notes/],[setup({},'Talby doesn\'t click in password fields.'),/password/]]){
    await assert.rejects(clickPointer({},s.options),e=>why.test(e.message)&&e.notStarted===true);assert.equal(s.clicks.length,0);}
});
test('dialogs in front can be clicked, but are never offered for connecting',()=>{
  const cs=require('node:fs').readFileSync(require('node:path').join(__dirname,'../desktop/native-host/TalbyDesktopHost.cs'),'utf8');
  assert.match(cs,/!front&&GetWindow\(hwnd,4\)!=IntPtr\.Zero/);
  assert.match(cs,/EnumWindows\(delegate\(IntPtr hwnd,IntPtr data\)\{try\{list\.Add\(Describe\(hwnd\)\)/);
  assert.equal(cs.match(/GetForegroundWindow\(\);var described=Describe\(window\);/),null);
});
