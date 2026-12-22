'use strict';
// Whether Talby is pinned to the Windows taskbar. Read-only: Windows keeps one shortcut per pinned app in the person's
// own profile, and only the names are looked at. Unknown (null) when that folder can't be read, so nothing is assumed.
const fs=require('node:fs'),path=require('node:path');
function taskbarPin({platform=process.platform,appData=process.env.APPDATA,readdir=fs.readdirSync}={}){
  if(platform!=='win32'||!appData)return {pinned:null};
  try{return {pinned:readdir(path.join(appData,'Microsoft','Internet Explorer','Quick Launch','User Pinned','TaskBar')).some(name=>/^Talby(?: \(\d+\))?\.lnk$/i.test(name))};}
  catch(error){return {pinned:error?.code==='ENOENT'?false:null};}
}
module.exports={taskbarPin};
