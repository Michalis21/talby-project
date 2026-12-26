// Show first, then act: a ring lands on the spot Talby is about to click, so the person sees it coming.
// One hidden click-through window is reused, and it is gone again before the click is sent.
'use strict';
const SIZE=72,HOLD=220;
const PAGE='data:text/html,'+encodeURIComponent('<style>html,body{margin:0;overflow:hidden;background:transparent}i{position:absolute;inset:16px;border:3px solid #34d391;border-radius:50%;box-shadow:0 0 0 1px #04110b,0 0 14px #34d391;animation:a .22s cubic-bezier(.2,.8,.2,1) both}@keyframes a{from{transform:scale(1.8);opacity:0}}@media (prefers-reduced-motion:reduce){i{animation:none}}</style><i></i>');
function createAim({BrowserWindow,screen,wait=ms=>new Promise(done=>setTimeout(done,ms))}){
  let win=null;
  // at: physical screen pixels, a point or a control's rectangle.
  async function show(at){
    try{
      if(!at||![at.x,at.y].every(Number.isFinite))return;
      const centre={x:Math.round(at.x+(at.width||0)/2),y:Math.round(at.y+(at.height||0)/2)},p=screen.screenToDipPoint?screen.screenToDipPoint(centre):centre;
      if(!win||win.isDestroyed()){
        win=new BrowserWindow({width:SIZE,height:SIZE,transparent:true,frame:false,focusable:false,skipTaskbar:true,resizable:false,hasShadow:false,alwaysOnTop:true,show:false,webPreferences:{javascript:false,sandbox:true,contextIsolation:true}});
        win.setAlwaysOnTop(true,'screen-saver');win.setIgnoreMouseEvents(true);
      }
      await win.loadURL(PAGE);
      win.setBounds({x:Math.round(p.x-SIZE/2),y:Math.round(p.y-SIZE/2),width:SIZE,height:SIZE});win.showInactive();
      await wait(HOLD);
      win.hide();
    }catch{/* The ring is a courtesy; it never stops the action. */}
  }
  return {show,destroy(){if(win&&!win.isDestroyed())win.destroy();win=null;}};
}
module.exports={createAim,HOLD};
