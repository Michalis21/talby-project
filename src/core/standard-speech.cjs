'use strict';
// Standard local speech model (faster-whisper-small). worker.py needs it in
// --model-cache before it can transcribe offline. When it is missing, this
// runs audio/install_model.py, which downloads each file from a pinned
// revision and checks its size and SHA-256 before moving it into place.
// RC46 let faster-whisper fetch an unpinned "small" model on first start; this
// replaces that with the verified download, triggered by turning voice on.
const fs=require('node:fs');
const path=require('node:path');
const {spawn}=require('node:child_process');

const FAILURE='The speech model could not be downloaded and verified. Check your internet connection and turn voice on again.';
// One plain sentence per failure the installer reports (install_model.py classify()).
function failureMessage(code,{percent=0,totalMB=0}={}){
  if(code==='network')return percent>0
    ?`The speech model download paused at ${percent}% because the internet connection dropped. Turn voice on again to continue from there.`
    :'Talby couldn\'t reach the speech model download. Check your internet connection and turn voice on again.';
  if(code==='disk')return `There isn't enough free disk space for the speech model (about ${totalMB} MB). Free some space, then turn voice on again.`;
  if(code==='checksum')return 'The speech model download arrived damaged, so Talby deleted it. Turn voice on again to download it fresh.';
  return FAILURE;
}

// The same for the natural voice (CAT-A361): it is optional, and the Windows voices keep working without it.
function voiceFailureMessage(code,{percent=0,totalMB=0}={}){
  const again='Say “use a natural voice” to ';
  if(code==='network')return percent>0?`The voice download paused at ${percent}% because the internet connection dropped. ${again}continue from there.`:`Talby couldn’t reach the voice download. Check your internet connection. ${again}try again.`;
  if(code==='disk')return `There isn’t enough free disk space for the natural voice (about ${totalMB} MB while it installs). Free some space first.`;
  return `The voice download didn’t pass its check, so Talby deleted it. ${again}download it fresh.`;
}

function loadManifest(file){
  const manifest=JSON.parse(fs.readFileSync(file,'utf8'));
  if(manifest.schema!==1||!Array.isArray(manifest.files)||!manifest.files.length)throw new Error('Unsupported speech model manifest.');
  return manifest;
}

