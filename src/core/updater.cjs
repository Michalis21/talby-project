'use strict';
// Automatic updates for the installed (NSIS) build.
//
// Safety model, in order:
//  1. Off unless Talby is the installed build (never the portable exe or a dev run) AND
//     src/release-config.json names an https feed AND an Ed25519 public key. Both are owner
//     decisions, so a fresh checkout can never update itself from anywhere.
//  2. The feed's latest.json must carry a valid Ed25519 signature from the owner's offline key
//     over the exact fields Talby uses (version, file, size, sha512, releaseDate). A hacked web
//     host cannot make Talby run a different installer.
//  3. Only a strictly newer version is accepted, never a downgrade or a re-install.
//  4. The installer is downloaded next to the feed (same origin, plain file name), size-capped,
//     and checked against the signed size and SHA-512 before it is kept, and again right before
//     it runs.
//  5. It installs when the person quits Talby (or presses "Restart and update"), silently, into
//     the folder Talby is already installed in. Nothing is deleted except Talby's own leftover
//     downloads in its own updates folder.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {EventEmitter}=require('node:events');
const {spawn}=require('node:child_process');

const MAX_MANIFEST=64*1024;
const MAX_INSTALLER=2*1024**3;
const FILE_RE=/^[A-Za-z0-9][A-Za-z0-9._-]{0,150}\.exe$/;
const VERSION_RE=/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const OWN_MARK='.talby-updates';

// Fixed field order: the release script signs exactly this string.
function signedPayload(m){return JSON.stringify({schema:m.schema,version:m.version,file:m.file,size:m.size,sha512:m.sha512,releaseDate:m.releaseDate});}

function parseVersion(v){
  const m=String(v).match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/);if(!m)return null;
  return {core:[+m[1],+m[2],+m[3]],pre:m[4]?m[4].split('.'):[]};
}
// Semantic version precedence (semver.org §11). Returns -1, 0 or 1.
function compareVersions(a,b){
  const x=parseVersion(a),y=parseVersion(b);if(!x||!y)throw new Error('Unreadable version.');
  for(let i=0;i<3;i++)if(x.core[i]!==y.core[i])return x.core[i]<y.core[i]?-1:1;
  if(!x.pre.length||!y.pre.length)return x.pre.length===y.pre.length?0:(x.pre.length?-1:1);
  for(let i=0;i<Math.max(x.pre.length,y.pre.length);i++){
    const p=x.pre[i],q=y.pre[i];if(p===undefined)return -1;if(q===undefined)return 1;if(p===q)continue;
    const pn=/^\d+$/.test(p),qn=/^\d+$/.test(q);
    if(pn&&qn)return Number(p)<Number(q)?-1:1;if(pn)return -1;if(qn)return 1;return p<q?-1:1;
  }
  return 0;
}

function publicKeyFrom(value){
  if(typeof value!=='string'||!value.trim())return null;
  const text=value.trim();
  if(text.includes('BEGIN PUBLIC KEY'))return crypto.createPublicKey(text);
  const raw=Buffer.from(text,'base64');
  if(raw.length!==32)throw new Error('The update public key must be a 32-byte Ed25519 key in base64.');
  // SPKI prefix for Ed25519 (RFC 8410).
  return crypto.createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),raw]),format:'der',type:'spki'});
}

function feedBase(url){
  if(typeof url!=='string'||!url)return null;
  let u;try{u=new URL(url);}catch{throw new Error('The update address is not a valid web address.');}
  if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw new Error('The update address must be a plain https address.');
  if(!u.pathname.endsWith('/'))u.pathname+='/';
  return u;
}

function validateManifest(m,{publicKey,currentVersion,base}){
  if(!m||typeof m!=='object'||m.schema!==1)throw new Error('The update information is not in a format Talby knows.');
  if(typeof m.version!=='string'||!VERSION_RE.test(m.version))throw new Error('The update information has no readable version.');
  if(typeof m.file!=='string'||!FILE_RE.test(m.file))throw new Error('The update file name is not allowed.');
  if(!Number.isSafeInteger(m.size)||m.size<1024*1024||m.size>MAX_INSTALLER)throw new Error('The update size is not believable.');
  if(typeof m.sha512!=='string'||Buffer.from(m.sha512,'base64').length!==64)throw new Error('The update checksum is missing.');
  if(typeof m.releaseDate!=='string'||!Number.isFinite(Date.parse(m.releaseDate)))throw new Error('The update has no release date.');
  if(typeof m.signature!=='string')throw new Error('The update is not signed.');
  const ok=crypto.verify(null,Buffer.from(signedPayload(m)),publicKey,Buffer.from(m.signature,'base64'));
  if(!ok)throw new Error('The update signature does not match Talby\'s key, so it was ignored.');
  const url=new URL(m.file,base);
  if(url.origin!==base.origin)throw new Error('The update file is on a different site.');
  return {version:m.version,file:m.file,size:m.size,sha512:m.sha512,releaseDate:m.releaseDate,url:url.href,newer:compareVersions(m.version,currentVersion)>0};
}

