const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {quietEnd}=require('../src/dev/voice-smoke.cjs');
const wav=samples=>{const head=Buffer.alloc(44);head.write('RIFF',0,'latin1');head.writeUInt32LE(36+samples.length*2,4);head.write('WAVEfmt ',8,'latin1');head.writeUInt32LE(16,16);head.writeUInt16LE(1,20);head.writeUInt16LE(1,22);head.writeUInt32LE(16000,24);head.writeUInt32LE(32000,28);head.writeUInt16LE(2,32);head.writeUInt16LE(16,34);head.write('data',36,'latin1');head.writeUInt32LE(samples.length*2,40);
  const body=Buffer.alloc(samples.length*2);samples.forEach((v,i)=>body.writeInt16LE(Math.round(v),i*2));return Buffer.concat([head,body]);};
const tone=ms=>Array.from({length:16*ms},(_,i)=>8000*Math.sin(i/6)),still=ms=>new Array(16*ms).fill(0);
test('answer times count from the last sound of the last word, not from the end of the file',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'reel-')),file=path.join(dir,'a.wav');
  try{
    for(const [samples,quiet] of [[[...tone(500),...still(700)],700],[[...tone(300),...still(400),...tone(200)],0],[still(300),0]]){fs.writeFileSync(file,wav(samples));assert.ok(Math.abs(quietEnd(file)-quiet)<=10,String(quietEnd(file)));}
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
