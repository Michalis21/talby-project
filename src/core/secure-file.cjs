'use strict';
// SEC-009: the sign-in session and the free cloud AI key are stored only encrypted with
// Windows DPAPI through Electron safeStorage. There is no plaintext fallback: when secure
// storage is unavailable, saving fails with a plain message and nothing is written.
// Writes go to a private temporary file first and replace the old one in one step, so a
// crash never leaves half a secret on disk.
const fs=require('node:fs');

function secureFile({file,safeStorage,unavailable='Secure storage is unavailable on this computer.'}){
  if(!file||!safeStorage)throw new Error('secureFile needs a file and safeStorage.');
  const ready=async()=>{if(!await Promise.resolve(safeStorage.isAsyncEncryptionAvailable()).catch(()=>false))throw new Error(unavailable);};
  return {
    file,
    async read(){
      if(!fs.existsSync(file))return null;
      await ready();
      return (await safeStorage.decryptStringAsync(fs.readFileSync(file))).result;
    },
    async write(text){
      if(text==null||text===''){fs.rmSync(file,{force:true});fs.rmSync(file+'.tmp',{force:true});return;}
      await ready();
      const encrypted=await safeStorage.encryptStringAsync(String(text));
      if(!Buffer.isBuffer(encrypted)||!encrypted.length||encrypted.includes(Buffer.from(String(text))))throw new Error(unavailable);
      fs.writeFileSync(file+'.tmp',encrypted,{mode:0o600});
      fs.renameSync(file+'.tmp',file);
    },
  };
}
module.exports={secureFile};