class StandardSpeech{
  constructor({python,script,manifest,destination,model=null,spawnProcess=spawn,onProgress=()=>{},onRetry=()=>{},retryDelays=[3000,15000],sleep=ms=>new Promise(r=>setTimeout(r,ms).unref?.()),describe=failureMessage}){
    this.describe=describe;
    this.python=python;this.script=script;this.model=model;this.destination=destination;this.spawnProcess=spawnProcess;this.onProgress=onProgress;this.onRetry=onRetry;this.retryDelays=retryDelays;this.sleep=sleep;this.cancelled=false;
    this.manifest=loadManifest(manifest);this.pending=null;this.child=null;
  }
  get downloadBytes(){return this.manifest.archive?.bytes??this.manifest.files.reduce((sum,f)=>sum+f.bytes,0);}
  // Space needed at the worst moment: an archive and its unpacked files exist side by side for a few seconds.
  get diskBytes(){return this.manifest.files.reduce((sum,f)=>sum+f.bytes,this.manifest.archive?.bytes??0);}
  // Cheap presence check: every pinned file exists as a regular file with its
  // pinned size (or the size of the original it can fall back to). The installer itself checks the digests when it writes them.
  ready(){
    try{return this.manifest.files.every(item=>{const info=fs.lstatSync(path.join(this.destination,item.file));return info.isFile()&&(info.size===item.bytes||info.size===item.original?.bytes);});}
    catch{return false;}
  }
  status(){return {ready:this.ready(),installing:Boolean(this.pending),model:this.manifest.model,downloadBytes:this.downloadBytes};}
  cancel(){this.cancelled=true;if(this.child){try{this.child.kill();}catch{}}}
  // Network drops retry on their own (the installer resumes where it stopped). Disk and
  // checksum problems don't, because trying again right away can't fix them.
  ensure(){
    if(this.ready())return Promise.resolve({installed:true,downloaded:[]});
    if(this.pending)return this.pending;
    this.cancelled=false;
    const run=async()=>{
      for(let attempt=0;;attempt++){
        try{return await this.attempt();}
        catch(error){
          const delay=this.retryDelays[attempt];
          if(error.code!=='network'||delay===undefined||this.cancelled)throw error;
          this.onRetry({attempt:attempt+1,delayMs:delay,percent:error.percent||0});
          await this.sleep(delay);
          if(this.cancelled)throw error;
        }
      }
    };
    this.pending=run().finally(()=>{this.pending=null;});
    return this.pending;
  }
  attempt(){
    let total=this.downloadBytes;const done=new Map(),sizes=new Map(this.manifest.files.map(f=>[f.file,f.bytes]));let lastPercent=0;
    return new Promise((resolve,reject)=>{
      let child,buffer='',result=null,settled=false;
      const finish=(error,value)=>{if(settled)return;settled=true;this.child=null;error?reject(error):resolve(value);};
      const failed=code=>{const message=this.describe(code,{percent:lastPercent,totalMB:Math.round(this.diskBytes/1e6)});return Object.assign(new Error(message),{code:code||'other',percent:lastPercent,userMessage:message});};
      try{
        fs.mkdirSync(this.destination,{recursive:true});
        child=this.spawnProcess(this.python,['-u',this.script,...(this.model?['--model',this.model]:[]),'--destination',this.destination,'--progress'],{stdio:['ignore','pipe','pipe'],windowsHide:true,shell:false});
      }catch{finish(failed('other'));return;}
      this.child=child;
      child.stdout.setEncoding?.('utf8');
      child.stdout.on('data',chunk=>{
        buffer+=chunk;if(buffer.length>1000000){child.kill?.();finish(failed('other'));return;}
        let line;
        while((line=buffer.indexOf('\n'))>=0){
          const text=buffer.slice(0,line).trim();buffer=buffer.slice(line+1);
          if(!text)continue;
          let packet;try{packet=JSON.parse(text);}catch{continue;}
          if(packet.event==='progress'&&typeof packet.file==='string'&&Number.isFinite(packet.received)){
            // The installer may have fallen back to a bigger original: the total follows the file it is really getting.
            if(packet.total&&sizes.has(packet.file)){total+=packet.total-sizes.get(packet.file);sizes.set(packet.file,packet.total);}
            done.set(packet.file,Math.min(packet.received,packet.total||packet.received));
            const received=[...done.values()].reduce((a,b)=>a+b,0);
            lastPercent=Math.min(100,Math.floor(received*100/total));
            this.onProgress({received,total,percent:lastPercent});
          }else if(typeof packet.installed==='boolean')result=packet;
        }
      });
      child.stderr?.on('data',()=>{});
      child.once('error',()=>finish(failed('other')));
      child.once('close',code=>{
        if(code===0&&result?.installed===true&&this.ready())finish(null,{installed:true,downloaded:Array.isArray(result.downloaded)?result.downloaded:[]});
        else finish(failed(typeof result?.code==='string'?result.code:'other'));
      });
    });
  }
}

// Two versions of the same model. The English-only one understood 184 of 210 requests spoken in 15 accents where the
// multilingual one understood 162, at the same speed (Windows, 22 Dec 2026), so it is used when English is the only
// language spoken. The other one stays for everybody else, and for a PC that already has it until the better one is there.
class SpeechModels{
  constructor({language,standard,english}){this.language=language;this.standard=standard;this.english=english;}
  get current(){return this.language()==='en'&&(this.english.ready()||!this.standard.ready())?this.english:this.standard;}
  get destination(){return this.current.destination;}
  get downloadBytes(){return this.current.downloadBytes;}
  ready(){return this.current.ready();}
  status(){return this.current.status();}
  ensure(){return this.current.ensure();}
  get onProgress(){return this.current.onProgress;}
  set onProgress(report){this.english.onProgress=this.standard.onProgress=report;}
  cancel(){this.english.cancel();this.standard.cancel();}
  // True while voice already works and the English model is only an improvement: its download stays in the background.
  get improving(){return this.language()==='en'&&!this.english.ready()&&this.standard.ready();}
  // Resolves true when there is a better model to switch to.
  async improve(){if(!this.improving)return false;await this.english.ensure();return this.current===this.english;}
}

module.exports={StandardSpeech,SpeechModels,FAILURE,failureMessage,voiceFailureMessage};
