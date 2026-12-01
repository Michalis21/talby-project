'use strict';
// Starts the Electron app in its built-in native verification mode (--smoke-test) and waits for it,
// with a hard time limit. The app itself refuses this mode without an isolated TALBY_SMOKE_PROFILE.
// Usage: node scripts/run-native-smoke.cjs [limitSeconds]
const {spawn}=require('node:child_process'),path=require('node:path');
const electron=require('electron'),root=path.resolve(__dirname,'..'),limit=Number(process.argv[2]||420)*1000;
if(!process.env.TALBY_SMOKE_PROFILE){console.error('Set TALBY_SMOKE_PROFILE to an isolated test profile.');process.exit(2);}
const child=spawn(electron,['.','--smoke-test'],{cwd:root,stdio:'inherit',windowsHide:false});
const timer=setTimeout(()=>{console.error(`::error::Native smoke did not finish in ${limit/1000} s.`);child.kill();process.exitCode=1;},limit);
child.on('exit',(code,signal)=>{clearTimeout(timer);if(process.exitCode!==1)process.exitCode=code??(signal?1:0);console.log(`Native smoke exited with ${code??signal}.`);});
child.on('error',error=>{clearTimeout(timer);console.error('Could not start Electron:',error.message);process.exitCode=1;});
