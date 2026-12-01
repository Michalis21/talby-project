'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function digestEntries(entries){return hash(JSON.stringify(entries.map(({file,sha256})=>({file:file.replaceAll(path.sep,'/'),sha256})).sort((a,b)=>a.file<b.file?-1:a.file>b.file?1:0)));}
function sourceDigest(directory){const entries=[];function walk(dir){for(const item of fs.readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,item.name);if(item.isDirectory())walk(file);else if(item.isFile()&&!item.isSymbolicLink())entries.push({file:'src/'+path.relative(directory,file).replaceAll(path.sep,'/'),sha256:hash(fs.readFileSync(file))});else throw new Error('Source identity requires regular files.');}}walk(directory);return digestEntries(entries);}
module.exports={sourceDigest,digestEntries};
