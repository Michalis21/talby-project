'use strict';
// Remembers, for this run of Talby only, that a specific file already passed a signature check.
// A file is identified by its resolved path plus device, inode, size, modification and change time,
// so a replaced, edited or swapped file is checked again. Only successes are remembered, and the
// file must look the same before and after the check, so a swap during the check is never trusted.
const fs=require('node:fs/promises');

async function fileIdentity(file){
  const resolved=await fs.realpath(file),stat=await fs.lstat(resolved,{bigint:true});
  if(!stat.isFile()||stat.ino===0n)return null;
  return resolved.toLowerCase()+'|'+[stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join(':');
}

class VerificationCache{
  constructor({limit=64,identity=fileIdentity}={}){
    this.limit=limit;this.identity=identity;this.passed=new Set();this.hits=0;this.misses=0;
  }
  // verify() must resolve to exactly true to be remembered. kind separates different checks of one file.
  async check(kind,file,verify){
    let before=null;
    try{before=await this.identity(file);}catch{}
    const key=before?kind+'|'+before:null;
    if(key&&this.passed.has(key)){this.hits++;return true;}
    this.misses++;
    const result=await verify();
    if(result===true&&key){
      let after=null;try{after=await this.identity(file);}catch{}
      if(after===before){if(this.passed.size>=this.limit)this.passed.delete(this.passed.values().next().value);this.passed.add(key);}
    }
    return result;
  }
  clear(){this.passed.clear();}
}
const shared=new VerificationCache();
module.exports={VerificationCache,fileIdentity,shared};
