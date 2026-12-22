'use strict';
// Every message, setting and timer saves the whole profile before Talby says it is saved. With months of conversations most of
// that time went into turning old, unchanged conversations into text again and into parsing the whole file to check one field.
// This writer returns exactly the bytes of JSON.stringify(profile), but keeps the bytes of conversations that did not change.
// "Did not change" is checked, never assumed: every value of every message is compared with the one the bytes were made from,
// and a conversation with a message that holds a list or an object has that message written afresh and compared as text.
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.getPrototypeOf(value)===Object.prototype&&typeof value.toJSON!=='function';
const NESTED=Symbol('nested');
class ProfileJson{
  constructor(){this.kept=new WeakMap();this.parts=new Map();this.last=null;this.pending=null;}
  // {head, messages, flat, bytes}: flat holds, message after message, each key and value (or the text of a value with parts of its own).
  same(c,had,head){
    const list=c.messages,flat=had.flat;if(head!==had.head||list.length!==had.count)return false;
    let i=0;
    for(let n=0;n<list.length;n++){const m=list[n];if(m!==had.messages[n])return false;
      for(const key in m){const v=m[key];if(flat[i]!==key)return false;const was=flat[i+1];
        if(v!==null&&typeof v==='object'){if(was!==NESTED||flat[i+2]!==JSON.stringify(v))return false;i+=3;}
        else{if(was!==v&&!Object.is(was,v))return false;i+=2;}}
      if(flat[i]!==null)return false;i++;}
    return i===flat.length;
  }
  chat(c){
    if(!plain(c)||!Array.isArray(c.messages))return Buffer.from(JSON.stringify(c)??'null');
    const rest=[];for(const key of Object.keys(c))rest.push(JSON.stringify(key)+':'+(key==='messages'?'':JSON.stringify(c[key])));const head=rest.join(',');
    const had=this.kept.get(c);if(had&&this.same(c,had,head))return had.bytes;
    const bytes=Buffer.from(JSON.stringify(c)),flat=[];let exact=true;
    for(let n=0;n<c.messages.length&&exact;n++){const m=c.messages[n];if(!plain(m)){exact=false;break;}
      for(const key of Object.keys(m)){const v=m[key];if(typeof v==='function'||typeof v==='symbol'){exact=false;break;}if(v!==null&&typeof v==='object')flat.push(key,NESTED,JSON.stringify(v));else flat.push(key,v);}flat.push(null);}
    if(exact)this.kept.set(c,{head,messages:c.messages.slice(),count:c.messages.length,flat,bytes});else this.kept.delete(c);
    return bytes;
  }
  bytes(profile){
    const parts=new Map(),out=[];let text='{';
    for(const key of Object.keys(profile)){const value=profile[key],lead=(text==='{'&&!out.length?'':',')+JSON.stringify(key)+':';
      if(key==='chats'&&Array.isArray(value)){out.push(Buffer.from(text+lead+'['));text='';for(let i=0;i<value.length;i++){if(i)out.push(COMMA);out.push(this.chat(value[i]));}text=']';continue;}
      const part=JSON.stringify(value);if(part===undefined)continue;parts.set(key,part);text+=lead+part;}
    out.push(Buffer.from(text+'}'));const bytes=Buffer.concat(out);this.pending={parts,bytes};return bytes;
  }
  // Call once the bytes are safely in place; only then do they count as the last saved profile.
  saved(){if(this.pending){this.parts=this.pending.parts;this.last=this.pending.bytes;this.pending=null;}}
  // The text of one field as it is on disk (conversations are not kept as a field), or null when the file is not byte for byte what was saved last.
  onDisk(field,bytes){return this.last&&Buffer.isBuffer(bytes)&&bytes.equals(this.last)?this.parts.get(field):null;}
}
const COMMA=Buffer.from(',');
module.exports={ProfileJson};
