'use strict';
// Stands in for a Windows helper in --serve mode: one JSON request per line, one reply per line.
// {action:'version'} answers; {action:'slow'} never answers; {action:'boom'} exits; {action:'fail'} errors.
const rl=require('node:readline').createInterface({input:process.stdin});
let served=0;
rl.on('line',line=>{
  const req=JSON.parse(line);served++;
  if(req.action==='slow')return;
  if(req.action==='boom')process.exit(3);
  if(req.action==='fail')return process.stdout.write(JSON.stringify({ok:false,error:{code:'denied',message:'Not allowed.',mayHaveRun:false}})+'\n');
  process.stdout.write(JSON.stringify({ok:true,data:{protocol:1,platform:'windows-x64',pid:process.pid,served,action:req.action}})+'\n');
});
