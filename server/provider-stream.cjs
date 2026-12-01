'use strict';
// Server-sent event readers for each provider's streaming format. Each reader
// calls onDelta with the answer text so far, and returns a body shaped like the
// provider's non-streaming reply, so usage, cost, refusal and limit handling stay
// in one place (providers.cjs). Bytes are bounded as they arrive.
const LIMIT=2000000;
async function* sseEvents(response,signal){
  if(!response.body?.getReader)throw new Error('no stream');
  const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',size=0;
  try{
    for(;;){
      signal?.throwIfAborted();
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;if(size>LIMIT)throw Object.assign(new Error('too large'),{tooLarge:true});
      buffer+=decoder.decode(value,{stream:true});
      let index;
      while((index=buffer.search(/\r?\n\r?\n/))>=0){
        const block=buffer.slice(0,index);buffer=buffer.slice(index+(buffer[index]==='\r'?4:2));
        const data=block.split(/\r?\n/).filter(line=>line.startsWith('data:')).map(line=>line.slice(5).replace(/^ /,'')).join('\n');
        if(data)yield data;
      }
    }
    const tail=buffer.split(/\r?\n/).filter(line=>line.startsWith('data:')).map(line=>line.slice(5).replace(/^ /,'')).join('\n');
    if(tail)yield tail;
  }finally{reader.releaseLock();}
}
const parse=data=>{try{return JSON.parse(data);}catch{return null;}};
async function readStream(wire,response,{onDelta,signal}){
  let text='';
  const add=piece=>{if(typeof piece==='string'&&piece){text+=piece;onDelta?.(text);}};
  if(wire==='openai'){
    let final=null;
    for await(const data of sseEvents(response,signal)){
      const e=parse(data);if(!e)continue;
      if(e.type==='response.output_text.delta')add(e.delta);
      else if(['response.completed','response.incomplete','response.failed'].includes(e.type))final=e.response;
      else if(e.type==='error')throw Object.assign(new Error('stream error'),{streamError:true});
    }
    if(!final)return {status:'incomplete',output:[{type:'message',content:[{type:'output_text',text}]}]};
    if(!final.output?.length)final.output=[{type:'message',content:[{type:'output_text',text}]}];
    return final;
  }
  if(wire==='anthropic'){
    let usage={},stop=null,sawStop=false;
    for await(const data of sseEvents(response,signal)){
      const e=parse(data);if(!e)continue;
      if(e.type==='message_start')usage={...e.message?.usage};
      else if(e.type==='content_block_delta'&&e.delta?.type==='text_delta')add(e.delta.text);
      else if(e.type==='message_delta'){stop=e.delta?.stop_reason??stop;usage={...usage,...e.usage};}
      else if(e.type==='message_stop')sawStop=true;
      else if(e.type==='error')throw Object.assign(new Error('stream error'),{streamError:true});
    }
    return {content:[{type:'text',text}],stop_reason:sawStop?stop:'max_tokens',usage:Object.keys(usage).length?usage:undefined};
  }
  if(wire==='google'){
    let usageMetadata,finishReason=null;
    for await(const data of sseEvents(response,signal)){
      const e=parse(data);if(!e)continue;
      const c=e.candidates?.[0];
      for(const part of c?.content?.parts||[])if(!part.thought)add(part.text);
      if(c?.finishReason)finishReason=c.finishReason;
      if(e.usageMetadata)usageMetadata=e.usageMetadata;
    }
    return {candidates:[{content:{parts:[{text}]},finishReason}],usageMetadata};
  }
  let usage,finish=null;
  for await(const data of sseEvents(response,signal)){
    if(data.trim()==='[DONE]')break;
    const e=parse(data);if(!e)continue;
    const c=e.choices?.[0];
    add(c?.delta?.content);
    if(c?.finish_reason)finish=c.finish_reason;
    if(e.usage)usage=e.usage;
  }
  return {choices:[{message:{content:text},finish_reason:finish}],usage};
}
module.exports={readStream,sseEvents};
