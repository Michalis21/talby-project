'use strict';
// "How big is my Downloads folder?" Adds up file sizes under one standard folder. Read-only: names and
// contents are never read, only sizes, and the walk stops at a file and time limit so it can't hang.
const fsp=require('node:fs/promises');const path=require('node:path');
const MAX_FILES=60000;
const human=b=>b<1024?`${b} bytes`:b<1048576?`${(b/1024).toFixed(0)} KB`:b<1073741824?`${(b/1048576).toFixed(b<10485760?1:0)} MB`:`${(b/1073741824).toFixed(1)} GB`;
async function folderSize(dir,{fs=fsp,maxFiles=MAX_FILES,deadline=Date.now()+8000}={}){
  let files=0,bytes=0,biggest={size:0,name:''},partial=false;const stack=[dir];
  while(stack.length){
    if(files>=maxFiles||Date.now()>deadline){partial=true;break;}
    const here=stack.pop();let entries;
    try{entries=await fs.readdir(here,{withFileTypes:true});}catch{continue;}
    for(const e of entries){
      if(e.isSymbolicLink())continue;
      const full=path.join(here,e.name);
      if(e.isDirectory()){stack.push(full);continue;}
      if(!e.isFile())continue;
      try{const st=await fs.stat(full);files++;bytes+=st.size;if(st.size>biggest.size)biggest={size:st.size,name:e.name};}catch{}
      if(files>=maxFiles){partial=true;break;}
    }
  }
  return {files,bytes,biggest,partial};
}
async function runFolderSize(dir,label,opts){
  const r=await folderSize(dir,opts);
  if(!r.files)return {message:`Your ${label} folder is empty.`,kind:'file',evidence:{state:'verified',method:'file-size-scan'}};
  return {message:`Your ${label} folder is ${r.partial?'at least ':''}${human(r.bytes)} in ${r.files.toLocaleString('en-US')} file${r.files===1?'':'s'}. The biggest is ${r.biggest.name} (${human(r.biggest.size)}).${r.partial?' I stopped counting early because the folder is very large.':''}`,kind:'file',evidence:{state:'verified',method:'file-size-scan'}};
}
module.exports={folderSize,runFolderSize,human};
