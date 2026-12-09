'use strict';
require('./link-guard.cjs').assertPackageClean(); // refuse to run if a link points outside the Talby folder
// Compile the window helper with the .NET Framework compiler that ships with Windows,
// check it answers, then record its hashes for the app. UI Automation (window reading
// and control use) comes from the WPF reference assemblies in the same framework folder.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),dir=path.join(root,'desktop/native-host'),source=path.join(dir,'TalbyDesktopHost.cs'),binary=path.join(dir,'TalbyDesktopHost.exe'),manifest=path.join(dir,'app.manifest');
const framework=path.join(process.env.SystemRoot||'C:\\Windows','Microsoft.NET/Framework64/v4.0.30319'),wpf=path.join(framework,'WPF');
try{execFileSync(path.join(framework,'csc.exe'),['/nologo','/optimize+','/target:exe','/platform:x64','/lib:'+wpf,'/reference:System.Web.Extensions.dll','/reference:UIAutomationClient.dll','/reference:UIAutomationTypes.dll','/reference:WindowsBase.dll','/win32manifest:'+manifest,'/out:'+binary,source],{stdio:'pipe',windowsHide:true});}
catch(error){if(error.stdout)process.stderr.write(error.stdout);throw new Error('Windows desktop helper compilation failed.');}
const result=JSON.parse(execFileSync(binary,[],{input:JSON.stringify({action:'version'}),encoding:'utf8',windowsHide:true}));
if(!result.ok||result.data.protocol!==1||!result.data.capabilities.includes('read'))throw new Error('Desktop host version check failed.');
// Serve mode: two requests in, two replies out, so the app can keep one helper running.
const served=execFileSync(binary,['--serve'],{input:JSON.stringify({action:'version'})+'\n'+JSON.stringify({action:'version'})+'\n',encoding:'utf8',windowsHide:true}).trim().split('\n').map(line=>JSON.parse(line));
if(served.length!==2||!served.every(reply=>reply.ok&&reply.data.protocol===1))throw new Error('Desktop host serve check failed.');
const files=['TalbyDesktopHost.cs','TalbyDesktopHost.exe','app.manifest'].map(name=>{const bytes=fs.readFileSync(path.join(dir,name));return {path:'native-host/'+name,bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')};});
const report={protocol:1,platform:'windows-x64',serve:true,files};
fs.writeFileSync(path.join(root,'src/desktop-host-manifest.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
