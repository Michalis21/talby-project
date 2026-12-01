'use strict';
const MAX_FRAME=262144;
function frame(value){const body=Buffer.from(JSON.stringify(value));if(!body.length||body.length>MAX_FRAME)throw new Error('Browser packet exceeds its limit.');const header=Buffer.alloc(4);header.writeUInt32LE(body.length);return Buffer.concat([header,body]);}
class BrowserFrames{
  constructor(onValue,onError){Object.assign(this,{onValue,onError});this.pending=Buffer.alloc(0);this.failed=false;}
  push(chunk){if(this.failed)return;try{
    // Inputs arrive from the bounded host; also cap buffering before parsing a
    // hostile declared size. Many small complete frames may share one chunk.
    let bytes=Buffer.from(chunk);while(bytes.length){const want=this.pending.length<4?4-this.pending.length:4+this.pending.readUInt32LE(0)-this.pending.length;if(want<=0)throw new Error();const take=Math.min(want,bytes.length);this.pending=Buffer.concat([this.pending,bytes.subarray(0,take)]);bytes=bytes.subarray(take);
      if(this.pending.length<4)continue;const size=this.pending.readUInt32LE(0);if(size<2||size>MAX_FRAME)throw new Error();
      if(this.pending.length===size+4){const text=new TextDecoder('utf-8',{fatal:true}).decode(this.pending.subarray(4)),value=JSON.parse(text);if(!value||Array.isArray(value)||typeof value!=='object')throw new Error();this.pending=Buffer.alloc(0);this.onValue(value);}
    }
  }catch{this.failed=true;this.pending=Buffer.alloc(0);this.onError(new Error('Invalid browser packet.'));}}
}
module.exports={frame,BrowserFrames,MAX_FRAME};
