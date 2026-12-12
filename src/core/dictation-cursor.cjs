'use strict';
const path=require('node:path');
const width=74,height=48,gap=12;
function position(point,area){
  function axis(n,start,size,extent){
    const limit=start+size-extent;
    return Math.max(start,Math.min(limit,n+gap<=limit?n+gap:n-extent-gap));
  }
  return {x:axis(point.x,area.x,area.width,width),y:axis(point.y,area.y,area.height,height)};
}

// This window only receives amplitude. It never sees the transcript or input target.
function createCursor({BrowserWindow,screen}){
  let active=null;
  function stop(){
    const prev=active;
    active=null;
    if(!prev)return;
    clearInterval(prev.timer);
    if(!prev.win.isDestroyed())prev.win.destroy();
  }
  function follow(session){
    if(session!==active)return;
    try{
      const p=screen.getCursorScreenPoint();
      const next=position(p,screen.getDisplayNearestPoint(p).workArea);
      if(next.x!==session.x||next.y!==session.y){
        session.win.setPosition(next.x,next.y,false);
        Object.assign(session,next);
      }
    }catch{stop();}
  }
  async function start(token,opaque,still){
    stop();
    let session;
    try{
      const win=new BrowserWindow({width,height,transparent:true,frame:false,resizable:false,
        focusable:false,skipTaskbar:true,hasShadow:false,alwaysOnTop:true,show:false,
        webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,
          preload:path.join(__dirname,'../cursor-preload.cjs')}});
      session=active={win,token,opaque,still};
      win.setIgnoreMouseEvents(true);
      win.once('closed',()=>{if(session===active)stop();});
      win.webContents.once('render-process-gone',()=>{if(session===active)stop();});
      await win.loadFile(path.join(__dirname,'../ui/dictation-cursor.html'),{
        query:{opaque:String(opaque),still:String(still)}});
      if(active!==session)return;
      const fixed=still||await win.webContents.executeJavaScript("matchMedia('(prefers-reduced-motion: reduce)').matches");
      if(active!==session)return;
      follow(session);
      if(active!==session)return;
      win.showInactive();
      if(!fixed)session.timer=setInterval(()=>follow(session),33);
    }catch{if(session===active)stop();}
  }
  return {
    sync(token,settings){
      if(!token)return stop();
      const opaque=settings.surfaces==='opaque'||settings.contrast==='strong';
      const still=settings.reduceMotion===true;
      if(active?.token!==token||opaque!==active.opaque||still!==active.still)void start(token,opaque,still);
    },
    level(value){
      if(!active)return;
      try{active.win.webContents.send('cursor:level',value);}catch{stop();}
    },
    stop
  };
}
module.exports={position,createCursor};
