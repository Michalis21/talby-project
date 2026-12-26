'use strict';
// The question “which taught task is this?” (CAT-A564) is answered “none” and is not one of the requests counted below.
const matching=messages=>/^(?:You match a new request|A person asked for something\. Talby is about)/.test(String(messages[0]?.content)),NO_MATCH='{"n":0,"value":"","same":false}';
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
 Desk(string file,string hint=""){log=file;Text="Desk check";ClientSize=new Size(420,200);StartPosition=FormStartPosition.CenterScreen;Make("Wrap lines"+hint,10,"Lines are wrapped");Make("Start over",50,"Nothing yet");Make("Send",90,"Message has left");var night=Make("Night mode",10,"Night is on");night.Location=new Point(300,50);night.Size=new Size(100,34);night.Visible=false;var more=Make("More",10,"More is open");more.Location=new Point(300,10);more.Size=new Size(100,34);more.Click+=(s,e)=>night.Visible=!night.Visible;Controls.Add(state);
  Shown+=(s,e)=>{keybd_event(0x12,0,0,UIntPtr.Zero);SetForegroundWindow(Handle);keybd_event(0x12,0,2,UIntPtr.Zero);Activate();};}
 [STAThread]static void Main(string[] a){Application.Run(a.Length<2?(Form)new Desk(a[0]):a[1]=="renamed"?(Form)new Desk(a[0]," (Ctrl+L)"):a[1]=="jar"?(Form)new Jar(a[0]):a[1]=="yard"?(Form)new Yard(a[0]):a[1]=="signup"?(Form)new Signup(a[0]):new Drawn(a[0]));}
}`;
// A box to type a name into and a button that uses it, for steps learned with one name and repeated with another.
const JAR=`
class Jar:Form{
 [DllImport("user32.dll")]static extern bool SetForegroundWindow(IntPtr h);[DllImport("user32.dll")]static extern void keybd_event(byte k,byte s,uint f,UIntPtr e);
 public Jar(string log){Text="Jar check";ClientSize=new Size(420,230);StartPosition=FormStartPosition.CenterScreen;
  var box=new TextBox{Location=new Point(20,20),Width=260};var state=new Label{Text="Empty",Location=new Point(20,120),AutoSize=true};var b=new Button{Text="Stick label",Location=new Point(20,60),Size=new Size(260,34)};
  b.Click+=(s,e)=>{state.Text="Jar says "+box.Text;File.AppendAllText(log,"label "+box.Text+"\\n");box.Clear();box.Focus();};Controls.Add(box);Controls.Add(b);Controls.Add(state);
  // A list whose item only opens on a double-click, as files and mail do.
  var files=new ListBox{Location=new Point(20,150),Size=new Size(260,60)};files.Items.Add("Quarterly report");files.DoubleClick+=(s,e)=>{state.Text="Opened the report";File.AppendAllText(log,"opened\\n");};Controls.Add(files);
  var menu=new ContextMenuStrip();menu.Items.Add("Archive report",null,(s,e)=>{state.Text="Report archived";File.AppendAllText(log,"archived\\n");});files.ContextMenuStrip=menu;
  Shown+=(s,e)=>{keybd_event(0x12,0,0,UIntPtr.Zero);SetForegroundWindow(Handle);keybd_event(0x12,0,2,UIntPtr.Zero);Activate();
   // Letting go of Alt over its own window leaves it in menu mode, where typed letters are swallowed: Escape ends that.
   keybd_event(0x1B,0,0,UIntPtr.Zero);keybd_event(0x1B,0,2,UIntPtr.Zero);box.Focus();};}
}`;
// A long list to scroll, and a token to drag onto a tray: the two moves nothing above needs (CAT-A543).
const YARD=`
class Yard:Form{
 [DllImport("user32.dll")]static extern bool SetForegroundWindow(IntPtr h);[DllImport("user32.dll")]static extern void keybd_event(byte k,byte s,uint f,UIntPtr e);
 public Yard(string log){Text="Yard check";ClientSize=new Size(520,320);StartPosition=FormStartPosition.CenterScreen;
  var state=new Label{Text="Waiting",Location=new Point(20,280),AutoSize=true};
  var list=new ListBox{Location=new Point(20,20),Size=new Size(200,90)};for(int i=1;i<=30;i++)list.Items.Add("Row "+i);
  var token=new Button{Text="Red disc",Location=new Point(260,30),Size=new Size(160,34)};var tray=new Button{Text="Finished tray",Location=new Point(260,180),Size=new Size(160,60)};
  token.MouseUp+=(s,e)=>{if(!tray.RectangleToScreen(tray.ClientRectangle).Contains(Cursor.Position))return;state.Text="Disc is in the tray";File.AppendAllText(log,"dragged\\n");};
  var seen=false;var t=new Timer{Interval=60};t.Tick+=(s,e)=>{if(seen||list.TopIndex==0)return;seen=true;state.Text="List moved down";File.AppendAllText(log,"scrolled\\n");};t.Start();
  KeyPreview=true;KeyDown+=(s,e)=>{if(e.KeyCode!=Keys.F6)return;state.Text="Key was received";File.AppendAllText(log,"keyed\\n");};
  Controls.Add(new CheckBox{Text="Night mode",Checked=true,Location=new Point(260,90),Width=160});Controls.Add(list);Controls.Add(token);Controls.Add(tray);Controls.Add(state);
  Shown+=(s,e)=>{keybd_event(0x12,0,0,UIntPtr.Zero);SetForegroundWindow(Handle);keybd_event(0x12,0,2,UIntPtr.Zero);Activate();keybd_event(0x1B,0,0,UIntPtr.Zero);keybd_event(0x1B,0,2,UIntPtr.Zero);list.Focus();};}
}`;
// Empty boxes to be filled from what was copied, one of them filled in already (CAT-A591).
const SIGNUP=`
class Signup:Form{
 [DllImport("user32.dll")]static extern bool SetForegroundWindow(IntPtr h);[DllImport("user32.dll")]static extern void keybd_event(byte k,byte s,uint f,UIntPtr e);
 public Signup(string log){Text="Signup check";ClientSize=new Size(420,240);StartPosition=FormStartPosition.CenterScreen;int y=20;
  foreach(var name in new[]{"First name","Surname","Email address","Company","City"}){var n=name;var box=new TextBox{Location=new Point(140,y),Width=250,AccessibleName=n,Text=n=="City"?"Athens":""};
   Controls.Add(new Label{Text=n,Location=new Point(20,y+3),AutoSize=true});Controls.Add(box);box.TextChanged+=(s,e)=>File.AppendAllText(log,n+"="+box.Text+"\\n");y+=40;}
  var add=new Button{Text="Add",Location=new Point(140,y),Size=new Size(120,30)};add.Click+=(s,e)=>{var row="";foreach(Control c in Controls)if(c is TextBox){row+=c.Text+"|";c.Text="";}File.AppendAllText(log,"added:"+row+"\\n");};Controls.Add(add);
  Shown+=(s,e)=>{keybd_event(0x12,0,0,UIntPtr.Zero);SetForegroundWindow(Handle);keybd_event(0x12,0,2,UIntPtr.Zero);Activate();keybd_event(0x1B,0,0,UIntPtr.Zero);keybd_event(0x1B,0,2,UIntPtr.Zero);};}
}`;
// A window that only paints its words, like a game: Windows knows no button in it.
const DRAWN=`
class Drawn:Form{
 [DllImport("user32.dll")]static extern bool SetForegroundWindow(IntPtr h);[DllImport("user32.dll")]static extern void keybd_event(byte k,byte s,uint f,UIntPtr e);
 string state="Nothing chosen";int score;readonly Font big=new Font("Segoe UI",20);readonly string log;
 Drawn2 Hit(Point p){return p.Y>40&&p.Y<90?Drawn2.Blue:p.Y>110&&p.Y<160?Drawn2.Red:Drawn2.None;}enum Drawn2{None,Blue,Red}
 public Drawn(string file){log=file;Text="Drawn check";BackColor=Color.White;ClientSize=new Size(560,300);StartPosition=FormStartPosition.CenterScreen;
  KeyPreview=true;KeyDown+=(s,e)=>{if(e.KeyCode!=Keys.Left&&e.KeyCode!=Keys.Up)return;score++;state="Score is "+score;File.AppendAllText(log,"move\\n");Invalidate();};
  MouseClick+=(s,e)=>{var h=Hit(e.Location);if(h==Drawn2.None)return;state=h==Drawn2.Blue?"Colour is blue":"Colour is red";File.AppendAllText(log,"drawn "+h+"\\n");Invalidate();};
  Shown+=(s,e)=>{keybd_event(0x12,0,0,UIntPtr.Zero);SetForegroundWindow(Handle);keybd_event(0x12,0,2,UIntPtr.Zero);Activate();};}
 protected override void OnPaint(PaintEventArgs e){e.Graphics.DrawString("Blue brush",big,Brushes.Black,30,45);e.Graphics.DrawString("Red brush",big,Brushes.Black,30,115);e.Graphics.DrawString(state,big,Brushes.Black,30,210);}
}`;
async function run({assert,report,db,command,last,front,swapFree,lookError,clearSettings,pointing,press,swapLocal,listen,pause,planned,tap}){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'desk-check-')),exe=path.join(dir,'DeskCheck.exe'),log=path.join(dir,'log.txt'),source=path.join(dir,'desk.cs');
  fs.writeFileSync(source,SOURCE+JAR+YARD+DRAWN+SIGNUP);fs.writeFileSync(log,'');let child=null,restore=()=>{};
  const did=()=>fs.readFileSync(log,'utf8').trim().split('\n').filter(Boolean).join(', ');
  const say=async(text,how)=>{try{await command(text,how);}catch(error){return 'ERROR '+error.message;}return last();};
  // The installed app can lose the front for a moment after a click: wait for the test window, and ask for it if it stays away, as a person would.
  const inFront=async()=>{for(let i=0;i<20;i++){if((await front().catch(()=>null))?.title==='Desk check')return;if(i===10)await say('Switch to Desk check');await wait(200);}};
  try{
    execFileSync(path.join(process.env.SystemRoot,'Microsoft.NET/Framework64/v4.0.30319/csc.exe'),['/nologo','/target:winexe','/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll','/out:'+exe,source],{windowsHide:true,stdio:'ignore'});
    child=spawn(exe,[log],{stdio:'ignore'});let at=null;for(let i=0;i<40&&at?.title!=='Desk check';i++){await wait(150);at=await front().catch(()=>null);}
    // The pretend planner finds a control by its name in the list it was sent, as a real one must.
    const sent=[];let wanted=null;
    restore=swapFree({act:async messages=>{const text=messages[1].content;if(matching(messages))return NO_MATCH;
      // The picture request: kept as its type and size, answered with the second painted line.
      if(Array.isArray(text)){sent.push('picture '+text[1].image_url.url.length);return JSON.stringify({found:true,x:150,y:550,label:'Red brush'});}
      sent.push(text);
      if(wanted.steps)return JSON.stringify({steps:wanted.steps(name=>Number(new RegExp('(\\d+)\\. \\w+: '+name).exec(text)?.[1])),finished:true,expect:wanted.expect,say:''});
      if(wanted.picture)return JSON.stringify({steps:[],finished:false,expect:'',say:'It is only drawn.'});const n=Number(new RegExp('(\\d+)\\. \\w+: '+wanted.name).exec(text)?.[1]);
      if(wanted.menu){const at=Number(new RegExp('(\\d+)\\. \\w+: '+wanted.menu).exec(text)?.[1]);return JSON.stringify(Number.isInteger(at)?{steps:[{do:'click',n:at}],finished:true,expect:wanted.expect,say:''}:{steps:[{do:'right',n}],finished:false,expect:'',say:''});}
      if(wanted.open)return JSON.stringify({steps:[{do:'wait'},{do:'double',n}],finished:true,expect:wanted.expect,say:''});
      if(wanted.typed)return JSON.stringify({steps:[{do:'type',text:wanted.typed},{do:'click',n}],finished:true,expect:wanted.typed,say:''});
      if(wanted.keys)return JSON.stringify({steps:wanted.keys.map(combo=>({do:'key',combo})),finished:true,expect:wanted.expect,say:''});
      return JSON.stringify({steps:Number.isInteger(n)?[{do:'click',n}]:[],finished:true,expect:wanted.expect,say:Number.isInteger(n)?'':'not in the list'});}});
    wanted={name:'Wrap lines',expect:'Lines are wrapped'};
    const asked=await say('Turn on line wrapping in this window');
    assert('Cloud actions ask once, in plain words, before anything leaves the PC (CAT-A501) · front “'+(at?.title||'none')+'” · '+asked.slice(0,90),/never a picture/.test(asked)&&sent.length===0&&did()==='');
    const t0=performance.now(),done=await say('Go ahead'),ms=Math.round(performance.now()-t0);
    assert('A task no local rule knows is done by the free AI’s steps in a real window, and “Done” is read back (CAT-A501) · '+ms+' ms without the AI’s own time · '+done.replace(/\s+/g,' ').slice(0,150),/^Done\. I checked: “Lines are wrapped”/.test(done)&&did()==='Wrap lines'&&sent.length===1);
    assert('Only names were sent: the request, the window and its controls (CAT-A501) · '+(sent[0]||'').length+' characters',/Request: Turn on line wrapping/.test(sent[0])&&/Window: Desk check/.test(sent[0])&&!sent[0].includes(os.userInfo().username)&&sent[0].length<4000);
    await say('Click Start over');await inFront();
    const t1=performance.now(),again=await say('Turn on line wrapping in this window'),fast=Math.round(performance.now()-t1);
    assert('The second time it is done from memory, with no AI request (CAT-A502) · '+fast+' ms · '+(lookError()?'one reading failed: '+lookError()+' · ':'')+again.replace(/\s+/g,' ').slice(0,120),/^Done\./.test(again)&&/nothing left your PC/.test(again)&&sent.length===1&&did()==='Wrap lines, Start over, Wrap lines');
    // The same app after an update: the button's label has changed its dressing (CAT-A515).
    child.kill();await wait(300);child=spawn(exe,[log,'renamed'],{stdio:'ignore'});at=null;for(let i=0;i<40&&at?.title!=='Desk check';i++){await wait(150);at=await front().catch(()=>null);}await wait(400);
    const mended=await say('Turn on line wrapping in this window');
    assert('A renamed button is still found, with no AI request, and Talby says it updated what it learned (CAT-A515) · '+mended.replace(/\s+/g,' ').slice(0,200)+' · '+did().slice(-40),/^Done\./.test(mended)&&/changed its name/.test(mended)&&sent.length===1&&/Wrap lines \(Ctrl\+L\)$/.test(did()));
    // Shown once by hand (CAT-A518): the person clicks, Talby keeps the control's name and repeats it with no AI.
    await say('Click Start over');await inFront();
    let taught=null;const watching=say('Watch me, call it wrap it up').then(r=>{taught=r;});
    await wait(2500);await tap('Wrap lines (Ctrl+L)');await watching;
    await say('Click Start over');await inFront();const replayed=await say('wrap it up');
    assert('Shown once, it is learned and run by its name, with no AI request (CAT-A518) · '+String(taught).replace(/\s+/g,' ').slice(0,120)+' · '+replayed.replace(/\s+/g,' ').slice(0,120),/^Learned “wrap it up”/.test(taught)&&/^Done\./.test(replayed)&&sent.length===1&&/Wrap lines \(Ctrl\+L\)$/.test(did()));
    // The later checks count the learned tasks, so the shown one is forgotten again.
    await say('Forget the last task you learned');
    // What sits inside a menu is remembered from the person's own two clicks, and opened for them the next time (CAT-A519).
    await say('Click More');await say('Click Night mode');await say('Click More');await inFront();
    const t5=performance.now(),reached=await say('Click Night mode'),reachMs=Math.round(performance.now()-t5);
    assert('A control tucked inside a menu is opened and clicked from its name alone, with no AI (CAT-A519) · '+reachMs+' ms · '+reached.replace(/\s+/g,' ').slice(0,120)+' · '+did().slice(-50),/inside “More”/.test(reached)&&/More, Night mode$/.test(did())&&sent.length===1);
    wanted={name:'Send',expect:'Message has left'};await inFront();
    const held=await say('On my screen, pass this along to the team'),before=did();
    const went=await say('Go ahead'),after=did(),twice=await say('Go ahead');
    assert('A Send button waits for “Go ahead”, then is pressed exactly once (CAT-A501) · '+held.slice(0,60)+' · '+went.replace(/\s+/g,' ').slice(0,60)+' · '+after,/can’t be taken back/.test(held)&&!/Send/.test(before)&&/^Done\./.test(went)&&/, Send$/.test(after)&&did()===after&&!/^Done/.test(twice)&&db.settings.learnedMoves.length===1);
    // An app that names nothing: the words are read here, sent only after their own yes, and clicked in place.
    child.kill();await wait(300);child=spawn(exe,[log,'drawn'],{stdio:'ignore'});for(let i=0;i<40&&at?.title!=='Drawn check';i++){await wait(150);at=await front().catch(()=>null);}await wait(400);
    wanted={name:'Blue brush',expect:'Colour is blue'};const n=sent.length;
    const words=await say('On my screen, pick the brush for the sky'),still=sent.length===n;
    const t2=performance.now(),drawn=await say('Go ahead'),drawnMs=Math.round(performance.now()-t2);
    assert('An app that names no buttons is read on this PC, after its own yes, and the painted words are clicked (CAT-A503) · '+drawnMs+' ms · '+words.slice(0,50)+' · '+drawn.replace(/\s+/g,' ').slice(0,140)+' · sent: '+(sent[n]||'').split('Controls:')[1]?.replace(/\s+/g,' ').slice(0,120),/doesn’t name its buttons/.test(words)&&still&&/^Done\. I checked: “Colour is blue”/.test(drawn)&&/drawn Blue$/.test(did()));
    // Only drawn, with no words to go by: one picture, its own yes, a marked spot, and a press only after another yes (CAT-A521).
    wanted={picture:true};const offered=await say('On my screen, choose the little star'),before3=sent.length,untouched3=did();
    const marked=await say('Go ahead'),stillUntouched=did()===untouched3,pointed3=pointing(),sentPicture=sent.slice(before3);const pressed3=await say('Go ahead');
    assert('For something only drawn, a picture with the words painted out goes after its own yes, and the spot is pressed after another (CAT-A521) · '+offered.slice(0,40)+' · '+marked.slice(0,60)+' · '+pressed3.slice(0,40)+' · '+did().slice(-30),/one picture/.test(offered)&&/marked where/.test(marked)&&stillUntouched&&pointed3&&sentPicture.length===1&&/^picture /.test(sentPicture[0])&&/^Pressed the marked spot/.test(pressed3)&&/drawn Red$/.test(did()));
    wanted={keys:['left','up','left'],expect:'Score is 3'};const t3=performance.now(),played=await say('Play this game for me'),gameMs=Math.round(performance.now()-t3);
    assert('A game is played from what is painted: three moves land and the new score is read back (CAT-A504) · '+gameMs+' ms · '+played.replace(/\s+/g,' ').slice(0,120),/^Done\. I checked: “Score is 3”/.test(played)&&/(?:, move){3}$/.test(did())&&db.settings.learnedMoves.length===2);
    child.kill();await wait(300);child=spawn(exe,[log,'jar'],{stdio:'ignore'});for(let i=0;i<40&&at?.title!=='Jar check';i++){await wait(150);at=await front().catch(()=>null);}await wait(400);
    wanted={name:'Stick label',typed:'Plum'};const firstJar=await say('On my screen, label this jar Plum please'),jarSent=sent.length;
    const t4=performance.now(),secondJar=await say('On my screen, label this jar Sour Cherry please'),jarMs=Math.round(performance.now()-t4);
    assert('Learned with one name, done with another, with no AI request (CAT-A505) · '+jarMs+' ms · '+firstJar.replace(/\s+/g,' ').slice(0,60)+' · '+secondJar.replace(/\s+/g,' ').slice(0,120)+' · '+did().slice(-60),/^Done\./.test(firstJar)&&/I’ve learned this one/.test(firstJar)&&!/I’ve learned this one/.test(secondJar)&&/^Done\. I checked: “Sour Cherry”/.test(secondJar)&&/nothing left your PC/.test(secondJar)&&sent.length===jarSent&&/label Plum, label Sour Cherry$/.test(did()));
    const tWords=performance.now(),reworded=await say('On my screen, could you label this jar Damson for me'),rewordedMs=Math.round(performance.now()-tWords);
    assert('A learned task answers to other words, with a new name and no AI request (CAT-A557) · '+rewordedMs+' ms · '+reworded.replace(/\s+/g,' ').slice(0,120),/^Done\. I checked: “Damson”/.test(reworded)&&sent.length===jarSent&&/label Damson$/.test(did()));
    // Planned in the pause: the request is sent once, before the words are final, and the finished sentence uses that plan.
    wanted={name:'Stick label',typed:'Kiwi'};const beforePause=sent.length;pause('On my screen, put the word Kiwi onto it');
    for(let i=0;i<40&&sent.length===beforePause;i++)await wait(100);
    const early=sent.length===beforePause+1&&planned(),kiwi=await say('On my screen, put the word Kiwi onto it');
    assert('A screen task is planned during the pause, and the finished sentence uses that plan (CAT-A517) · '+early+' · '+kiwi.replace(/\s+/g,' ').slice(0,120),early&&/^Done\. I checked: “Kiwi”/.test(kiwi)&&sent.length===beforePause+1);
    wanted={name:'Quarterly report',open:true,expect:'Opened the report'};const opened=await say('On my screen, open the quarterly report please');
    assert('It waits for loading, then double-clicks to open (CAT-A510) · '+opened.replace(/\s+/g,' ').slice(0,160)+' · '+did().slice(-30),/^Done\. I checked/.test(opened)&&/Double-clicked “Quarterly report”/.test(opened)&&/opened$/.test(did()));
    wanted={name:'Quarterly report',menu:'Archive report',expect:'Report archived'};const filed=await say('On my screen, archive the quarterly report please');
    assert('It right-clicks, reads the menu that opens and picks from it (CAT-A512) · '+filed.replace(/\s+/g,' ').slice(0,200)+' · '+did().slice(-30),/^Done\. I checked/.test(filed)&&/Right-clicked “Quarterly report”/.test(filed)&&/archived$/.test(did()));
    // “Show me how”: Talby only points; the window's own button is pressed here, standing in for the person's finger.
    child.kill();await wait(300);child=spawn(exe,[log],{stdio:'ignore'});for(let i=0;i<40&&at?.title!=='Desk check';i++){await wait(150);at=await front().catch(()=>null);}await wait(400);
    wanted={name:'Wrap lines',expect:'Lines are wrapped'};const pressed=did(),asks=sent.length;let done_=false,shownReply='';
    const pending=say('Show me how to turn on line wrapping here').then(r=>{done_=true;shownReply=r;});
    for(let i=0;i<60&&!done_&&!pointing();i++)await wait(200);
    const pointed=pointing(),untouched=did()===pressed;for(let i=0;i<5&&did()===pressed;i++){await press('Wrap lines').catch(()=>{});await wait(300);}await pending;
    assert('“Show me how” highlights the step, presses nothing, and goes on once the person has pressed it (CAT-A506) · '+pointed+' · '+shownReply.replace(/\s+/g,' ').slice(0,120),pointed&&untouched&&/^That’s it, you did it/.test(shownReply)&&sent.length===asks+1);
    const listed=await say('What have you learned to do?');
    assert('“What have you learned to do?” lists the learned tasks, with no AI (CAT-A507) · '+listed.replace(/\s+/g,' ').slice(0,140),/with no AI/.test(listed)&&/label this jar …/.test(listed)&&sent.length===asks+1);
    // Named in your own words, a learned task runs from those words alone, with no AI.
    // “That task” is the one just done, here replayed from memory.
    await press('Start over');await wait(400);await inFront();await say('Turn on line wrapping in this window');
    const call=await say('Call that task tidy lines'),n4=sent.length;await press('Start over');await wait(400);await inFront();const byName=await say('Do my tidy lines');
    assert('A learned task runs by the name you gave it (CAT-A513) · '+call.slice(0,80)+' · '+byName.replace(/\s+/g,' ').slice(0,100),/now means/.test(call)&&/^Done\. I checked/.test(byName)&&sent.length===n4);
    // Two learned tasks in one sentence, each confirmed on screen before the next (CAT-A525).
    db.settings.learnedMoves=[...db.settings.learnedMoves,{key:'start the desk again|deskcheck',alias:'clean slate',expect:'Nothing yet',moves:[{do:'click',name:'Start over',kind:'Button'}],at:Date.now()}];
    await press('Start over');await wait(400);await inFront();const n5=sent.length,both=await say('Do my tidy lines, then clean slate');
    assert('Two learned tasks run from one sentence, in order, with no AI (CAT-A525) · '+both.replace(/\s+/g,' ').slice(0,160)+' · '+did().slice(-30),/^Done: “tidy lines”, then “clean slate”/.test(both)&&sent.length===n5&&/Wrap lines, Start over$/.test(did()));
    // With no free AI, the model on the PC plans a “show me” and nothing is sent anywhere. Its reply is written here.
    await press('Start over');await wait(400);await inFront();
    const cloudAsks=sent.length,localAsks=[],noCloud=swapFree({usable:()=>false,act:async()=>{throw new Error('the cloud was asked');}});
    const noLocal=swapLocal({act:async messages=>{if(matching(messages))return NO_MATCH;localAsks.push(messages);const n=Number(/(\d+)\. \w+: Wrap lines/.exec(messages[1].content)?.[1]);return JSON.stringify({steps:[{do:'click',n}],finished:true,expect:'Lines are wrapped',say:''});}});
    const ear=listen();
    try{
      let over=false,reply='';const before=did(),waiting=say('Show me how to make these lines wrap here',{source:'voice'}).then(r=>{over=true;reply=r;});
      for(let i=0;i<60&&!over&&!pointing();i++)await wait(200);
      for(let i=0;i<5&&!over&&did()===before;i++){await press('Wrap lines').catch(()=>{});await wait(300);}await waiting;
      assert('With no free AI, “Show me how” is planned on this PC and nothing is sent (CAT-A508) · '+reply.replace(/\s+/g,' ').slice(0,120),/^That’s it, you did it/.test(reply)&&/Worked out on this PC/.test(reply)&&localAsks.length===1&&sent.length===cloudAsks);
      // Speaking starts on its own clock, so the check waits for it rather than racing it.
      for(let i=0;i<30&&!ear.said.some(t=>/Wrap lines/.test(t));i++)await wait(200);
      assert('With spoken replies on, the step to do is said aloud (CAT-A509) · '+ear.said.join(' | ').slice(0,100),ear.said.some(t=>/^Click “Wrap lines”\.$/.test(t)));
    }finally{ear.stop();noLocal();noCloud();}
    // The moves nothing above needs: scroll, drag, open an app and search (CAT-A543).
    child.kill();await wait(300);child=spawn(exe,[log,'yard'],{stdio:'ignore'});for(let i=0;i<40&&at?.title!=='Yard check';i++){await wait(150);at=await front().catch(()=>null);}await wait(400);
    wanted={steps:()=>[{do:'scroll',direction:'down'}],expect:'List moved down'};const scrolled=await say('On my screen, take me further along that list');
    assert('Cloud actions scroll a real list (CAT-A543) · '+scrolled.replace(/\s+/g,' ').slice(0,160)+' · '+did().slice(-20),/^Done\./.test(scrolled)&&/scrolled/.test(did()));
    assert('The planner is told that a ticked box is on (CAT-A546)',/Night mode \[on\]/.test(String(sent.at(-1))));
    wanted={steps:n=>[{do:'drag',n:n('Red disc'),to:n('Finished tray')}],expect:'Disc is in the tray'};const dragged=await say('On my screen, file the red disc under finished');
    assert('Cloud actions drag one thing onto another in a real window (CAT-A543) · '+dragged.replace(/\s+/g,' ').slice(0,160)+' · '+did().slice(-20)+' · saw '+String(sent.at(-1)).split('Controls').slice(1).join(' ').replace(/\s+/g,' ').slice(0,400),/^Done\./.test(dragged)&&/dragged/.test(did()));
    wanted={steps:()=>[{do:'key',combo:'f6'}],expect:'Key was received'};const keyed=await say('On my screen, refresh that pane for me');
    assert('Cloud actions press a key in a real window (CAT-A578) · '+keyed.replace(/\s+/g,' ').slice(0,160)+' · '+did().slice(-20),/^Done\./.test(keyed)&&/keyed/.test(did()));
    wanted={steps:()=>[{do:'open',name:'notepad'}],expect:''};const openedApp=await say('On my screen, get me somewhere to jot this');let there=null;
    for(let i=0;i<40&&!/notepad/i.test(there?.app||'');i++){await wait(200);there=await front().catch(()=>null);}
    const running=/notepad/i.test(String(execFileSync('tasklist',['/fi','imagename eq notepad.exe'],{windowsHide:true})));
    assert('Cloud actions start an app (CAT-A543) · running '+running+' · front '+(there?.app||'none')+' · '+openedApp.replace(/\s+/g,' ').slice(0,160),running&&/notepad/i.test(there?.app||''));
    try{execFileSync('taskkill',['/im','notepad.exe','/f'],{windowsHide:true,stdio:'ignore'});}catch{}

    const count=sent.length,off=await say('Turn off cloud actions');
    // A learned task stays on the PC, so it may still run; a new one is neither sent nor pressed.
    await say('Turn on line wrapping in this window');const settled=did();await say('On my screen, make these lines wrap for me');
    assert('“Turn off cloud actions” really stops them (CAT-A501) · '+off.slice(0,60),/are off/.test(off)&&sent.length===count&&did()===settled);
    // Copied details fill a form, with no AI and nothing sent (CAT-A591).
    const {clipboard}=require('electron'),was=await clipboard.readText();
    try{
      child.kill();await wait(300);child=spawn(exe,[log,'signup'],{stdio:'ignore'});for(let i=0;i<40&&at?.title!=='Signup check';i++){await wait(150);at=await front().catch(()=>null);}await wait(400);
      await clipboard.writeText('Maria Papadopoulos\nAcme Trading Ltd\nmaria@acme.example');const n=sent.length,filled=await say('Fill this form from what I copied');
      assert('Copied details fill a real form, each box read back, with nothing sent (CAT-A591) · '+filled.replace(/\s+/g,' ').slice(0,220)+' · '+did().slice(-120),/^Filled 4 boxes/.test(filled)&&/Email address=maria@acme\.example/.test(did())&&!/City=/.test(did())&&sent.length===n);
      child.kill();await wait(300);child=spawn(exe,[log,'signup'],{stdio:'ignore'});at=null;for(let i=0;i<40&&at?.title!=='Signup check';i++){await wait(150);at=await front().catch(()=>null);}await wait(400);
      await clipboard.writeText('First name\tSurname\tEmail address\nAda\tLovelace\tada@x.example\nAlan\tTuring\talan@x.example\nGrace\tHopper\tgrace@x.example');
      const first=await say('Enter all of these from what I copied'),t0=performance.now(),all=await say('Enter them all'),allMs=Math.round(performance.now()-t0),added=did().split(', ').filter(x=>x.startsWith('added:'));
      assert('Copied spreadsheet rows are typed into a real form and saved one by one, with no AI (CAT-A663) · '+allMs+' ms · '+first.replace(/\s+/g,' ').slice(0,120)+' · '+all.replace(/\s+/g,' ').slice(0,160)+' · '+added.join(' '),/^Saved all 3 rows/.test(all)&&added.length===3&&sent.length===n);
    }finally{await clipboard.writeText(String(was||''));}
    // The same on an app Talby didn't build: Windows' own Notepad and its View menu (CAT-A519).
    const note=spawn('notepad.exe',[],{stdio:'ignore'});
    try{
      let on=null;for(let i=0;i<50&&!/notepad/i.test(on?.app||'');i++){await wait(200);on=await front().catch(()=>null);if(i===15)await say('Switch to Notepad');}
      const first=[await say('Click View'),await say('Click Status Bar')];await wait(600);
      const t6=performance.now(),real=await say('Click Status Bar'),realMs=Math.round(performance.now()-t6);
      assert('In Notepad, “Click Status Bar” opens the View menu by itself and clicks it (CAT-A519) · '+realMs+' ms · front '+(on?.app||'none')+' · '+first.concat(real).map(r=>String(r).replace(/\s+/g,' ').slice(0,90)).join(' | '),/inside “View”/i.test(real));
    }finally{try{note.kill();}catch{}}
    report.observations.push({feature:'cloud-actions',lookError:lookError(),firstMs:ms,learnedMs:fast,drawnMs,sentCharacters:sent[0]?.length});
  }finally{restore();clearSettings();try{child?.kill();}catch{}await wait(300);try{fs.rmSync(dir,{recursive:true,force:true});}catch{}}
}
module.exports={run};
