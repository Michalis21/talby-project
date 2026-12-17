'use strict';
// Run with Electron on Windows. Only exercise the synthetic document owned by this process.
const {app,screen,BrowserWindow}=require('electron');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs');
const {createCursor}=require('../../src/core/dictation-cursor.cjs');
const {overlayHTML}=require('../../src/core/control-guide.cjs');
const output=path.resolve(process.argv[2]||'guide-results');
fs.mkdirSync(output,{recursive:true});
app.setPath('userData',fs.mkdtempSync(path.join(app.getPath('temp'),'talby-guide-')));
app.commandLine.appendSwitch('force-renderer-accessibility');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let cursor,indicator;
const sample=`<!doctype html><meta charset="utf-8"><title>Sample notes</title>
<style>body{margin:0;background:#f6f7f5;font:16px "Segoe UI";color:#1b332f;height:1100px}
header{display:flex;align-items:center;padding:24px 36px;background:white;border-bottom:1px solid #dfe5e1}
strong{font-size:19px;margin-right:auto}button{background:#e2f0eb;color:#173b32;font:600 16px "Segoe UI";border:none;border-radius:10px;padding:12px 24px}
article{padding:42px 64px}h1{font-size:36px;font-weight:600;letter-spacing:-1px;margin:6px 0 16px}p{color:#4d625b;line-height:1.55}small{color:#136b50;font-weight:600}
</style><header><strong>Notes</strong><button>Share</button></header>
<article><small>WEEKEND</small><h1>On the island</h1><p>Saturday, 9 am<br>Meet at the old harbour.</p><button>Print</button></article>`;
app.whenReady().then(async()=>{
  const win=new BrowserWindow({width:780,height:530,frame:false,webPreferences:{sandbox:true,contextIsolation:true}});
  const page=win.webContents;
  await page.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(sample));
  win.show();await wait(300);win.focus();await wait(80);
  const item={name:'Print'};
  const area={...win.getContentBounds(),x:0,y:0};
  const bounds=()=>page.executeJavaScript("document.querySelector('article button').getBoundingClientRect().toJSON()");
  item.bounds=await bounds();
  const render=async(bounds,redraw)=>{
    const html=overlayHTML(area,[item],[bounds],{highlight:true,redraw});
    const frame='<iframe title="Guide" style="border:0;pointer-events:none;position:fixed;inset:0;width:100%;height:100%" src="data:text/html;charset=utf-8,'+encodeURIComponent(html)+'"></iframe>';
    await page.executeJavaScript("document.querySelector('iframe')?.remove();document.body.insertAdjacentHTML('beforeend',"+JSON.stringify(frame)+")");
    await wait(430);
  };
  await render(item.bounds,false);
  for(let i=0;i<2;i++){
    page.sendInputEvent({type:'keyDown',keyCode:'Tab'});
    page.sendInputEvent({type:'keyUp',keyCode:'Tab'});
    await wait(60);
  }
  assert(await page.executeJavaScript("document.activeElement.textContent==='Print'&&document.activeElement.matches(':focus-visible')"));
  const save=async(name,contents)=>fs.writeFileSync(path.join(output,name+'.png'),(await contents.capturePage()).toPNG());
  await save('print',page);
  await page.executeJavaScript('window.scrollBy(0,100)');await wait(320);
  assert(win.isFocused());
  const next=await bounds();
  assert(next&&next.y<item.bounds.y,'The same Print control must move');
  await render(next,true);await save('scrolled',page);
  const {x,y}=win.getBounds();
  let point={x:x+370,y:y+180};
  cursor=createCursor({BrowserWindow:class extends BrowserWindow{constructor(options){super(options);indicator=this;}},
    screen:{getCursorScreenPoint:()=>point,getDisplayNearestPoint:p=>screen.getDisplayNearestPoint(p)}});
  async function checkIndicator(){
    for(let i=0;i<60&&!indicator.isDestroyed()&&!indicator.isVisible();i++)await wait(50);
    assert(!indicator.isDestroyed(),'indicator closed early');
    assert(indicator.isVisible(),'indicator did not appear');
    assert(!indicator.isFocusable(),'indicator must not take focus');
    assert(!indicator.isFocused(),'indicator took focus');
  }
  cursor.sync(1,{});await checkIndicator();
  cursor.level(.8);await wait(220);
  await save('dictating',indicator.webContents);
  const moving=await indicator.webContents.executeJavaScript("!matchMedia('(prefers-reduced-motion: reduce)').matches");
  const before=indicator.getPosition();
  point.x+=75;await wait(150);
  if(moving)assert.notDeepEqual(indicator.getPosition(),before);
  cursor.sync(2,{reduceMotion:true});await checkIndicator();
  const pinned=indicator.getPosition();point.x+=60;cursor.level(.8);await wait(160);
  assert.deepEqual(indicator.getPosition(),pinned);
  assert.equal(await indicator.webContents.executeJavaScript("getComputedStyle(document.querySelector('i')).transform"),'none');
  cursor.stop();assert(indicator.isDestroyed());
  console.log('Passed keyboard focus, redraw, cursor, reduced motion and cleanup');
}).catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{
  cursor?.stop();app.exit(process.exitCode||0);
});
