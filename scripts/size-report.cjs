'use strict';
// What Talby puts on disk, to the MB. Usage: node scripts/size-report.cjs release/win-unpacked
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(process.argv[2]||'release/win-unpacked');
const size=p=>{const s=fs.statSync(p);return s.isDirectory()?fs.readdirSync(p).reduce((n,name)=>n+size(path.join(p,name)),0):s.size;};
const mb=n=>(n/1048576).toFixed(1).padStart(8)+' MB';
const list=(dir,least=1048576)=>fs.readdirSync(dir).map(name=>[name,size(path.join(dir,name))]).filter(([,n])=>n>=least).sort((a,b)=>b[1]-a[1]);
console.log(`${mb(size(root))}  installed in total`);
for(const [name,n] of list(root))console.log(`${mb(n)}  ${name}`);
const res=path.join(root,'resources');
if(fs.existsSync(res))for(const [name,n] of list(res)){console.log(`${mb(n)}    resources/${name}`);}
const site=path.join(res,'audio-runtime','Lib','site-packages');
if(fs.existsSync(site))for(const [name,n] of list(site))console.log(`${mb(n)}      voice: ${name}`);
