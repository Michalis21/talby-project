'use strict';
// Reads the text out of a PDF so Talby can search or summarize it, with no outside
// library. It handles ordinary text PDFs: compressed streams, object streams, and fonts
// with a ToUnicode map (which covers Greek in most modern PDFs). Scanned PDFs are
// pictures of text and have none; Talby says so instead of guessing.
const zlib=require('node:zlib');

const LIMIT=Object.freeze({bytes:50*1024*1024,text:256000,objects:200000});

function inflate(buf){try{return zlib.inflateSync(buf);}catch{try{return zlib.inflateSync(buf,{finishFlush:zlib.constants.Z_SYNC_FLUSH});}catch{return null;}}}
const num=v=>v==null?null:Number(v);

// Splits the file into numbered objects: {dict:string, stream:Buffer|null}.
function readObjects(buf){
  const text=buf.toString('latin1');const objects=new Map();
  const re=/(\d+)\s+(\d+)\s+obj\b/g;let m;let count=0;
  while((m=re.exec(text))){
    if(++count>LIMIT.objects)break;
    const start=m.index+m[0].length;const end=text.indexOf('endobj',start);if(end<0)break;
    let body=text.slice(start,end),stream=null;
    const s=body.indexOf('stream');
    if(s>=0&&/^\s*<</.test(body)){
      const dict=body.slice(0,s);let dataStart=start+s+6;if(text[dataStart]==='\r')dataStart++;if(text[dataStart]==='\n')dataStart++;
      const len=dict.match(/\/Length\s+(\d+)\b(?!\s+\d+\s+R)/);
      let dataEnd=len?dataStart+Number(len[1]):text.lastIndexOf('endstream',end);
      if(dataEnd>end||dataEnd<dataStart)dataEnd=text.lastIndexOf('endstream',end);
      stream=buf.subarray(dataStart,dataEnd);body=dict;
    }
    objects.set(Number(m[1]),{dict:body,stream});re.lastIndex=end;
  }
  // Objects packed inside object streams (PDF 1.5+).
  for(const [,o] of [...objects])if(/\/Type\s*\/ObjStm/.test(o.dict)&&o.stream){
    const data=decode(o,objects);if(!data)continue;const s=data.toString('latin1');
    const n=num(o.dict.match(/\/N\s+(\d+)/)?.[1]),first=num(o.dict.match(/\/First\s+(\d+)/)?.[1]);if(!n||first==null)continue;
    const head=s.slice(0,first).trim().split(/\s+/).map(Number);
    for(let i=0;i<n;i++){const id=head[i*2],off=head[i*2+1],next=i+1<n?head[i*2+3]:s.length-first;if(!objects.has(id))objects.set(id,{dict:s.slice(first+off,first+next),stream:null});}
  }
  return objects;
}
function decode(o,objects){
  if(!o?.stream)return null;
  const filter=o.dict.match(/\/Filter\s*(\[[^\]]*\]|\/\w+)/)?.[1]||'';
  if(!filter)return o.stream;
  if(/^\/FlateDecode$|^\[\s*\/FlateDecode\s*\]$/.test(filter.trim()))return inflate(o.stream);
  return null; // Images (DCT, JBIG2…) and rarer filters carry no text we can read.
}
const ref=(dict,key)=>{const m=dict.match(new RegExp(`/${key}\\s+(\\d+)\\s+\\d+\\s+R`));return m?Number(m[1]):null;};
function inlineOrRef(dict,key,objects){
  const r=ref(dict,key);if(r!=null)return objects.get(r)?.dict||'';
  const i=dict.indexOf('/'+key);if(i<0)return '';
  let j=dict.indexOf('<<',i);if(j<0)return '';let depth=0,k=j;
  for(;k<dict.length-1;k++){if(dict[k]==='<'&&dict[k+1]==='<'){depth++;k++;}else if(dict[k]==='>'&&dict[k+1]==='>'){depth--;k++;if(!depth)break;}}
  return dict.slice(j,k+1);
}

