'use strict';
const os=require('node:os');
const {EventEmitter}=require('node:events');const {spawn}=require('node:child_process');const {createInterface}=require('node:readline');
const {randomUUID}=require('node:crypto');const {validId}=require('./voice-inbox.cjs');
const {needsLanguageReview}=require('./speech-policy.cjs');
const {VoiceHealth}=require('./voice-health.cjs');
const startupSilenceMs=30000,heartbeatTimeoutMs=12000,warmupTimeoutMs=90000,controlTimeoutMs=10000;
class VoiceService extends EventEmitter {
  constructor({getConfig,prepareConfig=null,preparationTimeoutMs=120000,spawnProcess=spawn,retryDelays=[800,2000,5000,10000,30000],operationTimeoutMs=45000,captureTimeoutMs=75000}){
    super();this.getConfig=getConfig;this.spawnProcess=spawnProcess;this.retryDelays=retryDelays;this.enabled=false;this.blocked=false;this.child=null;this.attempts=0;this.lastPacket=0;this.retryTimer=null;
    this.watchdog=setInterval(()=>this.checkHealth(),4000);this.watchdog.unref();
    this.operationTimeoutMs=operationTimeoutMs;this.captureTimeoutMs=captureTimeoutMs;this.stage=null;this.stageStarted=0;this.microphoneReady=false;this.modelReady=false;this.capturePending=false;this.captureActive=false;this.seen=new Set();
    this.currentUtterance=null;this.expectedControl=null;this.standardFallback=false;this.workerResponsiveAt=null;this.inputTest=null;this.hints=[];
    this.prepareConfig=prepareConfig;this.preparationTimeoutMs=preparationTimeoutMs;this.preparation=null;this.preparationTimer=null;
    this.health=new VoiceHealth();this.on('update',event=>this.health.observe(event));
  }
  // The person's dictionary words, given to the recognizer as spelling hints. Sent over
  // stdin to the running worker and again to every new worker; never on the command line.
  setHints(words){
    this.hints=Array.isArray(words)?words.filter(w=>typeof w==='string'&&w.trim()&&w.length<=60).slice(0,200):[];
    this.#sendHints(this.child);
  }
  #sendHints(child){if(!child||child.stdin.destroyed)return;try{child.stdin.write(JSON.stringify({type:'hotwords',words:this.hints})+'\n');}catch{}}
  get running(){return !!this.child;}
  get ready(){return this.running&&this.microphoneReady&&this.modelReady;}
  diagnostics(){return {...this.health.snapshot(),enabled:this.enabled,running:this.running,ready:this.ready,stage:['capture','transcribing'].includes(this.stage)?this.stage:null,lastPacketAgeMs:Math.max(0,Math.min(86400000,Date.now()-(this.lastPacket||Date.now())))};}
  devices(){return new Promise((resolve,reject)=>{
    const config=this.getConfig();let child,finished=false,bytes=0,result=null;
    const finish=(error)=>{if(finished)return;finished=true;clearTimeout(timeout);if(error){child?.kill();reject(new Error('Microphones could not be listed. Check Windows microphone settings and try again.'));}else resolve(result);};
    const timeout=setTimeout(()=>finish(true),10000);timeout.unref?.();
    try{child=this.spawnProcess(config.python,['-u',config.script,'--devices'],{stdio:['ignore','pipe','pipe'],windowsHide:true,shell:false});}catch{finish(true);return;}
    const parts=[];child.stdout.on('data',chunk=>{if(finished)return;bytes+=chunk.length;if(bytes>1000000){finish(true);return;}parts.push(Buffer.from(chunk));});child.stderr.on('data',()=>{});
    child.once('error',()=>finish(true));child.once('close',code=>{
      try{const data=Buffer.concat(parts).toString('utf8').trim().split(/\r?\n/).map(line=>JSON.parse(line)).find(p=>p.type==='devices');
        if(code!==0||!Array.isArray(data?.devices)||data.devices.length>256)throw new Error();
        result=data.devices.map(d=>{if(!Number.isInteger(d.index)||d.index<0||d.index>4096||typeof d.name!=='string'||!d.name||d.name.length>300||!Number.isInteger(d.channels)||d.channels<1||d.channels>256)throw new Error();return {index:d.index,name:d.name,channels:d.channels};});finish(false);
      }catch{finish(true);}
    });
  });}
  testInput(device){
    if(typeof device!=='string'||!/^\d{0,4}$/.test(device))return Promise.reject(new Error('Choose an available microphone.'));
    if(this.inputTest)return Promise.reject(new Error('A microphone test is already running.'));
    const config=this.getConfig(),failure='The test could not open this microphone. Choose another input or check Windows microphone access.';
    return new Promise((resolve,reject)=>{
      let child,done=false,output='';
      const finish=(error,result)=>{
        if(done)return;
        done=true;clearTimeout(timeout);this.inputTest=null;
        if(error){child?.kill();reject(error);}else resolve(result);
      };
      const timeout=setTimeout(()=>finish(new Error('The microphone test took too long. Try another input.')),12000);
      timeout.unref?.();
      this.inputTest={cancel:()=>finish(new Error('Microphone test cancelled.'))};
      try{child=this.spawnProcess(config.python,['-u',config.script,'--test-input','--device',device],{stdio:['ignore','pipe','pipe'],windowsHide:true,shell:false});}
      catch{finish(new Error(failure));return;}
      child.stdout.setEncoding('utf8');
      child.stdout.on('data',data=>{
        if(done)return;
        output+=data;
        if(output.length>8192)finish(new Error(failure));
      });
      child.stderr.on('data',()=>{});
      child.once('error',()=>finish(new Error(failure)));
      child.once('close',code=>{
        if(done)return;
        try{
          const {type,level,peak,overflowed}=JSON.parse(output.trim());
          if(code!==0||type!=='input_test'||!Number.isFinite(level)||!Number.isFinite(peak)||level<0||peak<level||peak>1||typeof overflowed!=='boolean')throw new Error();
          const quality=overflowed?'interrupted':peak>=.98?'clipping':level<.004?'quiet':'signal';
          finish(null,{quality});
        }catch{finish(new Error(failure));}
      });
    });
  }
  // Mic doctor: every microphone listens to one sentence at once; returns each one's clarity.
  compareInputs({onListening}={}){
    if(this.inputTest)return Promise.reject(new Error('A microphone test is already running.'));
    const config=this.getConfig(),failure='I couldn’t compare the microphones. Check Windows microphone access and try again.';
    return new Promise((resolve,reject)=>{
      let child,done=false,buffer='';
      const finish=(error,result)=>{if(done)return;done=true;clearTimeout(timeout);this.inputTest=null;if(error){child?.kill();reject(error);}else resolve(result);};
      const timeout=setTimeout(()=>finish(new Error('Comparing the microphones took too long. Try again.')),15000);timeout.unref?.();
      this.inputTest={cancel:()=>finish(new Error('Microphone check cancelled.'))};
      try{child=this.spawnProcess(config.python,['-u',config.script,'--compare-inputs'],{stdio:['ignore','pipe','pipe'],windowsHide:true,shell:false});}catch{finish(new Error(failure));return;}
      child.stdout.setEncoding('utf8');
      child.stdout.on('data',data=>{
        if(done)return;buffer+=data;if(buffer.length>65536){finish(new Error(failure));return;}
        let line;while((line=buffer.indexOf('\n'))>=0){const text=buffer.slice(0,line).trim();buffer=buffer.slice(line+1);if(!text)continue;
          let packet;try{packet=JSON.parse(text);}catch{continue;}
          if(packet.type==='input_compare_listening'){try{onListening?.();}catch{}}
          if(packet.type==='input_compare'){
            const results=(Array.isArray(packet.results)?packet.results:[]).slice(0,4).filter(r=>Number.isInteger(r?.index)&&r.index>=0&&r.index<=4096&&typeof r.name==='string'&&Number.isFinite(r.snr_db)&&Number.isFinite(r.voice)&&Number.isFinite(r.room)).map(r=>({index:r.index,name:r.name.slice(0,120),snr_db:Math.max(-60,Math.min(120,r.snr_db)),voice:r.voice,room:r.room,clipped:r.clipped===true}));
            finish(null,{results,defaultIndex:Number.isInteger(packet.default)?packet.default:-1});}
        }
      });
      child.stderr.on('data',()=>{});
      child.once('error',()=>finish(new Error(failure)));
      child.once('close',()=>finish(new Error(failure)));
    });
  }
  // B6: the audio of a recent spoken request, from the worker's memory (last five, never on disk).
  replay(id=null){
    if(this.pendingReplay)return Promise.reject(new Error('Already playing back.'));
    if(!this.child||this.child.stdin?.destroyed)return Promise.resolve(null);
    return new Promise(resolve=>{
      const timer=setTimeout(()=>{if(this.pendingReplay===entry){this.pendingReplay=null;resolve(null);}},5000);timer.unref?.();
      const entry={chunks:[],bytes:0,resolve,timer};this.pendingReplay=entry;
      try{this.child.stdin.write(JSON.stringify({type:'replay',...(id?{id:String(id).slice(0,120)}:{})})+'\n');}catch{clearTimeout(timer);this.pendingReplay=null;resolve(null);}
    });
  }
  forgetReplays(){try{if(this.child&&!this.child.stdin?.destroyed)this.child.stdin.write(JSON.stringify({type:'forget-replays'})+'\n');}catch{}}
  cancelInputTest(){this.inputTest?.cancel();}
  enable(){if(!this.enabled||this.blocked)this.standardFallback=false;this.enabled=true;this.blocked=false;this.start();}
  disable(){this.cancelInputTest();this.enabled=false;this.standardFallback=false;this.preparation=null;clearTimeout(this.preparationTimer);this.preparationTimer=null;clearTimeout(this.retryTimer);this.retryTimer=null;const child=this.child;this.child=null;this.currentUtterance=null;this.expectedControl=null;this.capturePending=false;this.captureActive=false;this.stage=null;this.microphoneReady=false;this.modelReady=false;child?.kill();this.emit('update',{type:'status',state:'off',message:'Microphone is off'});}
  send(packet){
    if(packet.type==='followup'&&(!Number.isFinite(packet.seconds)||packet.seconds<3||packet.seconds>60))return false;
    if(['capture','followup'].includes(packet.type)){
      if(this.captureActive||this.capturePending)return true;
      if(!this.ready){if(this.enabled&&!this.blocked&&(this.running||this.preparation)){this.capturePending=true;return true;}return false;}
      this.captureActive=true;this.stage='capture';this.stageStarted=Date.now();
    }
    if(['cancel','pause','resume'].includes(packet.type)){this.capturePending=false;this.captureActive=false;this.stage=null;}
    if(['capture','followup','cancel','pause','resume'].includes(packet.type)){this.currentUtterance=null;this.expectedControl={type:packet.type,id:randomUUID(),sentAt:Date.now()};packet={...packet,request_id:this.expectedControl.id};}
    if(!this.child||this.child.stdin.destroyed){this.captureActive=false;return false;}try{this.child.stdin.write(JSON.stringify(packet)+'\n');return true;}catch{this.captureActive=false;return false;}
  }
  announceReady(){if(!this.ready)return;this.attempts=0;this.emit('update',{type:'status',state:'ready',message:'Listening locally for Hey Talby'});if(this.capturePending){this.capturePending=false;this.send({type:'capture'});}}
  start(){
    if(!this.enabled||this.blocked||this.child||this.preparation)return;clearTimeout(this.retryTimer);this.retryTimer=null;
    if(this.prepareConfig){
      const token={};this.preparation=token;
      this.emit('update',{type:'status',state:'starting',message:'Preparing your local speech model…'});
      const finish=error=>{
        if(this.preparation!==token)return;
        this.preparation=null;clearTimeout(this.preparationTimer);this.preparationTimer=null;
        if(!this.enabled)return;
        if(error){this.fail(typeof error.userMessage==='string'?error.userMessage:'Speech preparation could not finish. Try enabling voice again.',false);return;}
        this.startWorker();
      };
      this.preparationTimer=setTimeout(()=>finish(new Error('Preparation timeout')),this.preparationTimeoutMs);
      this.preparationTimer.unref?.();
      Promise.resolve().then(()=>this.prepareConfig()).then(()=>finish(),finish);
      return;
    }
    this.startWorker();
  }
  startWorker(){
    if(!this.enabled||this.blocked||this.child)return;
    const config=this.getConfig();this.currentUtterance=null;this.expectedControl=null;this.microphoneReady=false;this.modelReady=false;this.captureActive=false;this.stage=null;this.workerResponsiveAt=null;this.warmupStarted=Date.now();this.lastPacket=this.warmupStarted;
    this.emit('update',{type:'status',state:'starting',message:this.standardFallback?'Enhanced speech could not start. Preparing standard speech…':'Starting local voice engine…'});
    const args=['-u',config.script,'--language',config.language,'--preferred-languages',(config.speechLanguages||['en']).join(','),'--model-cache',config.modelCache,'--sensitivity',config.sensitivity||'balanced','--device',config.device||''];
    const enhanced=['qualityModel','qualityManifest','gpuRuntime','gpuManifest'];
    const usingEnhanced=!this.standardFallback&&enhanced.every(key=>typeof config[key]==='string'&&config[key].length>0&&config[key].length<2048);
    if(usingEnhanced){for(const [key,flag] of [['qualityModel','--quality-model'],['qualityManifest','--quality-manifest'],['gpuRuntime','--gpu-runtime'],['gpuManifest','--gpu-manifest']])args.push(flag,config[key]);}
    if(this.standardFallback)args.push('--inference-device','cpu');
    if(Number.isInteger(config.cpuThreads)&&config.cpuThreads!==4)args.push('--cpu-threads',String(config.cpuThreads));
    if(config.wakeWord===false)args.push('--no-wake');
    let child;try{child=this.spawnProcess(config.python,args,{stdio:['pipe','pipe','pipe'],windowsHide:true,shell:false});}catch{this.fail('Voice runtime unavailable. Run Setup Voice.',false);return;}
    // Hearing the person comes before a busy download or video in another app. It only matters in the moments speech is decoded.
    if(process.platform==='win32'&&Number.isInteger(child.pid))try{os.setPriority(child.pid,os.constants.priority.PRIORITY_ABOVE_NORMAL);}catch{/* normal priority works too */}
    this.child=child;child.stdin.on('error',()=>{});this.stderrTail='';child.stderr.on('data',chunk=>{if(this.child===child)this.stderrTail=(this.stderrTail+chunk.toString('utf8')).slice(-2000);});if(this.hints.length)this.#sendHints(child);
    const retryWithStandard=()=>{
      if(!usingEnhanced||this.modelReady||!this.enabled||this.child!==child)return false;
      this.standardFallback=true;this.child=null;
      child.kill();
      // A fresh process avoids carrying failed native GPU allocations or
      // loaded libraries into CPU startup. The queued capture stays pending.
      this.startWorker();
      return true;
    };
    const lines=createInterface({input:child.stdout});lines.on('line',line=>{
      if(this.child!==child)return;
      const invalid=()=>this.health.observe({type:'protocol-invalid'});
      if(line.length>65536){invalid();return;}let event;try{event=JSON.parse(line);}catch{invalid();return;}
      if(!event||typeof event!=='object'||Array.isArray(event)||typeof event.type!=='string'){invalid();return;}this.lastPacket=Date.now();
      if(this.workerResponsiveAt===null&&(event.type==='heartbeat'||event.type==='input'||event.type==='status'&&event.state==='ready'))this.workerResponsiveAt=this.lastPacket;
      if(event.type==='heartbeat')return;
      if(event.type==='replay-chunk'){const r=this.pendingReplay;if(r&&typeof event.data==='string'&&event.seq===r.chunks.length&&r.bytes+event.data.length<=1400000){r.chunks.push(event.data);r.bytes+=event.data.length;}return;}
      if(event.type==='replay'){const r=this.pendingReplay;if(!r)return;this.pendingReplay=null;clearTimeout(r.timer);
        if(event.found!==true||!r.chunks.length||event.chunks!==r.chunks.length){r.resolve(null);return;}
        const pcm=Buffer.concat(r.chunks.map(c=>Buffer.from(c,'base64')));const num=v=>Number.isFinite(v)?v:null;
        r.resolve({id:String(event.id||'').slice(0,120),pcm,rate:16000,seconds:pcm.length/32000,voice:num(event.voice),room:num(event.room),snrDb:num(event.snr_db),clipped:event.clipped===true});return;}
      if(event.type==='status'&&event.state==='ready'){this.microphoneReady=true;if(this.modelReady)this.announceReady();else this.emit('update',{type:'status',state:'starting',message:'Microphone connected. Preparing local speech recognition…'});return;}
      if(event.type==='model'&&event.ready===true){
        const wasReady=this.ready;this.modelReady=true;const info=event.inference;
        if(info&&['cpu','cuda'].includes(info.device)&&['int8','float16','int8_float16'].includes(info.compute_type)){
          const reportedReason=typeof info.quality_reason==='string'&&/^[a-z][a-z0-9-]{1,64}$/.test(info.quality_reason)?info.quality_reason:null;
          this.emit('update',{type:'inference',device:info.device,computeType:info.compute_type,quality:info.quality==='enhanced'&&info.device==='cuda'?'enhanced':'standard',reason:this.standardFallback?'enhanced-startup-failed':reportedReason,...(typeof info.standard_model_loaded==='boolean'?{standardModelResident:info.standard_model_loaded}:{})});
        }
        if(!wasReady)this.announceReady();return;
      }
      if(event.type==='error'){
        if(['model-memory','model-unavailable'].includes(event.code)&&retryWithStandard())return;
        this.fail(event.message,event.recoverable!==false,event.code);return;
      }
      if(event.type==='control-ack'){
        if(this.expectedControl&&!['capture','followup'].includes(this.expectedControl.type)&&event.request_id===this.expectedControl.id){this.expectedControl=null;this.currentUtterance=null;}return;
      }
      if(event.type==='capture-started'){
        if(!validId(event.id)||!['capture','followup'].includes(this.expectedControl?.type)||event.request_id!==this.expectedControl.id)return;
        this.expectedControl=null;this.currentUtterance=event.id;
      }
      if(event.type==='wake'){
        if(!this.ready||this.expectedControl||!validId(event.id)||this.seen.has(event.id))return;this.currentUtterance=event.id;
      }
      // Live words while speaking: display only, current capture only. They never reach command parsing.
      if(event.type==='partial'){const text=typeof event.text==='string'?event.text.replace(/\s+/g,' ').trim():'';if(text&&this.currentUtterance&&event.id===this.currentUtterance&&!this.expectedControl&&this.stage==='capture'){const shown=text.slice(-280),stable=Number.isSafeInteger(event.stable_chars)?Math.max(0,Math.min(shown.length,event.stable_chars-(text.length-shown.length))):0;this.emit('update',{type:'partial',id:event.id,text:shown,stable});}return;}
      // The pause before Talby acts (display only): "waiting" with the seconds left, or "speaking" again.
      if(event.type==='endpoint'){if(this.currentUtterance&&event.id===this.currentUtterance&&!this.expectedControl&&this.stage==='capture'&&['waiting','speaking'].includes(event.state)){const remaining=Number(event.remaining);this.emit('update',{type:'endpoint',id:event.id,state:event.state,...(event.state==='waiting'&&Number.isFinite(remaining)?{remaining:Math.max(0,Math.min(3,remaining))}:{})});}return;}
      if(['capture-resumed','processing','transcript','review','empty','capture-error'].includes(event.type)&&(!this.currentUtterance||event.id!==this.currentUtterance||this.expectedControl))return;
      if(event.type==='capture-resumed'&&(this.stage!=='transcribing'||event.reason!=='awaiting-command'))return;
      if(['transcript','review'].includes(event.type)){
        if(typeof event.text!=='string'||!event.text.trim()||event.text.length>8000||typeof event.id!=='string'||!/^[a-f0-9-]{36}:\d{1,12}$/.test(event.id)||this.seen.has(event.id))return;
        this.seen.add(event.id);if(this.seen.size>128)this.seen.delete(this.seen.values().next().value);
      }
      if(['capture-started','capture-resumed','wake'].includes(event.type)){this.captureActive=true;this.stage='capture';this.stageStarted=Date.now();}
      if(event.type==='processing'){this.captureActive=false;this.stage='transcribing';this.stageStarted=Date.now();}
      if(['transcript','review','empty','capture-error'].includes(event.type)){this.captureActive=false;this.stage=null;this.currentUtterance=null;}
      if(event.type==='transcript'&&needsLanguageReview(event,this.getConfig().speechLanguages))event={...event,type:'review',review_reason:'language-conflict'};
      this.emit('update',event);
    });
    child.once('error',()=>{if(this.child===child)this.fail('Voice runtime unavailable. Run Setup Voice.',false);});
    child.once('exit',()=>{
      if(this.child!==child)return;
      if(this.microphoneReady&&retryWithStandard())return;
      this.fail('Microphone connection interrupted.',true);
    });
  }
  fail(message,recoverable,code){const child=this.child;this.child=null;this.currentUtterance=null;this.expectedControl=null;this.stage=null;this.captureActive=false;this.capturePending=false;this.microphoneReady=false;this.modelReady=false;child?.kill();this.blocked=!recoverable;this.emit('update',{type:'error',message,recoverable,...(['model-memory','model-unavailable','microphone','permission','dependencies'].includes(code)?{code}:{})});if(recoverable&&this.enabled)this.reconnect();}
  reconnect(){if(!this.enabled||this.blocked||this.retryTimer)return;const delay=this.retryDelays[Math.min(this.attempts++,this.retryDelays.length-1)];this.emit('update',{type:'status',state:'reconnecting',message:`Reconnecting microphone in ${Math.max(1,Math.round(delay/1000))}s…`});this.retryTimer=setTimeout(()=>{this.retryTimer=null;this.start();},delay);this.retryTimer.unref?.();}
  checkHealth(now=Date.now()){
    if(!this.enabled||!this.child)return;
    if(!this.modelReady&&now-this.warmupStarted>warmupTimeoutMs){
      this.fail('The local speech model took too long to load. Enable voice again to retry.',false);
      return;
    }
    if(this.workerResponsiveAt===null){
      if(now-this.lastPacket>startupSilenceMs)this.fail('Local voice could not start. Reconnecting the microphone…',true);
      return;
    }
    if(this.expectedControl&&now-Math.max(this.expectedControl.sentAt,this.workerResponsiveAt)>controlTimeoutMs){
      this.fail('Microphone control took too long. Reconnecting local voice…',true);
      return;
    }
    if(this.stage&&now-this.stageStarted>(this.stage==='transcribing'?this.operationTimeoutMs:this.captureTimeoutMs))this.fail('Speech input took too long. The local voice engine is reconnecting; please try again.',true);
    else if(now-this.lastPacket>heartbeatTimeoutMs)this.fail('The voice engine stopped responding.',true);
  }
  dispose(){this.disable();clearInterval(this.watchdog);}
}
module.exports={VoiceService};
