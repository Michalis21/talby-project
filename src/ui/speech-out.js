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
  function speak({text,voice,rate=1,lang,volume=1,untilEnd=false}={}){
    if(!synth)return Promise.resolve({started:false});
    const gen=++generation;resetPreview();synth.cancel();
    const v=localVoices().find(x=>x.name===voice&&(!lang||x.lang===lang));
    if(!v)return Promise.resolve({started:false});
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
  function stop(){if(!synth)return false;const was=synth.speaking||synth.pending;generation++;resetPreview();synth.cancel();return was;}
  window.talbySpeech=Object.freeze({voices,speak,stop,speaking:()=>!!synth&&synth.speaking});
})();
