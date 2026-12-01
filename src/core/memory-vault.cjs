'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
class MemoryVault{
  constructor({dir,encrypt,decrypt}){Object.assign(this,{dir,encrypt,decrypt});}
  file(id){if(!/^[a-f0-9]{64}$/.test(id))throw new Error('Invalid memory identity.');return path.join(this.dir,id+'.enc');}
  async load(id){let bytes;try{const file=this.file(id),stat=await fs.stat(file);if(stat.size>2*1024*1024)throw new Error('Personal memory exceeds its storage limit.');bytes=await fs.readFile(file);}catch(error){if(error.code==='ENOENT')return null;throw error;}return JSON.parse(await this.decrypt(bytes));}
  async save(id,data){
    const file=this.file(id),plain=JSON.stringify(data);
    if(Buffer.byteLength(plain)>512*1024)throw new Error('Secure storage is at its size limit.');
    const encrypted=await this.encrypt(plain);
    await fs.mkdir(this.dir,{recursive:true});
    const temp=file+'.'+crypto.randomUUID()+'.tmp';
    try{
      const handle=await fs.open(temp,'wx',0o600);
      try{await handle.writeFile(encrypted);await handle.sync();}finally{await handle.close();}
      await fs.rename(temp,file);
    }finally{await fs.rm(temp,{force:true});}
  }
}
module.exports={MemoryVault};