// ToUnicode CMap -> {map: Map(code->string), bytes: 1|2}
function parseCMap(text){
  const map=new Map();let bytes=1;
  const cs=text.match(/begincodespacerange\s*<([0-9a-fA-F]+)>/);if(cs&&cs[1].length>=4)bytes=2;
  const hex=h=>{let s='';for(let i=0;i+4<=h.length;i+=4)s+=String.fromCharCode(parseInt(h.slice(i,i+4),16));if(h.length%4===2&&h.length<4)s=String.fromCharCode(parseInt(h,16));return s;};
  for(const block of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))for(const m of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g))map.set(parseInt(m[1],16),hex(m[2]));
  for(const block of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)){
    for(const m of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<([0-9a-fA-F]+)>|\[([^\]]*)\])/g)){
      const lo=parseInt(m[1],16),hi=parseInt(m[2],16);if(hi-lo>65535)continue;
      if(m[4]!=null){const base=hex(m[4]);if(!base)continue;const head=base.slice(0,-1),last=base.charCodeAt(base.length-1);for(let c=lo;c<=hi;c++)map.set(c,head+String.fromCharCode(last+(c-lo)));}
      else{const items=[...m[5].matchAll(/<([0-9a-fA-F]*)>/g)].map(x=>hex(x[1]));for(let c=lo;c<=hi&&c-lo<items.length;c++)map.set(c,items[c-lo]);}
    }
  }
  return {map,bytes};
}
// Windows-1252 for simple fonts without a map.
const WIN=Object.freeze({0x80:'€',0x82:'‚',0x84:'„',0x85:'…',0x91:'‘',0x92:'’',0x93:'“',0x94:'”',0x95:'•',0x96:'–',0x97:'—',0x99:'™'});
function bytesToText(bytes,font){
  if(font?.cmap){const {map,bytes:w}=font.cmap;let s='';for(let i=0;i+w<=bytes.length;i+=w){const code=w===2?(bytes[i]<<8)|bytes[i+1]:bytes[i];s+=map.get(code)??'';}return s;}
  let s='';for(const b of bytes)s+=WIN[b]||String.fromCharCode(b);return s;
}
// PDF literal string "(...)" with escapes -> bytes.
function literal(src,i){
  const out=[];let depth=1;i++;
  while(i<src.length&&depth>0){
    let c=src[i];
    if(c==='\\'){i++;c=src[i];const esc={n:10,r:13,t:9,b:8,f:12,'(':40,')':41,'\\':92}[c];
      if(esc!==undefined){out.push(esc);i++;continue;}
      if(/[0-7]/.test(c)){let o='';while(o.length<3&&/[0-7]/.test(src[i]))o+=src[i++];out.push(parseInt(o,8)&255);continue;}
      if(c==='\r'||c==='\n'){if(c==='\r'&&src[i+1]==='\n')i++;i++;continue;}
      out.push(c.charCodeAt(0)&255);i++;continue;}
    if(c==='(')depth++;else if(c===')'){depth--;if(!depth){i++;break;}}
    out.push(c.charCodeAt(0)&255);i++;
  }
  return {bytes:Buffer.from(out),next:i};
}
// Walks a content stream and returns its text. Lines break where the text position moves
// to a new baseline; separate text runs on the same line are joined with a space only
// when neither side already has one and the next run doesn't start with punctuation.
function contentText(stream,fonts){
  const src=stream.toString('latin1');let i=0,font=null,out='',y=0,leading=0,lineY=null,fresh=false;const stack=[];
  const emit=s=>{
    if(!s)return;
    if(lineY!=null&&Math.abs(y-lineY)>1)out+='\n';
    else if(fresh&&out&&!/\s$/.test(out)&&/^[\p{L}\p{N}(“"‘]/u.test(s))out+=' ';
    out+=s;lineY=y;fresh=false;
  };
  while(i<src.length){
    const c=src[i];
    if(c==='%'){while(i<src.length&&src[i]!=='\n'&&src[i]!=='\r')i++;continue;}
    if(c==='('){const r=literal(src,i);stack.push({str:r.bytes});i=r.next;continue;}
    if(c==='<'&&src[i+1]==='<'){i+=2;continue;}
    if(c==='>'&&src[i+1]==='>'){i+=2;continue;}
    if(c==='<'){const e=src.indexOf('>',i);if(e<0)break;const h=src.slice(i+1,e).replace(/\s+/g,'');const padded=h.length%2?h+'0':h;stack.push({str:Buffer.from(padded,'hex')});i=e+1;continue;}
    if(c==='['){stack.push({arrayStart:true});i++;continue;}
    if(c===']'){const items=[];while(stack.length&&!stack.at(-1).arrayStart)items.unshift(stack.pop());stack.pop();stack.push({array:items});i++;continue;}
    if(/\s/.test(c)){i++;continue;}
    if(c==='/'){let j=i+1;while(j<src.length&&!/[\s()<>\[\]\/%]/.test(src[j]))j++;stack.push({name:src.slice(i+1,j)});i=j;continue;}
    let j=i;while(j<src.length&&!/[\s()<>\[\]\/%]/.test(src[j]))j++;
    if(j===i){i++;continue;}
    const tok=src.slice(i,j);i=j;
    if(/^[-+]?(\d+\.?\d*|\.\d+)$/.test(tok)){stack.push({n:Number(tok)});continue;}
    const n=k=>stack[stack.length-k]?.n;
    switch(tok){
      case 'BI':{const e=src.indexOf('EI',i);i=e<0?src.length:e+2;break;} // inline image data
      case 'BT':y=0;fresh=true;break;
      case 'Tf':{const name=stack[stack.length-2]?.name;font=fonts.get(name)||null;break;}
      case 'TL':leading=n(1)||0;break;
      case 'Td':y+=n(1)||0;break;
      case 'TD':y+=n(1)||0;leading=-(n(1)||0);break;
      case 'Tm':y=n(1)??y;break;
      case 'T*':y-=leading||12;break;
      case 'Tj':{const s=stack.at(-1)?.str;if(s)emit(bytesToText(s,font));break;}
      case "'":case '"':{y-=leading||12;const s=stack.at(-1)?.str;if(s)emit(bytesToText(s,font));break;}
      case 'TJ':{let t='';for(const it of stack.at(-1)?.array||[]){if(it.str)t+=bytesToText(it.str,font);else if(it.n!=null&&it.n<-180&&!/\s$/.test(t))t+=' ';}emit(t);break;}
      case 'ET':fresh=true;break;
    }
    stack.length=0;
  }
  return out;
}

const isPage=o=>/\/Type\s*\/Page(?!s)\b/.test(o.dict);
// Pages in reading order, following the page tree; falls back to file order.
function pageOrder(objects){
  const all=[...objects.entries()].filter(([,o])=>isPage(o));
  const root=[...objects.values()].find(o=>/\/Type\s*\/Catalog\b/.test(o.dict));
  const top=root&&ref(root.dict,'Pages');if(top==null)return all;
  const out=[],seen=new Set();
  const walk=(id,depth)=>{if(seen.has(id)||depth>64||out.length>all.length)return;seen.add(id);const o=objects.get(id);if(!o)return;
    if(isPage(o)){out.push([id,o]);return;}
    const kids=o.dict.match(/\/Kids\s*\[([^\]]*)\]/)?.[1]||'';for(const k of kids.matchAll(/(\d+)\s+\d+\s+R/g))walk(Number(k[1]),depth+1);};
  walk(top,0);
  return out.length===all.length?out:all;
}
// A page can inherit its resources from a parent node in the page tree.
function resourcesOf(page,objects){
  let o=page;for(let i=0;o&&i<32;i++){if(/\/Resources\b/.test(o.dict))return inlineOrRef(o.dict,'Resources',objects);const p=ref(o.dict,'Parent');o=p==null?null:objects.get(p);}
  return '';
}

function extractPdfText(buf){
  if(!Buffer.isBuffer(buf)||buf.length<8||buf.subarray(0,5).toString('latin1')!=='%PDF-')throw new Error('This file is not a PDF.');
  if(buf.length>LIMIT.bytes)throw new Error('This PDF is larger than 50 MB.');
  const objects=readObjects(buf);
  if([...objects.values()].some(o=>/\/Encrypt\b/.test(o.dict))||/\/Encrypt\s+\d+\s+\d+\s+R/.test(buf.subarray(Math.max(0,buf.length-4096)).toString('latin1')))
    throw new Error('This PDF is password-protected or encrypted, so its text can’t be read.');
  const pages=pageOrder(objects);
  const fontCache=new Map();
  const fontFor=id=>{if(fontCache.has(id))return fontCache.get(id);const f=objects.get(id);let cmap=null;const tu=f&&ref(f.dict,'ToUnicode');if(tu!=null){const data=decode(objects.get(tu),objects);if(data)cmap=parseCMap(data.toString('latin1'));}const font={cmap};fontCache.set(id,font);return font;};
  let text='';
  for(const [,page] of pages){
    const res=resourcesOf(page,objects);const fontDict=inlineOrRef(res,'Font',objects);
    const fonts=new Map();for(const m of fontDict.matchAll(/\/([^\s/<>\[\]()]+)\s+(\d+)\s+\d+\s+R/g))fonts.set(m[1],fontFor(Number(m[2])));
    const contents=page.dict.match(/\/Contents\s*(\[[^\]]*\]|\d+\s+\d+\s+R)/)?.[1]||'';
    for(const r of contents.matchAll(/(\d+)\s+\d+\s+R/g)){
      let o=objects.get(Number(r[1]));
      // A /Contents reference can point to an array of further references.
      if(o&&!o.stream&&/^\s*\[/.test(o.dict)){for(const rr of o.dict.matchAll(/(\d+)\s+\d+\s+R/g)){const d=decode(objects.get(Number(rr[1])),objects);if(d)text+=contentText(d,fonts);}continue;}
      const data=decode(o,objects);if(data)text+=contentText(data,fonts);
    }
    text+='\n\n';if(text.length>LIMIT.text)break;
  }
  const clean=text.replace(/\u0000/g,'').replace(/[ \t]+/g,' ').replace(/ *\n */g,'\n').replace(/\n{3,}/g,'\n\n').trim();
  if(!clean)throw Object.assign(new Error(pages.length?'This PDF has no readable text. It may be a scan, which needs text recognition (not supported yet).':'This PDF has no pages Talby can read.'),{code:'no_text'});
  return {text:clean.length>LIMIT.text?clean.slice(0,LIMIT.text)+'\n[Text limited to 256,000 characters]':clean,pages:pages.length};
}

module.exports={extractPdfText,parseCMap};
