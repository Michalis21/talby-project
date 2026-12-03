'use strict';
// Builds the test-only media session fixture (tests/fixtures/desktop/MediaSessionFixture.cs) with the
// .NET Framework compiler that ships with Windows, referencing the Windows Runtime metadata on this
// machine. Usage: node scripts/build-media-fixture.cjs <output folder>
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
if(process.platform!=='win32'){console.error('Run this on Windows.');process.exit(2);}
const root=path.resolve(__dirname,'..'),out=path.resolve(process.argv[2]||'');
if(!process.argv[2])throw new Error('Choose an output folder.');
fs.mkdirSync(out,{recursive:true});
const windir=process.env.SystemRoot||'C:\\Windows',framework=path.join(windir,'Microsoft.NET','Framework64','v4.0.30319');
const kits=path.join(process.env['ProgramFiles(x86)']||'C:\\Program Files (x86)','Windows Kits','10','UnionMetadata');
// Prefer the SDK's single Windows.winmd; otherwise the per-namespace files every Windows has.
const sdk=fs.existsSync(kits)?fs.readdirSync(kits).filter(v=>/^10\./.test(v)&&fs.existsSync(path.join(kits,v,'Windows.winmd'))).sort().map(v=>path.join(kits,v,'Windows.winmd')).pop():null;
const metadata=sdk?[sdk]:['Windows.Foundation.winmd','Windows.Media.winmd'].map(f=>path.join(windir,'System32','WinMetadata',f));
const refs=path.join(process.env['ProgramFiles(x86)']||'C:\\Program Files (x86)','Reference Assemblies','Microsoft','Framework','.NETFramework');
const facadeDir=fs.existsSync(refs)?fs.readdirSync(refs).filter(v=>/^v4\.[5-9]/.test(v)).sort().map(v=>path.join(refs,v,'Facades')).filter(f=>fs.existsSync(path.join(f,'System.Runtime.dll'))).pop():null;
const facades=facadeDir?['System.Runtime.dll','System.Runtime.InteropServices.WindowsRuntime.dll','System.Threading.Tasks.dll'].map(f=>path.join(facadeDir,f)).filter(f=>fs.existsSync(f)):[];
const binary=path.join(out,'TalbyMediaFixture.exe');
const args=['/nologo','/target:exe','/platform:x64','/out:'+binary,...metadata.map(m=>'/reference:'+m),'/reference:'+path.join(framework,'System.Runtime.WindowsRuntime.dll'),
  ...facades.map(f=>'/reference:'+f),path.join(root,'tests','fixtures','desktop','MediaSessionFixture.cs')];
try{execFileSync(path.join(framework,'csc.exe'),args,{stdio:'pipe',windowsHide:true});}
catch(error){console.error(String(error.stdout||'')+String(error.stderr||''));throw new Error('Could not build the media session fixture.');}
console.log(JSON.stringify({binary,scope:'Owned temporary media session fixture only; not a consumer app or shipped resource.'}));
