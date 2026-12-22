'use strict';
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const transient=new Set(['EPERM','EACCES','EBUSY']),previousRecovery=new Map();
const pause=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms);
const unreadable=cause=>Object.assign(new Error('Talby could not read your saved data.',{cause}),{code:'PROFILE_UNREADABLE'});

function readProfile(file,io=fs){
  let text;
  try{text=io.readFileSync(file,'utf8');}
  catch(error){
    if(error.code==='ENOENT')return null;
    throw unreadable(error);
  }
  let profile;
  try{profile=JSON.parse(text);}
  catch(error){throw unreadable(error);}
  if(!Array.isArray(profile?.chats)||!Array.isArray(profile.timers))throw unreadable();
  return profile;
}

// Keep the existing synchronous commit contract: callers cannot report a saved
// result before replacement succeeds. Never unlink the previous destination.
function atomicWrite(file,content,{io=fs,wait=pause,delays=[10,20,40,80]}={}){
  if(typeof content!=='string'&&!Buffer.isBuffer(content)||!path.isAbsolute(file)||delays.length>5||delays.some(n=>!Number.isInteger(n)||n<0||n>100))throw new Error('Invalid atomic write.');
  const directory=path.dirname(file),prefix=path.basename(file)+'.pending-',temporary=path.join(directory,prefix+randomUUID()+'.tmp');
  let descriptor=null,created=false,durable=false;
  try{
    io.mkdirSync(directory,{recursive:true});descriptor=io.openSync(temporary,'wx',0o600);created=true;
    io.writeFileSync(descriptor,content,'utf8');io.fsyncSync(descriptor);io.closeSync(descriptor);descriptor=null;durable=true;
    let attempt=0;
    for(;;){try{io.renameSync(temporary,file);break;}catch(error){if(!transient.has(error.code)||attempt>=delays.length)throw error;wait(delays[attempt++]);}}
    const older=previousRecovery.get(file);previousRecovery.delete(file);
    if(older&&path.dirname(older)===directory&&path.basename(older).startsWith(prefix)){try{io.unlinkSync(older);}catch{}}
  }catch(cause){
    if(descriptor!==null){try{io.closeSync(descriptor);}catch{}}
    if(created&&!durable){try{io.unlinkSync(temporary);}catch{}}
    if(durable){
      const older=previousRecovery.get(file);previousRecovery.set(file,temporary);
      if(older&&path.dirname(older)===directory&&path.basename(older).startsWith(prefix)){try{io.unlinkSync(older);}catch{}}
    }
    const error=new Error(durable?'Talby could not replace its saved data. The previous file and a local recovery copy were preserved. Check file access and try again.':'Talby could not save the latest changes. Check free disk space and file access, then try again.');
    error.code='PERSISTENCE_UNAVAILABLE';error.recoveryAvailable=durable;throw error;
  }
}
module.exports={atomicWrite,readProfile};
