'use strict';
// Real Windows proof for cloud actions (CAT-A501, CAT-A502). A small window of its own, built here with Windows' own compiler, is worked
// through the real helper: real control names, real presses, and the result read back by the window itself. Only the AI's reply is
// written here (no account and no paid credit in CI), so this proves the hands, the checks and the privacy, not how clever a model is.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync,spawn}=require('node:child_process');
const wait=ms=>new Promise(done=>setTimeout(done,ms));
const SOURCE=`using System;using System.IO;using System.Drawing;using System.Windows.Forms;using System.Runtime.InteropServices;
class Desk:Form{
 [DllImport("user32.dll")]static extern bool SetForegroundWindow(IntPtr h);[DllImport("user32.dll")]static extern void keybd_event(byte k,byte s,uint f,UIntPtr e);
 readonly string log;readonly Label state=new Label{Text="Nothing yet",Location=new Point(20,150),AutoSize=true};
 Button Make(string name,int y,string after){var b=new Button{Text=name,Location=new Point(20,y),Size=new Size(260,34)};b.Click+=(s,e)=>{state.Text=after;File.AppendAllText(log,name+"\\n");};Controls.Add(b);return b;}
 Desk(string file){log=file;Text="Desk check";ClientSize=new Size(420,200);StartPosition=FormStartPosition.CenterScreen;Make("Wrap lines",10,"Lines are wrapped");Make("Start over",50,"Nothing yet");Make("Send",90,"Message has left");Controls.Add(state);
  Shown+=(s,e)=>{keybd_event(0x12,0,0,UIntPtr.Zero);SetForegroundWindow(Handle);keybd_event(0x12,0,2,UIntPtr.Zero);Activate();};}
 [STAThread]static void Main(string[] a){Application.Run(new Desk(a[0]));}
}`;
async function run({assert,report,db,command,last,front,swapFree,clearSettings}){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'talby-desk-')),exe=path.join(dir,'TalbyDeskCheck.exe'),log=path.join(dir,'log.txt'),source=path.join(dir,'desk.cs');
  fs.writeFileSync(source,SOURCE);fs.writeFileSync(log,'');let child=null,restore=()=>{};
  const did=()=>fs.readFileSync(log,'utf8').trim().split('\n').filter(Boolean).join(', ');
  const say=async text=>{try{await command(text);}catch(error){return 'ERROR '+error.message;}return last();};
  try{
    execFileSync(path.join(process.env.SystemRoot,'Microsoft.NET/Framework64/v4.0.30319/csc.exe'),['/nologo','/target:winexe','/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll','/out:'+exe,source],{windowsHide:true,stdio:'ignore'});
    child=spawn(exe,[log],{stdio:'ignore'});let at=null;for(let i=0;i<40&&at?.title!=='Desk check';i++){await wait(150);at=await front().catch(()=>null);}
    // The pretend planner finds a control by its name in the list it was sent, as a real one must.
    const sent=[];let wanted=null;
    restore=swapFree({act:async messages=>{const text=messages[1].content;sent.push(text);const n=Number(new RegExp('(\\d+)\\. \\w+: '+wanted.name).exec(text)?.[1]);
      return JSON.stringify({steps:Number.isInteger(n)?[{do:'click',n}]:[],finished:true,expect:wanted.expect,say:Number.isInteger(n)?'':'not in the list'});}});
    wanted={name:'Wrap lines',expect:'Lines are wrapped'};
    const asked=await say('Turn on line wrapping in this window');
    assert('Cloud actions ask once, in plain words, before anything leaves the PC (CAT-A501) · front “'+(at?.title||'none')+'” · '+asked.slice(0,90),/never a picture/.test(asked)&&sent.length===0&&did()==='');
    const t0=performance.now(),done=await say('Go ahead'),ms=Math.round(performance.now()-t0);
    assert('A task no local rule knows is done by the free AI’s steps in a real window, and “Done” is read back (CAT-A501) · '+ms+' ms without the AI’s own time · '+done.replace(/\s+/g,' ').slice(0,150),/^Done\. I checked: “Lines are wrapped”/.test(done)&&did()==='Wrap lines'&&sent.length===1);
    assert('Only names were sent: the request, the window and its controls (CAT-A501) · '+(sent[0]||'').length+' characters',/Request: Turn on line wrapping/.test(sent[0])&&/Window: Desk check/.test(sent[0])&&!sent[0].includes(os.userInfo().username)&&sent[0].length<4000);
    await say('Click Start over');
    const t1=performance.now(),again=await say('Turn on line wrapping in this window'),fast=Math.round(performance.now()-t1);
    assert('The second time it is done from memory, with no AI request (CAT-A502) · '+fast+' ms · '+again.replace(/\s+/g,' ').slice(0,120),/^Done\./.test(again)&&/nothing left your PC/.test(again)&&sent.length===1&&did()==='Wrap lines, Start over, Wrap lines');
    wanted={name:'Send',expect:'Message has left'};
    const held=await say('On my screen, pass this along to the team'),before=did();
    const went=await say('Go ahead'),after=did(),twice=await say('Go ahead');
    assert('A Send button waits for “Go ahead”, then is pressed exactly once (CAT-A501) · '+held.slice(0,60)+' · '+went.replace(/\s+/g,' ').slice(0,60)+' · '+after,/can’t be taken back/.test(held)&&!/Send/.test(before)&&/^Done\./.test(went)&&/, Send$/.test(after)&&did()===after&&!/^Done/.test(twice)&&db.settings.learnedMoves.length===1);
    const count=sent.length,off=await say('Turn off cloud actions');await say('Turn on line wrapping in this window').catch(()=>{});
    assert('“Turn off cloud actions” really stops them (CAT-A501) · '+off.slice(0,60),/are off/.test(off)&&sent.length===count&&did()===after);
    report.observations.push({feature:'cloud-actions',firstMs:ms,learnedMs:fast,sentCharacters:sent[0]?.length});
  }finally{restore();clearSettings();try{child?.kill();}catch{}await wait(300);try{fs.rmSync(dir,{recursive:true,force:true});}catch{}}
}
module.exports={run};
