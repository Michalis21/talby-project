'use strict';
// Understands a local action said in other words (CAT-A636). The exact rules always go first; only a
// sentence they did not understand is compared, on this PC, with many ways of saying each action.
// Sure and harmless: it runs. Likely: Talby asks "Did you mean …?". Otherwise it stays a question for the AI.
const {spawn}=require('node:child_process');
const library=require('./meaning-library.json');

// Measured on tests/fixtures/odd-phrasings.json; see docs/engine/MEANING.md before changing.
const ACT=0.62,LEAD=0.06,ASK=0.5,CAREFUL=0.8,NEAR=0.35;
// Losing a window or walking away locked is worth one question.
const CAREFUL_COMMANDS=new Set(['close this window','close the tab','close notepad','lock the computer']);
// Sentences that talk about something, or say not to, are never commands.
const GUARD=/\b(?:don'?t|do not|never|should i|shouldn'?t|didn'?t|isn'?t it|the history of|a joke|about)\b|^(?:please )?(?:why|how (?:do|does|can|to)|what (?:is|are) (?:a|an|the (?:meaning|difference))|who|explain|write|tell me (?:a|about)|is |i (?:was|love|hate)\b|she |he |they |we need|(?:can|could) you (?:explain|tell me (?:how|why|what (?:a|an)\b)))|\bhear you\b/;
// The embedding sees "too quiet" and "quieter" as neighbours; these words settle which way.
const WAYS=[[/\btoo (?:low|quiet|soft)\b|can'?t hear|barely hear/,'turn the volume up','turn the volume down'],
  [/\btoo (?:loud|high|noisy)\b/,'turn the volume down','turn the volume up'],
  [/\btoo (?:small|tiny)\b/,'zoom in','zoom out'],
  [/\btoo (?:big|large|huge)\b/,'zoom out','zoom in']];
const tidy=text=>String(text||'').toLowerCase().replace(/[’‘]/g,"'").replace(/[.!?,;]+/g,' ').replace(/\s+/g,' ').trim().replace(/^(?:hey |ok |okay )?talby /,'').replace(/^(?:um+ |uh+ )+/,'');
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');

// What to compare: null when the sentence is not the kind that can be a command.
function candidate(text,{apps=[]}={}){
  if(directedWorkflow(text))return null;
  let said=tidy(text);
  const words=said.split(' ').length;
  if(said.length<4||words<2||words>14||/[/\\@:]/.test(said)||GUARD.test(said))return null;
  // Any installed app stands where the examples say "notepad", and is put back afterwards.
  let app=null;
  if(!/\bnotepad\b/.test(said))for(const name of [...apps].filter(n=>typeof n==='string'&&n.length>2).sort((a,b)=>b.length-a.length)){
    const re=new RegExp(`\\b${escape(name.toLowerCase())}\\b`);
    if(re.test(said)){app=name;said=said.replace(re,'notepad');break;}
  }
  const number=/\b(\d{1,3})\b/.exec(said)?.[1]||null;
  return {said,app,number};
}

// scores: [{command, score}] for every example; command is null for ordinary chat.
function decide(found,scores){
  const best=new Map();
  for(const {command,score} of scores)if(!(best.get(command)>=score))best.set(command,score);
  const way=WAYS.find(([re])=>re.test(found.said));
  if(way)best.delete(way[2]);
  const ranked=[...best].sort((a,b)=>b[1]-a[1]);
  const [command,score]=ranked[0]||[];
  if(!command||score<NEAR)return null;
  const lead=score-(ranked[1]?.[1]??0);
  let act=score>=(CAREFUL_COMMANDS.has(command)?CAREFUL:ACT)&&lead>=LEAD,said=command;
  if(/ notepad$/.test(command)){
    if(found.app)said=command.replace(/notepad$/,found.app);
    else if(!/\bnotepad\b/.test(found.said))act=false;
  }else if(found.app)return null;
  if(/^set a timer/.test(command)){
    if(!found.number)return null;
    said=`set a timer for ${found.number} minute${found.number==='1'?'':'s'}`;
  }
  // Too far to ask about, near enough that saying it again another way explains it.
  if(score<ASK)return {command:said,act:false,near:true,score};
  return {command:said,act,score};
}

// The sentence that was not understood, then the same action said in a way that was: remember the first one.
const WAIT=45000;
const plan=intent=>JSON.stringify(intent,(key,value)=>['message','result','until','clarification'].includes(key)?undefined:value);
function explains(missed,intent,{interpret,now=Date.now()}){
  if(!missed||now-missed.at>WAIT||!intent||['ai','blocked','clarify'].includes(intent.type))return false;
  return plan(interpret(missed.command,{messages:[]}))===plan(intent);
}

function examples(){
  const list=[];
  for(const [command,said] of Object.entries(library.lib))for(const text of [command,...said])list.push({command,text});
  for(const text of library.chat)list.push({command:null,text});
  return list;
}
const dot=(a,b)=>{let sum=0;for(let i=0;i<a.length;i++)sum+=a[i]*b[i];return sum;};

class MeaningMatcher{
  constructor({python,script,model,tokenizer,spawnProcess=spawn,idleMs=10*60*1000}){Object.assign(this,{python,script,model,tokenizer,spawnProcess,idleMs});this.child=null;this.library=null;this.waiting=new Map();this.next=0;}
  stop(){clearTimeout(this.idle);const child=this.child;this.child=null;this.library=null;for(const done of this.waiting.values())done(null);this.waiting.clear();child?.kill();}
  #start(){
    if(this.child)return;
    const child=this.spawnProcess(this.python,[this.script,'--model',this.model,'--tokenizer',this.tokenizer],{stdio:['pipe','pipe','ignore'],windowsHide:true});
    this.child=child;let text='';
    const gone=()=>{if(this.child===child)this.stop();};
    child.on('error',gone);child.on('exit',gone);child.stdin.on('error',gone);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data',chunk=>{text+=chunk;let end;while((end=text.indexOf('\n'))>=0){const line=text.slice(0,end);text=text.slice(end+1);
      try{const reply=JSON.parse(line),done=this.waiting.get(reply.id);if(done){this.waiting.delete(reply.id);done(reply.vectors);}}catch{}}});
  }
  #embed(texts){
    this.#start();
    const id=++this.next;
    return new Promise(resolve=>{this.waiting.set(id,resolve);this.child.stdin.write(JSON.stringify({id,texts})+'\n');});
  }
  // Loads the model and reads the examples once; later calls are immediate.
  warm(){
    this.#start();
    if(!this.library){const list=examples();this.library=this.#embed(list.map(e=>e.text)).then(vectors=>vectors&&list.map((e,i)=>({command:e.command,vector:vectors[i]})));}
    clearTimeout(this.idle);this.idle=setTimeout(()=>this.stop(),this.idleMs);this.idle.unref?.();
    return this.library;
  }
  // Never holds a request up: without an answer inside the time limit the sentence goes on as before.
  async match(text,{apps=[],timeoutMs=300}={}){
    const found=candidate(text,{apps});if(!found)return null;
    let timer;
    try{
      return await Promise.race([
        (async()=>{const list=await this.warm();if(!list)return null;const [vector]=await this.#embed([found.said])||[];if(!vector)return null;return decide(found,list.map(e=>({command:e.command,score:dot(vector,e.vector)})));})(),
        new Promise(resolve=>{timer=setTimeout(()=>resolve(null),timeoutMs);})]);
    }catch{return null;}finally{clearTimeout(timer);}
  }
}
// Speech often omits the comma after the app name. Preserve each requested step.
function directedWorkflow(text){
  if(typeof text!=='string'||text.length>400||/[?\r\n]/.test(text))return false;
  if(calculatorMode(text))return true;
  return /^(?:(?:please|can you|could you) )*in [\w.-]+(?: [\w.-]+){0,3},? (?:switch to|calculate|select|click|press|filter|sort|change|turn on|turn off|open|set|find|search for|enable|disable)\b.+?(?:, | (?:and |and then |then |after that ))(?:then )?(?:open|launch|calculate|switch to|select|click|press|filter|sort|change|copy|paste|find|search|set|enable|disable|turn on|turn off)\b/i.test(text.trim().replace(/\s+/g,' '));
}
function calculatorMode(text){
  if(typeof text!=='string')return null;
  const m=/^(?:please )?(in calculator,? )?(?:switch to|enable) (scientific|standard)(?: mode)?( in calculator)?[.!]?$/i.exec(text.trim());
  return m&&Boolean(m[1])!==Boolean(m[3])?m[2].toLowerCase():null;
}
module.exports={MeaningMatcher,candidate,decide,examples,explains,directedWorkflow,calculatorMode};
