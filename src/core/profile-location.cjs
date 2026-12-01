'use strict';
// Which folder holds this person's Talby data ("profile").
//
// The standard place is %APPDATA%\talby-desktop. Someone who used a portable or test copy with its
// data somewhere else (Mike: D:\Talby-dev\current\profile) can point the installed Talby at that
// folder instead. Talby never copies, merges or deletes profiles: it only remembers which folder
// to open, in %APPDATA%\talby-desktop\profile-location.json, and saves a backup of the chosen
// folder's talby.json before this version first writes to it. The standard folder is left as it
// was, so "Use the standard location" always gets the old data back.
const fs=require('node:fs');
const path=require('node:path');

const STANDARD_NAME='talby-desktop';
const POINTER='profile-location.json';
const OFFER_DONE='profile-offer-answered.json';
const OTHER_NAMES=['Talby','talby'];

const standardDir=appData=>path.join(appData,STANDARD_NAME);
const same=(a,b)=>{const x=path.resolve(a),y=path.resolve(b);return process.platform==='win32'?x.toLowerCase()===y.toLowerCase():x===y;};

// A folder Talby can use: a real directory (no link or junction) holding a readable talby.json.
function inspect(dir){
  if(typeof dir!=='string'||!dir.trim()||!path.isAbsolute(dir))return {ok:false,reason:'Choose a full folder path.'};
  let info;try{info=fs.lstatSync(dir);}catch{return {ok:false,reason:'That folder isn\'t there. If it is on another drive, connect the drive and try again.'};}
  if(info.isSymbolicLink()||!info.isDirectory())return {ok:false,reason:'Talby only uses a normal folder, not a shortcut or link.'};
  const file=path.join(dir,'talby.json');
  let stat;try{stat=fs.lstatSync(file);}catch{return {ok:false,reason:'That folder has no Talby data in it (talby.json is missing).'};}
  if(!stat.isFile())return {ok:false,reason:'That folder\'s talby.json isn\'t a normal file.'};
  let data;try{data=JSON.parse(fs.readFileSync(file,'utf8'));}catch{return {ok:false,reason:'Talby couldn\'t read the data in that folder.'};}
  if(!data||typeof data!=='object'||Array.isArray(data))return {ok:false,reason:'Talby couldn\'t read the data in that folder.'};
  const chats=Array.isArray(data.chats)?data.chats.length:0;
  return {ok:true,path:path.resolve(dir),lastUsed:stat.mtime.toISOString(),chats,name:typeof data.profile?.name==='string'?data.profile.name.slice(0,40):null};
}

function readPointer(appData){
  const file=path.join(standardDir(appData),POINTER);
  let raw;try{raw=fs.readFileSync(file,'utf8');}catch{return {exists:false};}
  let target;try{target=JSON.parse(raw).path;}catch{return {exists:true,ok:false,reason:'Talby\'s note about where your data lives is damaged.'};}
  const found=inspect(target);
  return {exists:true,target,...found};
}

// Profiles Talby can find by itself, newest first, excluding the one in use.
function candidates({appData,current}){
  const dirs=[standardDir(appData),...OTHER_NAMES.map(n=>path.join(appData,n))];
  const seen=new Set(),out=[];
  for(const dir of dirs){
    const key=path.resolve(dir).toLowerCase();if(seen.has(key)||same(dir,current))continue;seen.add(key);
    const found=inspect(dir);if(found.ok)out.push(found);
  }
  return out.sort((a,b)=>b.lastUsed.localeCompare(a.lastUsed));
}

function backupName(version,now){return `talby-${now.toISOString().replace(/[:.]/g,'-')}-before-${String(version).replace(/[^0-9A-Za-z.-]/g,'_')}.json`;}

// Points Talby at `target` from the next start. Backs up its talby.json first.
function choose({appData,target,version,now=new Date()}){
  const found=inspect(target);if(!found.ok)throw new Error(found.reason);
  const backups=path.join(found.path,'backups');fs.mkdirSync(backups,{recursive:true});
  const backup=path.join(backups,backupName(version,now));
  fs.copyFileSync(path.join(found.path,'talby.json'),backup,fs.constants.COPYFILE_EXCL);
  const dir=standardDir(appData);fs.mkdirSync(dir,{recursive:true});
  const file=path.join(dir,POINTER);
  if(same(found.path,dir)){try{fs.rmSync(file,{force:true});}catch{}}
  else{fs.writeFileSync(file+'.tmp',JSON.stringify({path:found.path,chosenAt:now.toISOString(),version},null,2));fs.renameSync(file+'.tmp',file);}
  markOfferAnswered(appData,version,now);
  return {...found,backup};
}

function useStandard({appData,version,now=new Date()}){
  try{fs.rmSync(path.join(standardDir(appData),POINTER),{force:true});}catch{}
  markOfferAnswered(appData,version,now);
  return {path:standardDir(appData)};
}

function markOfferAnswered(appData,version,now=new Date()){
  const dir=standardDir(appData);fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,OFFER_DONE),JSON.stringify({answeredAt:now.toISOString(),version}));
}
function offerAnswered(appData){return fs.existsSync(path.join(standardDir(appData),OFFER_DONE));}

// Ask once, on the first start of the installed Talby, when there is data to choose between:
// the standard folder already held data before this install, or Talby found another profile.
// currentHadData must be measured before Talby writes its own talby.json on this start.
function shouldOffer({appData,current,installed,pointer,currentHadData}){
  if(!installed||pointer?.exists||offerAnswered(appData))return false;
  return currentHadData===true||candidates({appData,current}).length>0;
}

module.exports={inspect,readPointer,candidates,choose,useStandard,shouldOffer,markOfferAnswered,standardDir,POINTER,OFFER_DONE};
