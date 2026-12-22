'use strict';
// Only the explicit --smoke-test + isolated-profile entry point loads this.
// Chrome is a labelled protocol fixture here; actual DOM coverage lives in
// tests/browser-chrome-integration.cjs. Never registers a host in user Chrome.
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process'),{randomUUID}=require('node:crypto');
const {frame,BrowserFrames}=require('../core/browser-wire.cjs');
const config=require('../browser-config.json');
module.exports=async function browserSmoke({bridge,main,profile,command,snapshot,assert,withSaveFile}){
  if(!process.argv.includes('--smoke-test')||!process.env.TALBY_SMOKE_PROFILE||path.resolve(profile)!==path.resolve(process.env.TALBY_SMOKE_PROFILE))throw new Error('Browser smoke requires the isolated test profile.');
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function until(predicate){const end=Date.now()+6000;while(Date.now()<end){if(await predicate())return;await wait(20);}throw new Error('Native browser smoke did not reach the expected state.');}
  const ui=script=>main.webContents.executeJavaScript(script),events=[];let child,childClosed=false;
  const painted=()=>ui("Promise.allSettled(document.getAnimations().filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a=>a.finished)).then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))");
  const seen=action=>events.filter(e=>e.type==='action'&&e.action===action);
  const settle=promise=>promise.then(value=>({value}),error=>({error}));
  const openAccess=()=>ui('window.TalbyAccess.open()');
  async function openReview(){await until(()=>bridge.snapshot().approval);await until(()=>ui("Boolean(document.getElementById('browser-review-action'))"));await ui("document.getElementById('browser-review-action').click()");await until(()=>ui("Boolean(document.getElementById('browser-deny'))"));}
  try{
    await bridge.setup({register:false});await openAccess();await until(()=>ui("document.getElementById('browser-state')?.textContent==='Setup incomplete'"));
    assert('Native Chrome panel distinguishes bridge readiness from a connected browser',await ui("!document.getElementById('browser-install').hidden&&document.getElementById('browser-state').textContent==='Setup incomplete'&&Boolean(document.getElementById('chrome-guide-next'))&&!document.getElementById('browser-selected-tab')"));
    child=spawn(path.join(bridge.dir,'TalbyBrowserHost.exe'),['chrome-extension://'+config.extensionId+'/'],{stdio:['pipe','pipe','pipe'],windowsHide:true});
    child.on('close',()=>childClosed=true);child.on('error',()=>{});child.stdin.on('error',()=>{});child.stderr.on('data',()=>{});
    const parser=new BrowserFrames(packet=>events.push(packet),()=>{});child.stdout.on('data',bytes=>parser.push(bytes));const send=packet=>child.stdin.write(frame(packet));
    await until(()=>events.some(e=>e.type==='session'));send({type:'extension-info',version:bridge.extensionManifest.version});await until(()=>events.some(e=>e.type==='ready'));
    const id=randomUUID(),url='https://example.test/native-smoke';send({type:'grant',id,tabId:1,title:'Explicit Chrome protocol fixture',url,mode:'interact',expiresAt:Date.now()+300000});
    await until(()=>bridge.snapshot().shared.length===1);await until(()=>ui("document.getElementById('browser-state')?.textContent==='Tab shared'&&Boolean(document.getElementById('browser-selected-tab'))"));
    assert('Actual native host connection and fixture tab appear in the native access panel',await ui("document.getElementById('browser-selected-tab').textContent.includes('Explicit Chrome protocol fixture')"));
    await ui("document.getElementById('modal').close()");
    async function read(text='Read the shared page'){
      const request=settle(command(text));
      await until(()=>seen('read').some(e=>!e.used));
      const action=seen('read').find(e=>!e.used);action.used=true;
      send({type:'result',id:action.id,ok:true,data:{url,title:'Explicit Chrome protocol fixture',text:'Καλημέρα — native protocol fixture only.',snapshotId:randomUUID(),elements:[{ref:randomUUID(),role:'button',label:'Fixture action',editable:false},{ref:randomUUID(),role:'input',label:'Fixture field',editable:true}]}});
      const result=await request;
      if(result.error)throw result.error;
      return result.value;
    }
    await read();assert('Shared-page command reaches native host and records its labelled fixture result',snapshot().messages.at(-1).kind==='browser'&&snapshot().messages.at(-1).text.includes('native protocol fixture only'));
    const pdf=path.join(profile,'browser-source-brief.pdf');
    const saved=await withSaveFile(pdf,()=>read('Save the shared page as a PDF.'));
    assert('The explicit shared Chrome source reaches the native PDF writer and returns file evidence',
      saved.evidence?.method==='file-read-back'&&fs.readFileSync(pdf).subarray(0,5).toString()==='%PDF-');
    await read();
    const denied=settle(command('Click browser item 1'));await openReview();assert('Native browser review defaults focus to Cancel and dispatches nothing before approval',await ui("document.activeElement.id==='browser-deny'")&&seen('click').length===0);
    await painted();fs.writeFileSync(path.join(profile,'browser-approval-native.png'),(await main.webContents.capturePage()).toPNG());await ui("document.getElementById('browser-deny').click()");const denial=await denied;assert('Cancel action in the native review prevents the browser request',Boolean(denial.error)&&/not approved/.test(denial.error.message)&&seen('click').length===0);
    const accepted=settle(command('Click browser item 1'));await openReview();await ui("document.getElementById('browser-allow').click()");await until(()=>seen('click').length===1);send({type:'result',id:seen('click')[0].id,ok:true,data:{url,completed:true}});const clicked=await accepted;
    assert('Allow once in the native review dispatches exactly one fixture action',!clicked.error&&seen('click').length===1&&snapshot().messages.at(-1).text.includes('Click dispatched'));
    await read();const literal='Μην ανοίξεις calculator and then delete files',typing=settle(command('Type '+JSON.stringify(literal)+' into browser item 2'));await openReview();assert('Native field review shows the exact literal text before sending it',await ui('document.querySelector(".browser-target pre").textContent==='+JSON.stringify(literal))&&seen('type').length===0);await ui("document.getElementById('browser-allow').click()");await until(()=>seen('type').length===1);send({type:'result',id:seen('type')[0].id,ok:true,data:{url,completed:true}});const typed=await typing;
    assert('Approved literal typing stays a single browser action and preserves negation',!typed.error&&seen('type')[0].value===literal&&seen('click').length===1);
    await read();const cancelled=settle(command('Click browser item 1'));await openReview();await ui('window.talby.cancel()');const cancelledResult=await cancelled;await until(()=>ui("!document.getElementById('browser-allow')"));assert('Task cancellation invalidates an open native approval without another dispatch',Boolean(cancelledResult.error)&&bridge.snapshot().approval===null&&seen('click').length===1);
    await ui("document.getElementById('modal').close()");await openAccess();await until(()=>ui("Boolean(document.getElementById('browser-selected-tab'))"));assert('Chrome says “Tab shared” for a tab that is only shared and “Connected” once a page was really read (CAT-A314)',await ui("document.getElementById('browser-state').textContent==='Connected'"));await ui("document.getElementById('access-browser').scrollIntoView({block:'center',behavior:'instant'})");await painted();fs.writeFileSync(path.join(profile,'browser-connected-native.png'),(await main.webContents.capturePage()).toPNG());
    child.stdin.end();await until(()=>childClosed&&bridge.snapshot().connected===0);await until(()=>ui("document.getElementById('browser-state')?.textContent==='Setup incomplete'&&!document.getElementById('browser-selected-tab')"));assert('Actual native-host disconnect clears shared controls and does not claim connection',bridge.snapshot().shared.length===0);await ui("document.getElementById('modal').close()");
  }finally{
    bridge.dispose();if(child&&!childClosed){child.kill();await until(()=>childClosed);}
  }
};
