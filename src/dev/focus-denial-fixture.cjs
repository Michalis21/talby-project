'use strict';
// Test-only native-response fixture. Focus is synthetically denied; every other
// request still reaches the real compiled helper. Not actual OS-focus evidence.
const {EventEmitter}=require('node:events'),{PassThrough,Writable}=require('node:stream'),{spawn}=require('node:child_process');
function focusDenialTransport(){let focusCalls=0;return {get focusCalls(){return focusCalls;},spawn(binary,args,options){
  const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();let input='',real=null,closed=false,killed=false;
  const close=code=>{if(closed)return;closed=true;child.emit('close',code);};child.stdin=new Writable({write(chunk,_encoding,done){input+=chunk.toString();done();},final(done){const packet=JSON.parse(input);if(killed){done();return;}if(packet.action==='focus'){focusCalls++;queueMicrotask(()=>{child.stdout.end(JSON.stringify({ok:false,error:{code:'focus_denied',message:'Windows needs a click in Talby.',mayHaveRun:true}}));close(2);});}else{real=spawn(binary,args,options);real.stdout.pipe(child.stdout);real.stderr.pipe(child.stderr);real.on('error',error=>child.emit('error',error));real.on('close',close);real.stdin.on('error',()=>{});real.stdin.end(input);}done();}});child.kill=()=>{if(closed)return false;killed=true;if(real)real.kill();else queueMicrotask(()=>close(1));return true;};return child;
  }};}
module.exports={focusDenialTransport};
