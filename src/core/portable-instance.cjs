'use strict';
// Marker read by the portable launcher (scripts/nsis/portable-handoff.nsh) so a
// second launch hands off to the running Talby without unpacking again.
// UTF-16LE without BOM, so Greek or other non-ASCII paths survive NSIS FileReadUTF16LE.
const fs=require('fs'),path=require('path');
const FILE='portable-instance.txt';
const text=(pid,exe)=>`${pid}\r\n${exe}\r\n`;
function write(dir,pid=process.pid,exe=process.execPath){const file=path.join(dir,FILE);fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(file+'.tmp',Buffer.from(text(pid,exe),'utf16le'));fs.renameSync(file+'.tmp',file);return file;}
function read(dir){try{const [pid,exe]=fs.readFileSync(path.join(dir,FILE)).toString('utf16le').split('\r\n');return {pid:Number(pid),exe};}catch{return null;}}
function clear(dir,pid=process.pid){const m=read(dir);if(m&&m.pid===pid){try{fs.unlinkSync(path.join(dir,FILE));}catch{}return true;}return false;}
module.exports={FILE,text,write,read,clear};
