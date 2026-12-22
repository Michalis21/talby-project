'use strict';
// Talby's natural voice (CAT-A361): Supertonic 3 on this PC, through audio/natural_voice.py.
// It is an optional 129 MB download. Until it is there, and whenever it fails, the Windows voices speak instead.
// A reply starts with its first short piece while the rest is still being made, so a long answer starts as fast as a
// short one. Short replies that were said before are kept and start at once. Nothing is sent anywhere or written to disk.
const {spawn}=require('node:child_process');

// The four voices offered, two female and two male. `id` is the voice's place in the model's voice file.
// The first is the one people hear when they ask for a natural voice: Finn, chosen by ear from the four (22 Dec 2026).
const VOICES=Object.freeze([
  Object.freeze({name:'Finn',id:7,gender:'male'}),Object.freeze({name:'Coral',id:2,gender:'female'}),
  Object.freeze({name:'Marina',id:3,gender:'female'}),Object.freeze({name:'Reef',id:8,gender:'male'}),
]);
const voiceNamed=name=>VOICES.find(v=>v.name===name)||null;
const FIRST_SOUND_MS=2500,IDLE_MS=10*60*1000,KEEP=40,KEEP_CHARS=60;

class NaturalVoice{
  // play(packet) hands one piece to the window that plays sound and resolves {started}; silence() stops it.
  constructor({python,script,model,ready,play,silence,spawnProcess=spawn,firstSoundMs=FIRST_SOUND_MS,idleMs=IDLE_MS}){
    Object.assign(this,{python,script,model,installed:ready,play,silence,spawnProcess,firstSoundMs,idleMs});
    this.child=null;this.loading=null;this.serial=0;this.active=null;this.kept=new Map();this.failures=0;this.idle=null;this.last=null;this.wanted=[];this.making=null;
  }
  // Three failed starts in a row: leave it to Windows until Talby restarts, instead of delaying every reply.
  usable(){return this.failures<3&&this.installed()===true;}
  voices(){return this.usable()?VOICES.map(v=>({name:v.name,lang:'en-US',gender:v.gender,natural:true,default:false})):[];}
  // Loads the voice ahead of time, for example while the person is still speaking. Safe to call as often as you like.
  warm(){
    if(!this.usable())return Promise.resolve(false);
    this.rest();
    if(this.loading)return this.loading;
    this.loading=new Promise(resolve=>{
      let child,buffer='',ready=false;
      const gone=()=>{if(this.child!==child&&child)return;this.child=null;this.loading=null;this.dropMaking();clearTimeout(this.idle);if(!ready)this.failures++;resolve(false);this.broken();};
      try{child=this.child=this.spawnProcess(this.python,['-u',this.script,'--model',this.model],{stdio:['pipe','pipe','ignore'],windowsHide:true,shell:false});}
      catch{this.child=null;child=null;gone();return;}
      child.stdin.on?.('error',()=>{});child.stdout.setEncoding?.('utf8');
      child.stdout.on('data',chunk=>{
        buffer+=chunk;if(buffer.length>32e6){child.kill();return;}
        const lines=buffer.split('\n');buffer=lines.pop();
        for(const line of lines){let packet;try{packet=JSON.parse(line);}catch{continue;}
          if(packet.event==='ready'){ready=true;this.failures=0;resolve(true);}else if(packet.id)this.receive(packet);}
      });
      child.once('error',gone);child.once('close',gone);
    });
    return this.loading;
  }
  rest(){clearTimeout(this.idle);this.idle=setTimeout(()=>{if(this.active)this.rest();else this.close();},this.idleMs);this.idle.unref?.();}
  // Resolves {started:true} once sound is really playing, or {started:false} when Windows should speak instead.
  // onBroken(rest) is called with the words still unsaid if the voice stops working halfway through a reply.
  async speak({text,voice,rate=1,volume=1,open=false,onBroken=()=>{}}){
    const who=voiceNamed(voice);text=String(text||'').trim();
    if(!who||!text||!this.usable())return {started:false};
    this.stop();
    const id=++this.serial,key=`${who.id}|${rate}|${text}`,at=performance.now();
    const job=this.active={id,key,text,volume,onBroken,said:0,pieces:[],settle:null,started:false,open,waiting:1,who:who.id,rate};
    const first=new Promise(resolve=>{job.settle=resolve;});
    this.setAside(open?null:key);
    if(!open&&this.making?.key===key)await new Promise(resolve=>{this.making.then=resolve;});
    if(this.active!==job){job.settle(false);return {started:false,replaced:true};}
    const kept=open?null:this.kept.get(key);
    if(kept){this.kept.delete(key);this.kept.set(key,kept);kept.forEach(p=>this.receive({...p,id}));this.receive({id,done:true,kept:true});this.warm();}
    else{
      this.warm().then(ok=>{if(this.active!==job)return;if(!ok||!this.child)job.settle(false);else this.send({id,text,voice:who.id,rate});});
    }
    const timer=setTimeout(()=>job.settle(false),this.firstSoundMs);
    const started=await first;clearTimeout(timer);
    if(started){job.started=true;this.last={at:Date.now(),ms:Math.round(performance.now()-at),text,voice};return {started:true,ms:this.last.ms};}
    const replaced=this.active!==job;
    if(!replaced){this.stop();}
    return {started:false,replaced};
  }
  // Short words Talby says often are made while nothing else is happening, so they start the moment they are needed.
  // One at a time, and only in silence. A guess (the reply to the sentence being spoken right now) goes first and
  // replaces the guess before it; a real reply never waits for a word nobody asked for.
  prepare(texts,{voice,rate=1,guess=false}){const who=voiceNamed(voice);if(!who)return;const add=texts.filter(t=>t.length<=KEEP_CHARS).map(text=>({text,voice:who.id,rate,guess,key:`${who.id}|${rate}|${text}`})).filter(w=>!this.kept.has(w.key)&&(this.making?.key!==w.key||this.making.dropped)),keys=new Set(add.map(w=>w.key));
    this.wanted=[...add,...this.wanted.filter(w=>!keys.has(w.key)&&!(guess&&w.guess))].slice(0,20);if(guess&&add.length)this.setAside(null);this.makeNext();}
  // Stops the word being made unless it is the one needed now. It is made later, except a guess that was wrong.
  setAside(key){const m=this.making;if(!m||m.key===key||m.dropped)return;m.dropped=true;this.send({cancel:m.id});if(!m.item.guess)this.wanted.push(m.item);}
  makeNext(){
    if(this.making||this.active&&!this.active.finished||!this.child||!this.wanted.length)return;
    const next=this.wanted.shift();this.making={id:++this.serial,key:next.key,item:next,pieces:[]};this.send({id:this.making.id,text:next.text,voice:next.voice,rate:next.rate});
  }
  dropMaking(){const lost=this.making;this.making=null;lost?.then?.();}
  keep(key,pieces){this.kept.set(key,pieces);if(this.kept.size>KEEP)this.kept.delete(this.kept.keys().next().value);}
  // The next words of a reply that was started with open:true. False when there is no such reply any more.
  append(text){
    const job=this.active;text=String(text||'').trim();if(!job?.open||job.finished||!this.child)return false;
    if(text){job.text+=' '+text;job.waiting++;this.send({id:job.id,text,voice:job.who,rate:job.rate});}
    return true;
  }
  end(){const job=this.active;if(!job?.open)return;job.open=false;if(!job.waiting)this.receive({id:job.id,done:true,ended:true});}
  send(packet){try{this.child?.stdin.write(JSON.stringify(packet)+'\n');}catch{}}
  receive(packet){
    if(this.making?.id===packet.id){
      if(packet.done||packet.failed){const made=this.making;this.making=null;if(packet.done&&!packet.cancelled&&made.pieces.length)this.keep(made.key,made.pieces);made.then?.();this.makeNext();}
      else if(typeof packet.pcm==='string'){const {index,rate,text,gap,pcm}=packet;this.making.pieces.push({index,rate,text,gap,pcm});}
      return;
    }
    const job=this.active;if(!job||packet.id!==job.id)return;
    if(packet.failed){this.broken();return;}
    if(packet.done){
      if(!packet.ended&&!packet.kept)job.waiting--;
      if(job.open||job.waiting>0&&!packet.kept){if(!job.pieces.length)job.settle(false);return;}
      this.play({id:job.id,last:true}).catch(()=>{});
      if(!job.pieces.length)job.settle(false);
      else if(!packet.kept&&!packet.cancelled&&!packet.ended&&job.text.length<=KEEP_CHARS&&job.pieces[0].index===0&&job.pieces.at(-1).index===job.pieces.length-1)this.keep(job.key,job.pieces);
      job.finished=true;this.makeNext();return;
    }
    if(typeof packet.pcm!=='string')return;
    const {index,rate,text,gap,pcm}=packet,piece={index,rate,text,gap,pcm};job.pieces.push(piece);job.said+=text.replace(/\s/g,'').length;
    this.play({...piece,id:job.id,volume:job.volume}).then(r=>{if(index===0||job.pieces[0]===piece)job.settle(r?.started===true);},()=>job.settle(false));
  }
  // The process went away. A reply that already started is finished by the Windows voice, from the first unsaid word.
  broken(){
    const job=this.active;if(!job||job.finished)return;
    if(!job.pieces.length){job.settle(false);return;}
    job.finished=true;let left=job.said,at=0;while(at<job.text.length&&left>0){if(/\S/.test(job.text[at]))left--;at++;}
    this.play({id:job.id,last:true}).catch(()=>{});
    const rest=job.text.slice(at).trim();if(rest)job.onBroken(rest);
  }
  stop(){
    const job=this.active;this.active=null;if(!job)return false;
    if(!job.finished)this.send({cancel:job.id});job.settle(false);
    this.silence();return true;
  }
  close(){clearTimeout(this.idle);const child=this.child;this.stop();this.child=null;this.loading=null;this.dropMaking();if(child){try{child.stdin.end();}catch{}try{child.kill();}catch{}}}
}
module.exports={NaturalVoice,VOICES,voiceNamed};
