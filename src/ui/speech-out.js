'use strict';
// Speech output for Talby, using the voices installed in Windows. Main asks this window to
// speak; it answers once speech has actually started, so Talby never claims it is reading
// when nothing is playing. Long answers are spoken sentence by sentence, because a single
// very long utterance can stop part-way on some systems.
(()=>{
  const synth=window.speechSynthesis;
  const localVoices=()=>synth?synth.getVoices().filter(v=>v.localService===true||(v.localService===undefined&&!window.SpeechSynthesisVoice)):[];
  const resetPreview=()=>window.dispatchEvent?.(new CustomEvent('talby-playback-reset'));
  const listVoices=()=>synth?localVoices().map(v=>({name:v.name,lang:v.lang,default:v.default})):[];
  async function voices(){
    if(!synth)return [];let list=listVoices();if(list.length)return list;
    await new Promise(resolve=>{const done=()=>{synth.removeEventListener('voiceschanged',done);resolve();};synth.addEventListener('voiceschanged',done);setTimeout(done,1500);});
    return listVoices();
  }
  const chunks=text=>{const parts=String(text).match(/[^.!?;\n]+[.!?;]*\s*|\n+/g)||[String(text)];const out=[];let cur='';
    for(const p of parts){if((cur+p).length>220&&cur){out.push(cur.trim());cur='';}cur+=p;}if(cur.trim())out.push(cur.trim());return out.filter(Boolean);};
  let generation=0;
  async function speak({text,voice,rate=1,lang,volume=1,after=false,append=false,untilEnd=false}={}){
    if(!synth)return {started:false};
    // Finishing a reply the natural voice couldn't: wait until what it already made has been heard.
    if(after&&reply){const own=reply;while(reply===own)await new Promise(r=>setTimeout(r,25));if(own.cut)return {started:false};}
    const gen=append?generation:++generation;if(!append){silence();resetPreview();synth.cancel();}
    // Only voices that live on this PC: an online voice would send the words away.
    const own=localVoices(),v=own.find(x=>x.name===voice&&(!lang||x.lang===lang))||own.find(x=>x.name===voice)||own.find(x=>lang&&x.lang.slice(0,2)===lang.slice(0,2))||(voice?null:own[0]);
    if(!v)return {started:false};
    return new Promise(resolve=>{
      let settled=false;const settle=value=>{if(!settled){settled=true;resolve(value);}};
      const list=chunks(text);if(!list.length)return settle({started:false});
      list.forEach((part,i)=>{const u=new SpeechSynthesisUtterance(part);if(v)u.voice=v;if(lang)u.lang=lang;u.rate=Math.min(2,Math.max(0.5,Number(rate)||1));u.volume=Math.min(1,Math.max(0.1,Number(volume)||1));
        // Word boundaries drive the turtle's mouth; voices that send none leave it closed.
        u.onboundary=event=>{if(gen===generation&&event.name!=='sentence')window.TalbyMotion?.speak?.(part.slice(event.charIndex,event.charIndex+(event.charLength||part.slice(event.charIndex).search(/\s|$/))));};
        if(i===0){if(!untilEnd)u.onstart=()=>settle({started:gen===generation});u.onerror=event=>settle({started:false,reason:String(event?.error||'')});}
        // A short word is awaited to its end, so the microphone opens only after it.
        if(untilEnd&&i===list.length-1)u.onend=()=>settle({started:gen===generation});
        synth.speak(u);});
      setTimeout(()=>settle({started:synth.speaking&&gen===generation}),3000);
    });
  }
  // The natural voice arrives as finished pieces of sound (CAT-A361). They are queued on the sound card's own clock, so
  // pieces join without a gap or a click however busy this window is. Resolves once the first one can really be heard.
  let audio=null,gain=null,reply=null,resting=0;
  function play(packet){
    if(reply?.id!==packet.id){if(packet.last)return Promise.resolve({started:false});silence();reply={id:packet.id,next:0,nodes:new Set(),timers:new Set(),last:false};}
    const own=reply;if(packet.last){own.last=true;finished(own);return Promise.resolve({started:true});}
    try{
      audio??=new AudioContext({latencyHint:'interactive'});clearTimeout(resting);if(audio.state!=='running')audio.resume();
      if(!gain){gain=audio.createGain();gain.connect(audio.destination);}
      const bytes=Uint8Array.from(atob(packet.pcm),c=>c.charCodeAt(0)),pcm=new Int16Array(bytes.buffer),buffer=audio.createBuffer(1,pcm.length,packet.rate),out=buffer.getChannelData(0);
      for(let i=0;i<pcm.length;i++)out[i]=pcm[i]/32768;
      const node=audio.createBufferSource();node.buffer=buffer;node.connect(gain);
      const now=audio.currentTime,at=Math.max(now+.005,own.next);if(!own.nodes.size&&!own.next){gain.gain.cancelScheduledValues(now);gain.gain.setValueAtTime(Math.min(1,Math.max(.1,Number(packet.volume)||1)),now);}
      own.next=at+buffer.duration+(packet.gap||0);own.nodes.add(node);node.onended=()=>{own.nodes.delete(node);finished(own);};node.start(at);
      // The mouth follows the words, spread over the piece by their length.
      const words=String(packet.text).split(/\s+/).filter(Boolean),letters=words.reduce((n,w)=>n+w.length+1,0);let sum=0;
      for(const word of words){const wait=(at-now+buffer.duration*sum/letters)*1000;sum+=word.length+1;const timer=setTimeout(()=>{own.timers.delete(timer);if(reply===own)window.TalbyMotion?.speak?.(word);},wait);own.timers.add(timer);}
      // A PC without a working speaker keeps the clock still: say so instead of claiming to speak.
      // The sound card reports the moment itself, because timers run late while Talby's window is hidden.
      return new Promise(resolve=>{const mark=audio.createConstantSource();mark.offset.value=0;mark.connect(gain);const late=setTimeout(()=>resolve({started:reply===own&&audio.currentTime>=at}),1200+Math.max(0,at-now)*1000);mark.onended=()=>{clearTimeout(late);resolve({started:reply===own});};mark.start(now);mark.stop(at+.001);});
    }catch{return Promise.resolve({started:false});}
  }
  function finished(own){if(reply===own&&own.last&&!own.nodes.size){reply=null;own.over?.();rest();}}
  // Resolves when the voice has gone quiet, whether it finished or was stopped.
  async function ended(){
    while(reply){const own=reply;await new Promise(resolve=>{const before=own.over;own.over=()=>{before?.();resolve();};});}
    while(synth&&(synth.speaking||synth.pending))await new Promise(r=>setTimeout(r,60));
    return true;
  }
  function rest(){clearTimeout(resting);resting=setTimeout(()=>{if(!reply)audio?.suspend();},20000);}
  // A 12 ms fade instead of a cut: stopping is instant to the ear and never clicks.
  function silence(){
    const own=reply;if(!own)return false;reply=null;own.cut=true;own.over?.();for(const t of own.timers)clearTimeout(t);
    if(audio&&gain){const now=audio.currentTime,old=gain;old.gain.cancelScheduledValues(now);old.gain.setValueAtTime(old.gain.value,now);old.gain.linearRampToValueAtTime(0,now+.012);gain=null;for(const n of own.nodes)try{n.onended=null;n.stop(now+.015);}catch{}setTimeout(()=>old.disconnect(),60);rest();}
    return true;
  }
  function stop(){const natural=silence();if(!synth)return natural;const was=synth.speaking||synth.pending;generation++;resetPreview();synth.cancel();return was||natural;}
  window.talbySpeech=Object.freeze({voices,speak,stop,play,silence,ended,speaking:()=>!!reply||!!synth&&synth.speaking});
})();
