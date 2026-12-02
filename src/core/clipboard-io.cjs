'use strict';
// One clipboard interface for Talby, whichever Electron clipboard API is underneath.
// Electron 44 rebuilt the clipboard on the W3C Clipboard API: readText(), writeText(),
// read(), write() and has() return promises, write() takes ClipboardItem objects, and
// readHTML/readRTF/readImage/availableFormats are gone. Older Electron (and the unit-test
// doubles) answer synchronously with the classic methods. Every method here is async and
// works with both, so no caller can mistake a pending promise for the copied text again.
const IMAGE_TYPES=['image/png','image/jpeg'];

function createClipboard(native,{ClipboardItem,nativeImage}={}){
  if(!native)throw new Error('The clipboard is unavailable.');
  // readHTML exists only in the classic API, so its absence means the promise-based one.
  const modern=typeof native.readHTML!=='function';
  async function items(){if(!modern)return [];try{const list=await native.read();return Array.isArray(list)?list:[];}catch{return [];}}
  return {
    modern,
    async readText(){const value=await native.readText();return typeof value==='string'?value:'';},
    async writeText(text){if(typeof text!=='string')throw new TypeError('Only text can be copied.');await native.writeText(text);},
    // MIME types (modern) or platform format names (classic) of what is copied now.
    async formats(){
      if(!modern){const list=native.availableFormats?.();return Array.isArray(list)?list:[];}
      const seen=new Set();for(const item of await items())for(const type of item.types||[])seen.add(type);return [...seen];
    },
    // The copied picture as a nativeImage, or null when none is copied.
    async readImage(){
      if(!modern){const image=native.readImage?.();return image&&!image.isEmpty()?image:null;}
      for(const item of await items()){
        const type=IMAGE_TYPES.find(t=>(item.types||[]).includes(t));if(!type)continue;
        try{const blob=await item.getType(type);const image=nativeImage?.createFromBuffer(Buffer.from(await blob.arrayBuffer()));if(image&&!image.isEmpty())return image;}catch{}
      }
      return null;
    },
    async clear(){await native.clear();},
    // Everything that is copied, so Talby can borrow the clipboard and put it back exactly.
    async save(){
      if(!modern){
        if(!(native.availableFormats?.()||[]).length)return null;
        const image=native.readImage?.();return {classic:{text:native.readText(),html:native.readHTML?.(),rtf:native.readRTF?.(),image:image&&!image.isEmpty()?image:undefined}};
      }
      const saved=[];
      for(const item of await items()){const entry={};for(const type of item.types||[]){try{entry[type]=await item.getType(type);}catch{}}if(Object.keys(entry).length)saved.push(entry);}
      return saved.length?{items:saved}:null;
    },
    async restore(saved){
      if(!saved)return native.clear();
      if(saved.classic){const data={};for(const [k,v] of Object.entries(saved.classic))if(v)data[k]=v;return Object.keys(data).length?native.write(data):native.clear();}
      if(typeof ClipboardItem!=='function')return native.clear();
      await native.write(saved.items.map(entry=>new ClipboardItem(entry)));
    }
  };
}
module.exports={createClipboard};
