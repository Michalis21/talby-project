'use strict';
// A small ZIP writer and a careful ZIP reader, for "compress this folder" and
// "extract this ZIP". The reader refuses archives that try to write outside the
// target folder, encrypted or ZIP64 archives, and archives that expand far beyond
// their size (zip bombs). Only stored and deflated entries are supported.
const zlib=require('node:zlib');

const TABLE=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0;}return t;})();
function crc32(buf){let c=0xffffffff;for(let i=0;i<buf.length;i++)c=TABLE[(c^buf[i])&0xff]^(c>>>8);return (c^0xffffffff)>>>0;}

const LIMITS=Object.freeze({entries:10000,total:2*1024**3,ratio:200,archive:512*1024**2});
function dosTime(date){const d=new Date(date);const year=Math.max(1980,d.getFullYear());
  return {time:(d.getHours()<<11)|(d.getMinutes()<<5)|Math.floor(d.getSeconds()/2),date:((year-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate()};}

// entries: [{name:'folder/file.txt', data:Buffer, mtime:Date} | {name:'folder/', directory:true}]
function writeZip(entries){
  if(entries.length>=0xffff)throw new Error('Too many files for one ZIP. Compress a smaller folder.');
  const locals=[],central=[];let offset=0;
  for(const entry of entries){
    const name=Buffer.from(entry.name,'utf8');const {time,date}=dosTime(entry.mtime||Date.now());
    const raw=entry.directory?Buffer.alloc(0):entry.data;
    const deflated=entry.directory?raw:zlib.deflateRawSync(raw,{level:6});
    const method=!entry.directory&&deflated.length<raw.length?8:0,body=method===8?deflated:raw,crc=crc32(raw);
    if(offset+30+name.length+body.length>0xfffffff0)throw new Error('The ZIP would be larger than 4 GB. Compress a smaller folder.');
    const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(0x0800,6);local.writeUInt16LE(method,8);
    local.writeUInt16LE(time,10);local.writeUInt16LE(date,12);local.writeUInt32LE(crc,14);local.writeUInt32LE(body.length,18);local.writeUInt32LE(raw.length,22);local.writeUInt16LE(name.length,26);
    const cd=Buffer.alloc(46);cd.writeUInt32LE(0x02014b50,0);cd.writeUInt16LE(20,4);cd.writeUInt16LE(20,6);cd.writeUInt16LE(0x0800,8);cd.writeUInt16LE(method,10);
    cd.writeUInt16LE(time,12);cd.writeUInt16LE(date,14);cd.writeUInt32LE(crc,16);cd.writeUInt32LE(body.length,20);cd.writeUInt32LE(raw.length,24);cd.writeUInt16LE(name.length,28);
    cd.writeUInt32LE(entry.directory?0x10:0,38);cd.writeUInt32LE(offset,42);
    locals.push(local,name,body);central.push(cd,name);offset+=30+name.length+body.length;
  }
  const cdBuf=Buffer.concat(central),end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(cdBuf.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...locals,cdBuf,end]);
}

// A name is safe when it stays inside the target: no absolute paths, drive letters,
// ".." steps, or Windows reserved names.
function safeName(raw){
  const name=String(raw).replace(/\\/g,'/');
  if(!name||name.length>400||name.startsWith('/')||/^[a-z]:/i.test(name)||/[\x00-\x1f<>:"|?*]/.test(name))return null;
  const parts=name.replace(/\/$/,'').split('/');
  if(parts.some(p=>!p||p==='.'||p==='..'||/[. ]$/.test(p)||/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p)))return null;
  return {parts,directory:name.endsWith('/')};
}

function readZip(buf,{limits=LIMITS}={}){
  if(buf.length>limits.archive)throw new Error('This ZIP is larger than 512 MB. Extract it with Windows instead.');
  let eocd=-1;for(let i=buf.length-22;i>=Math.max(0,buf.length-65557);i--)if(buf.readUInt32LE(i)===0x06054b50){eocd=i;break;}
  if(eocd<0)throw new Error('This file is not a readable ZIP archive.');
  const count=buf.readUInt16LE(eocd+10),cdSize=buf.readUInt32LE(eocd+12),cdOffset=buf.readUInt32LE(eocd+16);
  if(count===0xffff||cdOffset===0xffffffff)throw new Error('This ZIP uses a format for very large archives that Talby does not extract.');
  if(count>limits.entries)throw new Error(`This ZIP has more than ${limits.entries.toLocaleString('en-US')} entries.`);
  if(cdOffset+cdSize>eocd)throw new Error('This ZIP archive is damaged.');
  const entries=[];let p=cdOffset,total=0;
  for(let i=0;i<count;i++){
    if(p+46>buf.length||buf.readUInt32LE(p)!==0x02014b50)throw new Error('This ZIP archive is damaged.');
    const flags=buf.readUInt16LE(p+8),method=buf.readUInt16LE(p+10),crc=buf.readUInt32LE(p+16),csize=buf.readUInt32LE(p+20),usize=buf.readUInt32LE(p+24);
    const nlen=buf.readUInt16LE(p+28),xlen=buf.readUInt16LE(p+30),clen=buf.readUInt16LE(p+32),attrs=buf.readUInt32LE(p+38),local=buf.readUInt32LE(p+42);
    const rawName=buf.subarray(p+46,p+46+nlen).toString(flags&0x0800?'utf8':'latin1');p+=46+nlen+xlen+clen;
    if(flags&1)throw new Error('This ZIP is password-protected. Talby does not extract encrypted archives.');
    if(![0,8].includes(method))throw new Error('This ZIP uses a compression method Talby does not support.');
    // Unix symlinks (mode 0120000 in the high 16 bits) are never created.
    if(((attrs>>>16)&0o170000)===0o120000)throw new Error('This ZIP contains links, which Talby does not extract.');
    const safe=safeName(rawName);if(!safe)throw new Error(`This ZIP contains an unsafe path (“${rawName.slice(0,80)}”), so Talby did not extract it.`);
    total+=usize;if(total>limits.total)throw new Error('This ZIP expands to more than 2 GB.');
    if(csize>0&&usize/csize>limits.ratio&&usize>1024*1024)throw new Error('This ZIP expands suspiciously far, so Talby did not extract it.');
    entries.push({name:safe.parts.join('/'),parts:safe.parts,directory:safe.directory||rawName.endsWith('/'),method,crc,csize,usize,local});
  }
  const seen=new Set();for(const e of entries){const key=e.name.toLowerCase();if(seen.has(key)&&!e.directory)throw new Error('This ZIP lists the same file twice.');seen.add(key);}
  return entries;
}
// Returns the entry's bytes, checking the size and checksum against the archive.
function entryData(buf,entry){
  const p=entry.local;if(p+30>buf.length||buf.readUInt32LE(p)!==0x04034b50)throw new Error('This ZIP archive is damaged.');
  const start=p+30+buf.readUInt16LE(p+26)+buf.readUInt16LE(p+28),body=buf.subarray(start,start+entry.csize);
  if(body.length!==entry.csize)throw new Error('This ZIP archive is damaged.');
  let data;try{data=entry.method===8?zlib.inflateRawSync(body,{maxOutputLength:Math.max(1,entry.usize)}):body;}catch{throw new Error(`“${entry.name}” in this ZIP is damaged.`);}
  if(data.length!==entry.usize||crc32(data)!==entry.crc)throw new Error(`“${entry.name}” in this ZIP is damaged.`);
  return data;
}

module.exports={crc32,writeZip,readZip,entryData,safeName,LIMITS};
