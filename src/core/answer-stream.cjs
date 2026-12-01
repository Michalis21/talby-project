'use strict';
// Bounded SSE consumption for the pinned local llama server. No network authority.
async function readAnswerStream(body,{signal,onText,onUsage,onPacket,raw=false,lengthNote=true,maxBytes=262144,maxText=24000}={}){
  if(!body)throw new Error('AI response had no stream.');
  const reader=body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let buffer='',answer='',bytes=0,done=false,finish=null;
  function frame(value){
    const data=value.split('\n').filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trimStart()).join('\n');
    if(!data)return;if(data==='[DONE]'){done=true;return;}
    const packet=JSON.parse(data);if(packet.error)throw new Error('AI response was interrupted.');if(onPacket){try{onPacket(packet);}catch{}}
    if(packet.usage&&onUsage){try{onUsage(packet);}catch{}}
    const choice=packet.choices?.[0];if(!choice)return;
    if(choice.finish_reason)finish=choice.finish_reason;
    const text=choice.delta?.content;if(text!==undefined&&text!==null&&typeof text!=='string')throw new Error('Invalid AI stream.');
    if(text){answer+=text;if(answer.length>maxText)throw new Error('AI response exceeded its display limit.');onText?.(answer);}
  }
  try{while(!done){signal?.throwIfAborted();const next=await reader.read();if(next.done)break;bytes+=next.value.byteLength;if(bytes>maxBytes)throw new Error('AI stream exceeded its limit.');buffer+=decoder.decode(next.value,{stream:true});buffer=buffer.replace(/\r\n/g,'\n');let index;while((index=buffer.indexOf('\n\n'))>=0){frame(buffer.slice(0,index));buffer=buffer.slice(index+2);if(done)break;}}
    if(!done)throw new Error('AI response was interrupted before completion.');if(!answer.trim())throw new Error('On-device AI returned no answer. Please try again.');return (raw?answer:answer.trim())+(finish==='length'&&lengthNote?'\n\n[Answer reached the on-device length limit.]':'');
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
module.exports={readAnswerStream};
