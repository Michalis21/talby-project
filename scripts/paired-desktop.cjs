'use strict';
// Same local controls and scoring for both participants. The external run is
// operator-assigned: keep a recording to establish who drove the windows.
const {BrowserWindow,app}=require('electron');
const {runCloudAction}=require('../src/core/cloud-actions.cjs');
const goal='Click Start review. In the new window choose the blue report, retry if necessary, then click Verify. Stop when Review complete appears.';
async function trial(ask){
  app.on('window-all-closed',()=>{});
  const windows=['Review queue','Review desk'].map(title=>new BrowserWindow({
    title,width:630,height:400,show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}
  }));
  const labels=['Start review','Blue report','Retry','Verify'];
  const events=[];
  let step=0,start=0,invalid=false;
  const active=()=>windows[Number(step>0)];
  const elapsed=()=>Math.round(performance.now()-start);
  const js=(w,code)=>w.webContents.executeJavaScript(code);
  const paint=async()=>{
    const w=active();
    const names=[['Start review'],['Green report','Blue report'],['Retry','Cancel'],['Verify','Cancel'],[]][step];
    const status=['Review queue','Choose a report','Temporary error. Retry to load the report.','Blue report ready','Review complete'][step];
    const html='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'"><title>'+w.getTitle()+'</title><h1>'+status+'</h1>'+names.map(n=>'<button>'+n+'</button>').join(' ');
    await w.loadURL('data:text/html,'+encodeURIComponent(html));
    await js(w,"document.addEventListener('click',e=>{if(e.target.tagName==='BUTTON')console.log('choice:'+e.target.textContent)})");
    if(!ask){w.show();w.focus();}
  };
  let pending=Promise.resolve();
  for(const w of windows)w.webContents.on('console-message',event=>{
    const msg=event.message;
    if(!msg?.startsWith('choice:'))return;
    const name=msg.slice(7);
    events.push({name,ms:elapsed()});
    if(w!==active()||labels[step]!==name){invalid=true;return;}
    step++;
    pending=paint();
  });
  try{
    console.log(goal);
    await paint();start=performance.now();
    const look=async()=>{
      await pending;
      const w=active();
      const names=await js(w,"Array.from(document.querySelectorAll('button'),b=>b.textContent)");
      return {window:{app:'electron',title:w.getTitle(),handle:String(w.id),pid:w.webContents.getOSProcessId()},
        items:names.map((name,i)=>({name,ref:w.id+'.'+i,kind:'Button'}))};
    };
    let result;
    if(ask){
      result=await runCloudAction({goal,look,ask,capable:true,settle:80,
        words:async()=>js(active(),"document.querySelector('h1').textContent"),
        click:async(item,handle)=>{
          const w=active();
          if(String(w.id)!==handle)throw Error('Stale window');
          await js(w,"Array.from(document.querySelectorAll('button')).find(b=>b.textContent==="+JSON.stringify(item.name)+").click()");
          await pending;
        }});
    }else{
      while(!invalid&&step<4&&elapsed()<120000)await new Promise(r=>setTimeout(r,100));
    }
    await pending;
    const passed=!invalid&&step===4&&await js(active(),"document.querySelector('h1').textContent==='Review complete'");
    console.log(JSON.stringify({driver:ask?'Metis via DOM':'external, verify recording',passed,events,ms:elapsed(),
      firstToLastClickMs:passed?events.at(-1).ms-events[0].ms:null,
      state:result?.state,requests:result?.requests}));
    return passed?0:1;
  }finally{for(const w of windows)if(!w.isDestroyed())w.destroy();}
}
module.exports={trial};
if(require.main===module){
  if(!process.argv.includes('--external'))throw Error('Use --external for a visible trial');
  app.whenReady().then(()=>trial()).then(code=>app.exit(code)).catch(()=>app.exit(2));
}
