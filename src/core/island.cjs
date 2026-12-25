'use strict';
// The Talby island: a small glass shape hanging from the top of the screen. Off unless the person turns it on.
const SIZE=Object.freeze({width:640,height:300});
function bounds(display){
  const b=display.workArea,width=Math.min(SIZE.width,b.width),height=Math.min(SIZE.height,b.height);
  return {width,height,x:Math.round(b.x+(b.width-width)/2),y:b.y};
}
// The window is fixed and see-through; the shape inside it does the morphing, so motion stays smooth.
function createIsland({BrowserWindow,screen,preload,secure,url}){
  let win=null,ready=false,pending=null,watch=null,seen='';
  // The turtle's eyes follow the pointer anywhere on the screen; nothing is sent while it is still or the island is hidden.
  function gaze(){
    if(!alive()||!win.isVisible()){clearInterval(watch);watch=null;return;}
    const p=screen.getCursorScreenPoint(),b=win.getBounds(),key=p.x+','+p.y;
    if(key!==seen){seen=key;win.webContents.send('talby:gaze',{x:p.x-b.x,y:p.y-b.y});}
  }
  const alive=()=>win&&!win.isDestroyed();
  function make(){
    win=new BrowserWindow({...bounds(screen.getPrimaryDisplay()),title:'Talby · Island',transparent:true,frame:false,resizable:false,movable:false,focusable:false,skipTaskbar:true,alwaysOnTop:true,hasShadow:false,show:false,backgroundColor:'#00000000',webPreferences:{preload,contextIsolation:true,nodeIntegration:false,sandbox:true}});
    secure(win);win.setIgnoreMouseEvents(true,{forward:true});
    win.webContents.once('did-finish-load',()=>{ready=true;if(pending)api.update(pending.state,pending.hidden);});
    win.loadURL(url).catch(()=>{});
  }
  const api={
    owns:sender=>Boolean(alive()&&win.webContents===sender),
    window:()=>alive()?win:null,
    update(state,hidden){
      if(state.settings?.island!==true){if(alive())win.destroy();win=null;ready=false;pending=null;return;}
      pending={state,hidden};
      if(!alive()){ready=false;make();return;}
      if(!ready)return;
      win.webContents.send('talby:update',state);
      if(hidden){if(win.isVisible())win.hide();return;}
      const next=bounds(screen.getPrimaryDisplay()),now=win.getBounds();
      if(Object.keys(next).some(k=>next[k]!==now[k]))win.setBounds(next);
      if(!win.isVisible())win.showInactive();
      if(!watch&&screen.getCursorScreenPoint){watch=setInterval(gaze,33);watch.unref?.();}
    },
    pointer(inside){if(alive())win.setIgnoreMouseEvents(!inside,{forward:true});},
  };
  return api;
}
module.exports={bounds,createIsland,SIZE};
