'use strict';
// When something takes a while, Talby says why, in one plain line, from what it really knows: what it is waiting for,
// whether this PC is online, and how long the same thing usually takes here. Quick things never show it.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.TalbyPatience=api;})(typeof globalThis==='object'?globalThis:this,()=>{
  const seconds=ms=>ms<9500?String(Math.max(1,Math.round(ms/1000))):String(Math.round(ms/5000)*5);
  const short=text=>{const clean=String(text||'').replace(/\s+/g,' ').trim();return clean.length>40?clean.slice(0,39).trimEnd()+'…':clean;};
  const ONLINE=/forecast|headlines|sources|looking it up|mailbox|inbox|cloud AI/i;
  // The usual time for an answer written here, once there are enough of them to mean something.
  function usual(rows){const row=(rows||[]).find(item=>item.name==='answer · local');return row&&row.count>=3&&row.p50Ms>0?row.p50Ms:null;}
  // now: {state,message,waited (ms since this step last moved),online,localReady,freeConnected,target,rows}. Returns {text,action}|null.
  function reason({state,message='',waited=0,online=true,localReady=false,freeConnected=false,target='',rows=[]}={}){
    if(!['thinking','executing','waiting'].includes(state))return null;
    const past=limit=>waited>=limit*1000;
    if(/^Choose where to save/.test(message))return past(4)?{text:'Waiting for you to pick a place. The Windows save box may be behind another window.'}:null;
    if(state==='waiting')return null; // a review already says what it needs
    if(!online&&ONLINE.test(message))return past(1)?{text:'This PC is offline, and this needs the internet. It works again once you are back online.'}:null;
    if(/^Starting on-device AI/.test(message)){
      if(past(25))return {text:'The AI on this PC is still loading. Closing a game or another heavy app gives it room.'};
      return past(4)?{text:'The AI on this PC is waking up. Only the first answer waits for this.'}:null;
    }
    if(/free cloud AI/.test(message))return past(6)?{text:localReady?'The free cloud AI is slow right now. If it gives up, this PC answers instead.':'The free cloud AI is slow right now. You can stop it and ask again.'}:null;
    if(/cloud AI|carefully/.test(message))return past(8)?{text:'A careful answer is on its way. This one needs more thought than most.'}:null;
    if(/on your device|on-device AI/.test(message)){
      const normal=usual(rows);
      if(!past(normal?Math.max(8,normal*1.6/1000):8))return null;
      const text=normal?`Longer than usual: answers here take about ${seconds(normal)} seconds. Still writing.`:'This PC is writing the answer itself, so a big question takes longer.';
      return {text,...(freeConnected||!online?{}:{action:'faster'})};
    }
    if(/voice into words/.test(message))return past(6)?{text:'Still turning your voice into words. A long recording takes longer.'}:null;
    if(ONLINE.test(message))return past(5)?{text:'The website is slow to answer. Talby is still waiting for it.'}:null;
    if(target&&past(6)){
      const name=short(target);
      return {text:past(15)?`${name} isn’t answering. Look if it is asking you something, or stop this.`:`Waiting for ${name} to answer.`};
    }
    return past(10)?{text:`Still on it, ${seconds(waited)} seconds so far. You can stop it any time.`}:null;
  }
  // Follows the app's state and tells it when the line changes. Any real progress starts the wait again.
  function create({show,read,latency=async()=>[],now=()=>performance.now()}){
    let key='',since=0,timer=null,rows=[],asked=false,last='';
    const publish=value=>{const next=value?value.text+'|'+(value.action||''):'';if(next===last)return;last=next;show(value);};
    const tick=()=>{
      const facts=read();if(!facts||!key){publish(null);return;}
      const waited=now()-since;
      if(!asked&&waited>3000){asked=true;Promise.resolve().then(latency).then(value=>{rows=Array.isArray(value)?value:[];},()=>{});}
      publish(reason({...facts,waited,rows}));
    };
    return {
      update(){
        const facts=read(),next=facts&&['thinking','executing','waiting'].includes(facts.state)?[facts.state,facts.message,facts.target,facts.progress].join('|'):'';
        if(next!==key){key=next;since=now();asked=false;publish(null);}
        if(key&&!timer)timer=setInterval(tick,1000);
        if(!key&&timer){clearInterval(timer);timer=null;}
      },
      tick
    };
  }
  return {reason,usual,create};
});
