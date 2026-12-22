'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest:q}=require('../src/core/request-routing.cjs'),v=require('../src/core/virus-scan.cjs');
const op=t=>{const a=q(t);return a.topic==='virus-scan'?a.op:a.type;};
const FOUND='Scan starting...\r\nScan finished.\r\nScanning C:\\Users\\a\\Downloads\\eicar.com found 1 threats.\r\n<===LIST OF DETECTED THREATS==>\r\nThreat                  : Virus:DOS/EICAR_Test_File\r\nResources               : 1 total\r\n';
test('a virus question is heard in everyday words (CAT-A442)',()=>{
  for(const t of ['Is the file I just downloaded safe?','is it safe to open the file I just downloaded','can I open my last download?','Scan the file I just downloaded','is this download a virus','check my latest download for viruses','is that download safe to open'])assert.equal(op(t),'download',t);
  for(const t of ['Scan for viruses','scan my PC','run a virus scan','scan my computer for malware','do a quick virus scan'])assert.equal(op(t),'pc',t);
  assert.equal(op('scan my downloads folder'),'folder');assert.equal(op("How's the virus scan going?"),'status');assert.equal(op('stop the scan'),'stop');
  for(const t of ['scan this document to PDF','is the flu virus dangerous','when does my download finish','how do viruses spread','show my downloads','is my download done'])assert.notEqual(q(t).topic,'virus-scan',t);
});
test('only the scanner’s own words make a file clean or dangerous',()=>{
  assert.deepEqual(v.readScan(0,'Scan finished.\r\nScanning x found no threats.'),{state:'clean',threats:[]});
  assert.deepEqual(v.readScan(2,FOUND),{state:'found',threats:['Virus:DOS/EICAR_Test_File']});
  assert.equal(v.readScan(2,'CmdTool: Failed with hr = 0x800106ba. Check C:\\Temp\\MpCmdRun.log').state,'failed');
});
function scan({code=0,out='',file={name:'setup.exe',path:'C:\\D\\setup.exe'},slow=false}={}){
  const calls=[],told=[];let finish;let now=0;
  const s=new v.VirusScan({now:()=>now,wait:async()=>{if(!slow)await new Promise(()=>{});},folder:()=>'C:\\D',newest:async()=>file,tell:m=>told.push(m),run:args=>{calls.push(args);if(args.includes('-Cancel'))return Promise.resolve({code:0,out:''});return slow?new Promise(r=>{finish=()=>r({code,out});}):Promise.resolve({code,out});}});
  return {s,calls,told,finish:async()=>{finish();await new Promise(r=>setImmediate(r));},tick:ms=>{now+=ms;}};
}
test('the newest download is checked and never touched',async()=>{
  let t=scan();assert.equal(await t.s.ask('download'),'“setup.exe” looks clean: Windows just checked it and found nothing. It’s a program, so still only open it if you know who made it.');
  assert.deepEqual(t.calls,[['-Scan','-ScanType','3','-File','C:\\D\\setup.exe','-DisableRemediation']]);
  assert.doesNotMatch(await scan({file:{name:'photo.jpg',path:'x'}}).s.ask('download'),/program/);
  assert.match(await scan({code:2,out:FOUND}).s.ask('download'),/^Don’t open “setup\.exe”\. Windows found something dangerous in it: Virus:DOS\/EICAR_Test_File/);
  assert.match(await scan({code:2,out:'Failed with hr = 0x800106ba'}).s.ask('download'),/didn’t answer/);assert.match(await scan({file:null}).s.ask('download'),/no finished file/);
});
test('a long scan runs while the person works, and its end is told once',async()=>{
  const t=scan({slow:true});assert.match(await t.s.ask('pc'),/Keep working; I’ll tell you how it ends/);t.tick(180000);
  assert.match(await t.s.ask('status'),/still checking, 3 minutes so far/);assert.match(await t.s.ask('pc'),/already checking/);assert.equal(t.calls.length,1);
  await t.finish();assert.deepEqual(t.told,['Windows has finished checking your PC for viruses and found nothing.']);assert.match(await t.s.ask('status'),/No virus scan is running/);
});
test('a stopped scan is never called clean',async()=>{
  const t=scan({slow:true});await t.s.ask('folder');assert.match(await t.s.ask('stop'),/didn’t finish, so it says nothing/);assert.deepEqual(t.calls.at(-1),['-Scan','-Cancel']);await t.finish();assert.deepEqual(t.told,[]);
});
