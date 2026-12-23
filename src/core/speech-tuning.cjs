'use strict';
// Talby tunes its hearing to this PC (CAT-A396). How many processor threads understand speech fastest differs from one
// processor to the next, so Talby measures it once, while nobody is at the PC, and uses the answer from the next start.
// It stops at once when somebody speaks or asks for something, and keeps the usual number unless another is clearly faster.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto'),{spawn}=require('node:child_process');
const USUAL=4,CLEARLY=.92,MOST_TRIES=3,LIMIT_MS=120000;
// One core is always left for the rest of the PC.
function choices(cores){
  const fits=[6,8].filter(n=>n<cores);
  return fits.length?[USUAL,...fits]:cores>5?[USUAL,5]:null;
}
function best(times){
  const usual=times.find(t=>t.threads===USUAL);if(!usual)return null;
  const fastest=times.reduce((a,b)=>b.seconds<a.seconds?b:a);
  return fastest.seconds<=usual.seconds*CLEARLY?fastest.threads:USUAL;
}
const sane=t=>t&&Number.isInteger(t.threads)&&t.threads>=1&&t.threads<=16&&Number.isFinite(t.seconds)&&t.seconds>0&&t.seconds<60;
class SpeechTuning{
  // model() is the folder of the speech model in use; cpus is os.cpus().
  constructor({file,python,script,model,cpus,spawnProcess=spawn,limitMs=LIMIT_MS}){
    Object.assign(this,{file,python,script,model,cpus,spawnProcess,limitMs});this.child=null;this.saved=null;
    try{const v=JSON.parse(fs.readFileSync(file,'utf8'));if(v&&typeof v==='object'&&typeof v.pc==='string')this.saved=v;}catch{}
  }
  // Another processor or another speech model is measured again.
  pc(){
    let size=0;try{size=fs.statSync(path.join(this.model(),'model.bin')).size;}catch{return null;}
    return createHash('sha256').update([this.cpus[0]?.model,this.cpus.length,size].join('|')).digest('hex').slice(0,24);
  }
  mine(){const pc=this.pc();return pc&&this.saved?.pc===pc?this.saved:null;}
  threads(){const n=this.mine()?.threads;return Number.isInteger(n)&&(choices(this.cpus.length)||[]).includes(n)?n:USUAL;}
  due(){
    if(this.child||!choices(this.cpus.length)||!this.pc())return false;
    const mine=this.mine();return !mine||!mine.threads&&(mine.tries||0)<MOST_TRIES;
  }
  save(value){
    this.saved=value;
    try{fs.writeFileSync(this.file+'.tmp',JSON.stringify(value),{mode:0o600});fs.renameSync(this.file+'.tmp',this.file);}catch{/* measured again another time */}
  }
  // Resolves the number that will be used from now on, or null when it was stopped or failed.
  run(){
    if(!this.due())return Promise.resolve(null);
    const pc=this.pc(),tries=(this.mine()?.tries||0)+1,wanted=choices(this.cpus.length);
    return new Promise(resolve=>{
      let child,buffer='',done=false;const times=[];
      const end=result=>{if(done)return;done=true;clearTimeout(timer);if(this.child===child)this.child=null;resolve(result);};
      const timer=setTimeout(()=>{child?.kill();this.save({pc,tries});end(null);},this.limitMs);
      try{child=this.child=this.spawnProcess(this.python,['-u',this.script,this.model(),'--threads',wanted.join(',')],{stdio:['ignore','pipe','ignore'],windowsHide:true,shell:false});}
      catch{this.save({pc,tries});end(null);return;}
      child.stdout.setEncoding?.('utf8');child.stdout.on('data',chunk=>{
        buffer=(buffer+chunk).slice(-4000);const lines=buffer.split('\n');buffer=lines.pop();
        for(const line of lines)try{const t=JSON.parse(line);if(sane(t))times.push({threads:t.threads,seconds:t.seconds});}catch{}
      });
      child.once('error',()=>{if(!done)this.save({pc,tries});end(null);});
      child.once('close',()=>{
        if(done)return;if(child.stopped){end(null);return;}
        const threads=times.length===wanted.length?best(times):null;
        this.save(threads?{pc,threads,times,at:Date.now()}:{pc,tries});end(threads);
      });
    });
  }
  // Somebody is here: their request comes first. This doesn't count as a try.
  stop(){const child=this.child;if(!child)return false;child.stopped=true;this.child=null;try{child.kill();}catch{}return true;}
  report(){const mine=this.mine();return {threads:this.threads(),measured:!!mine?.threads,...(mine?.times?{times:mine.times}:{})};}
}
module.exports={SpeechTuning,choices,best,USUAL};