async function hashFile(file){
  const hash=crypto.createHash('sha512');let size=0;
  for await(const chunk of fs.createReadStream(file)){hash.update(chunk);size+=chunk.length;}
  return {sha512:hash.digest('base64'),size};
}

class Updater extends EventEmitter{
  constructor({config={},currentVersion,dir,installed,fetchImpl=globalThis.fetch,spawnImpl=spawn,now=()=>Date.now(),timeoutMs=20000}){
    super();
    this.currentVersion=currentVersion;this.dir=dir;this.installed=installed===true;this.fetch=fetchImpl;this.spawn=spawnImpl;this.now=now;this.timeoutMs=timeoutMs;
    this.state='idle';this.error=null;this.available=null;this.ready=null;this.progress=null;this.lastCheck=null;this.busy=null;
    const updates=config.updates||{};
    this.checkHours=Number.isFinite(updates.checkHours)&&updates.checkHours>=1?updates.checkHours:6;
    try{this.base=feedBase(updates.feedUrl);this.publicKey=publicKeyFrom(updates.publicKey);this.configError=null;}
    catch(error){this.base=null;this.publicKey=null;this.configError=error.message;}
  }
  get configured(){return !!(this.base&&this.publicKey);}
  get enabled(){return this.installed&&this.configured;}
  // Why updates are off, in words for the About dialog. null when they're on.
  get offReason(){
    if(!this.installed)return 'This copy of Talby updates by downloading a new version. Automatic updates work in the installed version.';
    if(this.configError)return `Automatic updates are off: ${this.configError}`;
    if(!this.configured)return 'Talby can’t update itself yet. Get new versions from the page you downloaded it from.';
    return null;
  }
  preferencesFile(){return path.join(this.dir,'preferences.json');}
  get auto(){if(this._auto===undefined){try{this._auto=JSON.parse(fs.readFileSync(this.preferencesFile(),'utf8')).auto!==false;}catch{this._auto=true;}}return this._auto;}
  setAuto(value){this.ensureDir();fs.writeFileSync(this.preferencesFile(),JSON.stringify({auto:value===true}));this._auto=value===true;this.emit('change');return this.status();}
  ensureDir(){fs.mkdirSync(this.dir,{recursive:true});const mark=path.join(this.dir,OWN_MARK);if(!fs.existsSync(mark))fs.writeFileSync(mark,'Talby update downloads. Safe to delete when Talby is closed.\n');}
  status(){
    return {enabled:this.enabled,auto:this.auto,offReason:this.offReason,state:this.state,currentVersion:this.currentVersion,
      available:this.available?{version:this.available.version,releaseDate:this.available.releaseDate,size:this.available.size}:null,
      ready:this.ready?{version:this.ready.version}:null,progress:this.progress,lastCheck:this.lastCheck,error:this.error};
  }
  set(state,extra={}){Object.assign(this,{state},extra);this.emit('change');}
  async request(url,{signal}){
    const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),this.timeoutMs);
    const onAbort=()=>ctl.abort();signal?.addEventListener('abort',onAbort,{once:true});
    try{
      const res=await this.fetch(url,{signal:ctl.signal,headers:{'Cache-Control':'no-cache'}});
      if(!res.ok)throw new Error(`The update service answered ${res.status}.`);
      return res;
    }finally{clearTimeout(timer);signal?.removeEventListener('abort',onAbort);}
  }
  async check({signal,download=this.auto}={}){
    if(!this.enabled)return this.status();
    if(this.busy)return this.busy;
    this.busy=(async()=>{
      try{
        this.set('checking',{error:null});
        const res=await this.request(new URL('latest.json',this.base).href,{signal});
        const text=await res.text();
        if(text.length>MAX_MANIFEST)throw new Error('The update information is too large.');
        let manifest;try{manifest=JSON.parse(text);}catch{throw new Error('The update information could not be read.');}
        const info=validateManifest(manifest,{publicKey:this.publicKey,currentVersion:this.currentVersion,base:this.base});
        this.lastCheck=new Date(this.now()).toISOString();
        if(!info.newer){this.set('current',{available:null});return this.status();}
        this.available=info;
        if(this.ready?.version===info.version){this.set('ready');return this.status();}
        this.set('available');
        if(download)await this.download({signal});
        return this.status();
      }catch(error){this.set('error',{error:error.message});return this.status();}
      finally{this.busy=null;}
    })();
    return this.busy;
  }
  async download({signal}={}){
    const info=this.available;if(!info)throw new Error('There is no update to download.');
    this.ensureDir();
    const final=path.join(this.dir,info.file),partial=final+'.partial';
    if(fs.existsSync(final)){const have=await hashFile(final);if(have.size===info.size&&have.sha512===info.sha512){this.set('ready',{ready:{...info,path:final},progress:null});this.cleanup(final);return this.status();}}
    this.set('downloading',{progress:{received:0,total:info.size,percent:0}});
    const res=await this.request(info.url,{signal});
    const declared=Number(res.headers?.get?.('content-length'));
    if(Number.isFinite(declared)&&declared>0&&declared!==info.size)throw new Error('The update file is not the size Talby expected.');
    const hash=crypto.createHash('sha512');let received=0,lastEmit=0;
    const out=fs.createWriteStream(partial,{flags:'w'});
    try{
      for await(const chunk of res.body){
        received+=chunk.length;
        if(received>info.size)throw new Error('The update file is larger than Talby expected.');
        hash.update(chunk);
        if(!out.write(chunk))await new Promise(r=>out.once('drain',r));
        const percent=Math.floor(received*100/info.size);
        if(percent!==lastEmit){lastEmit=percent;this.progress={received,total:info.size,percent};this.emit('change');}
      }
      await new Promise((resolve,reject)=>out.end(error=>error?reject(error):resolve()));
    }catch(error){out.destroy();try{fs.unlinkSync(partial);}catch{}throw error;}
    if(received!==info.size||hash.digest('base64')!==info.sha512){try{fs.unlinkSync(partial);}catch{}throw new Error('The downloaded update did not match its checksum, so Talby deleted it.');}
    fs.renameSync(partial,final);
    this.set('ready',{ready:{...info,path:final},progress:null});
    this.cleanup(final);
    return this.status();
  }
  // Removes only Talby's own older downloads inside its own updates folder.
  cleanup(keep){
    try{
      if(!fs.existsSync(path.join(this.dir,OWN_MARK)))return;
      for(const name of fs.readdirSync(this.dir)){
        const file=path.join(this.dir,name);if(file===keep)continue;
        if(!/\.exe(\.partial)?$/.test(name)||!FILE_RE.test(name.replace(/\.partial$/,'')))continue;
        const info=fs.lstatSync(file);if(info.isFile())fs.unlinkSync(file);
      }
    }catch{}
  }
  // Starts the verified installer. NSIS from electron-builder: /S silent, --updated keeps it an
  // update of the existing install folder, --force-run starts Talby again afterwards.
  async install({restart=false}={}){
    const ready=this.ready;if(!this.enabled||!ready)throw new Error('No update is ready to install.');
    const have=await hashFile(ready.path);
    if(have.size!==ready.size||have.sha512!==ready.sha512){this.set('error',{ready:null,error:'The downloaded update changed on disk, so Talby will not run it.'});throw new Error(this.error);}
    const args=['/S','--updated'];if(restart)args.push('--force-run');
    const child=this.spawn(ready.path,args,{detached:true,stdio:'ignore',windowsHide:true,shell:false});
    child.unref?.();
    this.set('installing');
    return {started:true,version:ready.version};
  }
  schedule({initialDelayMs=60000}={}){
    if(!this.enabled||this.timer)return;
    const tick=()=>{this.check().catch(()=>{});};
    this.timer=setTimeout(()=>{tick();this.timer=setInterval(tick,this.checkHours*3600*1000);this.timer.unref?.();},initialDelayMs);
    this.timer.unref?.();
  }
  dispose(){clearTimeout(this.timer);clearInterval(this.timer);this.timer=null;}
}

module.exports={Updater,compareVersions,validateManifest,signedPayload,publicKeyFrom,feedBase,hashFile,FILE_RE};
