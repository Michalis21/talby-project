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

// Ease short movements. Snap across displays and whenever lag would cover the cursor.
function glide(previous,point,display,elapsed){
  const target=position(point,display.workArea);
  const snap={...target,display:display.id,fx:target.x,fy:target.y};
  if(!previous||previous.display!==display.id||Math.hypot(previous.x-target.x,previous.y-target.y)>165)return snap;
  const alpha=1-Math.exp(-Math.max(1,elapsed)/38);
  const fx=previous.fx+(target.x-previous.fx)*alpha,fy=previous.fy+(target.y-previous.fy)*alpha;
  const x=Math.round(fx),y=Math.round(fy);
  if(point.x>=x-6&&point.x<=x+width+6&&point.y>=y-6&&point.y<=y+height+6)return snap;
  return {x,y,fx,fy,display:display.id};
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
      const now=performance.now();
      const next=glide(session.last,p,screen.getDisplayNearestPoint(p),now-session.at);
      if(next.x!==session.last?.x||next.y!==session.last?.y){
        session.win.setPosition(next.x,next.y,false);
      }
      session.at=now;session.last=next;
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
      if(!fixed)session.timer=setInterval(()=>follow(session),16);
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
module.exports={position,createCursor,glide};
