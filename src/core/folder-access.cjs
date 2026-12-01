'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const LIMIT=256000,EXTENSIONS=new Set(['.txt','.md','.csv','.tsv','.json']);
const {extractDocumentText,DOCUMENT_EXTENSIONS}=require('./document-text.cjs');
// Word and Excel packages are compressed; their extracted text still obeys LIMIT.
const DOCUMENT_LIMIT=10*1024*1024,PDF_LIMIT=25*1024*1024;
const key=scope=>{if(typeof scope!=='string'||!scope||scope.length>600)throw new Error('Wait for a verified profile before using connected folders.');return crypto.createHash('sha256').update('folder-access\0'+scope).digest('hex');};
const labelKey=value=>value.normalize('NFC').toLowerCase();
// read: look only. create: also add new files and folders. organize: also rename and move
// existing files. No level lets Talby delete or replace a file.
const MODES=Object.freeze(['read','create','organize']);
function label(value){if(typeof value!=='string'||!value.trim()||value.trim().length>60||/[\x00-\x1f"\\/]/.test(value))throw new Error('Choose a folder name of 1–60 characters, without quotes or slashes.');return value.trim().normalize('NFC');}
function segments(value,{empty=false}={}){
  if(empty&&value==='')return [];
  if(typeof value!=='string'||!value||value.length>240||path.isAbsolute(value)||path.win32.isAbsolute(value)||/[\x00-\x1f<>:"|?*]/.test(value))throw new Error('Use a relative path inside the connected folder.');
  const parts=value.split(/[\\/]/);
  if(parts.some(p=>!p||p==='.'||p==='..'||/[. ]$/.test(p)||/^(?:con(?:in\$|out\$)?|clock\$|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:[. ]|$)/i.test(p)))throw new Error('Use an ordinary relative filename without parent-directory steps.');
  return parts;
}
const identity=stat=>`${stat.dev}:${stat.ino}`;
const samePath=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
function inside(root,target){const relative=path.relative(root,target);return relative===''||(!relative.startsWith('..'+path.sep)&&relative!=='..'&&!path.isAbsolute(relative));}
function checkReadableName(value){const extension=path.extname(value).toLowerCase();if(!EXTENSIONS.has(extension)&&!DOCUMENT_EXTENSIONS.has(extension))throw new Error('Choose a TXT, Markdown, CSV, TSV, JSON, PDF, Word (.docx) or Excel (.xlsx) file.');return extension;}
function checkTextName(value){if(!EXTENSIONS.has(path.extname(value).toLowerCase()))throw new Error('Choose a TXT, Markdown, CSV, TSV or JSON file.');}
function requireFolderCreate(folder){
  if(folder.mode!=='create'&&folder.mode!=='organize'){
    throw Object.assign(new Error('This folder allows reading only. Enable Read & create new files in Access & extensions.'),{
      code:'resource-permission',notStarted:true
    });
  }
}
class FolderAccess{
  constructor({load,save,now=Date.now}){Object.assign(this,{load,save,now});this.profiles=new Map();this.chain=Promise.resolve();}
  serial(fn){const result=this.chain.then(fn,fn);this.chain=result.catch(()=>{});return result;}
  async profile(scope){
    const id=key(scope);if(this.profiles.has(id))return this.profiles.get(id);
    const stored=await this.load(id),data=stored||{version:1,folders:[]};
    if(data.version!==1||!Array.isArray(data.folders)||data.folders.length>12)throw new Error('Folder permissions could not be read. Existing saved data was preserved.');
    const seen=new Set(),names=new Set();
    for(const f of data.folders){
      if(!f||typeof f.id!=='string'||!/^[a-f0-9-]{36}$/.test(f.id)||!path.isAbsolute(f.root)||!MODES.includes(f.mode)||typeof f.identity!=='string'||f.identity.length>100||!Number.isFinite(f.createdAt))throw new Error('Saved folder permissions are invalid. Reconnect the folder.');
      label(f.label);if(seen.has(f.id)||names.has(labelKey(f.label)))throw new Error('Saved folder permissions are ambiguous.');seen.add(f.id);names.add(labelKey(f.label));
    }
    this.profiles.set(id,data);return data;
  }
  public(data){return {ready:true,folders:data.folders.map(({id,label,root,mode,createdAt})=>({id,label,root,mode,createdAt}))};}
  peek(scope){try{const data=this.profiles.get(key(scope));return data?this.public(data):{ready:false,folders:[]};}catch{return {ready:false,folders:[]};}}
  view(scope){return this.serial(async()=>this.public(await this.profile(scope)));}
  async commit(scope,data){await this.save(key(scope),data);this.profiles.set(key(scope),data);return this.public(data);}
  connect(scope,{root,name,mode='read'}){return this.serial(async()=>{
    if(typeof root!=='string'||!path.isAbsolute(root)||!MODES.includes(mode))throw new Error('Choose a folder with the system folder picker.');
    const canonical=await fs.realpath(root),stat=await fs.stat(canonical,{bigint:true});
    if(!stat.isDirectory()||samePath(canonical,path.parse(canonical).root))throw new Error('Choose a specific working folder rather than an entire drive.');
    if(stat.ino===0n)throw new Error('This filesystem cannot identify the folder reliably. Choose a local working folder on another drive.');
    const data=await this.profile(scope),nameValue=label(name||path.basename(canonical));
    if(data.folders.length>=12)throw new Error('Twelve folders are connected. Remove one before connecting another.');
    if(data.folders.some(f=>samePath(f.root,canonical)))throw new Error('That folder is already connected. Change its access level instead.');
    if(data.folders.some(f=>labelKey(f.label)===labelKey(nameValue)))throw new Error('Another folder uses that name. Choose a different name.');
    const folder={id:crypto.randomUUID(),label:nameValue,root:canonical,identity:identity(stat),mode,createdAt:this.now()};
    await this.commit(scope,{...data,folders:[...data.folders,folder]});return {...folder,identity:undefined};
  });}
  change(scope,{id,mode}){return this.serial(async()=>{
    if(!MODES.includes(mode))throw new Error('Choose read, read and create, or organize access.');const data=await this.profile(scope);
    if(!data.folders.some(f=>f.id===id))throw new Error('That folder is no longer connected.');
    return this.commit(scope,{...data,folders:data.folders.map(f=>f.id===id?{...f,mode}:f)});
  });}
  revoke(scope,id){return this.serial(async()=>{const data=await this.profile(scope);if(!data.folders.some(f=>f.id===id))throw new Error('That folder is no longer connected.');return this.commit(scope,{...data,folders:data.folders.filter(f=>f.id!==id)});});}
  async folder(scope,reference){
    const data=await this.profile(scope);if(typeof reference!=='string'||!reference)throw new Error('Choose a connected folder.');
    const found=data.folders.find(f=>f.id===reference||labelKey(f.label)===labelKey(reference));
    if(!found)throw new Error('Connect that folder in Access & extensions before using it.');
    const real=await fs.realpath(found.root),stat=await fs.lstat(found.root,{bigint:true});
    if(!samePath(real,found.root)||stat.isSymbolicLink()||!stat.isDirectory()||identity(stat)!==found.identity)throw new Error('The connected folder changed or is unavailable. Reconnect it before continuing.');
    return found;
  }
  async resolve(folder,parts,{directory=false,missingLeaf=false}={}){
    let target=folder.root;
    for(let i=0;i<parts.length;i++){
      target=path.join(target,parts[i]);const last=i===parts.length-1;
      let stat;try{stat=await fs.lstat(target,{bigint:true});}catch(error){if(error.code==='ENOENT'&&last&&missingLeaf)return target;throw error;}
      if(stat.isSymbolicLink())throw new Error('Linked files and folders require a separate connection to their original location.');
      if((!last||directory)&&!stat.isDirectory())throw new Error('That relative folder does not exist.');
      const real=await fs.realpath(target);if(!inside(folder.root,real)||!samePath(real,target))throw new Error('The requested path leaves the connected folder.');
    }
    return target;
  }
  list(scope,reference,relative='',signal){return this.serial(async()=>{
    signal?.throwIfAborted();const folder=await this.folder(scope,reference),parts=segments(relative,{empty:true}),target=await this.resolve(folder,parts,{directory:true});
    const handle=await fs.opendir(target),entries=[];let truncated=false;
    try{for await(const entry of handle){signal?.throwIfAborted();if(entries.length===200){truncated=true;break;}entries.push({name:entry.name,kind:entry.isSymbolicLink()?'link':entry.isDirectory()?'folder':entry.isFile()?'file':'other'});}}
    finally{await handle.close().catch(()=>{});}
    await this.folder(scope,folder.id);await this.resolve(folder,parts,{directory:true});signal?.throwIfAborted();
    entries.sort((a,b)=>a.kind===b.kind?a.name.localeCompare(b.name):a.kind==='folder'?-1:b.kind==='folder'?1:a.kind.localeCompare(b.kind));
    return {folder:folder.label,relative,entries,truncated};
  });}
  read(scope,reference,relative,signal){return this.serial(async()=>{
    signal?.throwIfAborted();const extension=checkReadableName(relative),document=DOCUMENT_EXTENSIONS.has(extension),limit=extension==='.pdf'?PDF_LIMIT:document?DOCUMENT_LIMIT:LIMIT;const folder=await this.folder(scope,reference),parts=segments(relative),target=await this.resolve(folder,parts);
    const file=await fs.open(target,'r');try{
      const stat=await file.stat({bigint:true});if(!stat.isFile()||stat.nlink!==1n||stat.size>BigInt(limit))throw new Error(extension==='.pdf'?'Choose a regular PDF up to 25 MB, without hard links.':document?'Choose a regular Word or Excel file up to 10 MB, without hard links.':'Choose a regular text file up to 256 KB, without hard links.');
      const bytes=Buffer.alloc(limit+1);let offset=0;
      while(offset<bytes.length){signal?.throwIfAborted();const {bytesRead}=await file.read(bytes,offset,bytes.length-offset,null);if(!bytesRead)break;offset+=bytesRead;}
      if(offset>limit)throw new Error(extension==='.pdf'?'The selected PDF exceeds 25 MB.':document?'The selected document exceeds 10 MB.':'The selected text file exceeds 256 KB.');
      await this.folder(scope,folder.id);await this.resolve(folder,parts);const current=await fs.lstat(target,{bigint:true});
      if(identity(current)!==identity(stat)||current.size!==stat.size||current.mtimeNs!==stat.mtimeNs||BigInt(offset)!==stat.size)throw new Error('The file changed while it was being read. Try again.');
      if(document){
        const full=extractDocumentText(extension,bytes.subarray(0,offset));signal?.throwIfAborted();
        const text=full.length>LIMIT?full.slice(0,LIMIT)+'\n[Text limited to 256,000 characters]':full;
        return {name:parts.at(-1),relative,folderId:folder.id,folder:folder.label,size:offset,text,document:extension.slice(1)};
      }
      const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,offset));if(text.includes('\0'))throw new Error('This appears to be a binary file. Choose a UTF-8 text file.');signal?.throwIfAborted();
      return {name:parts.at(-1),relative,folderId:folder.id,folder:folder.label,size:offset,text};
    }finally{await file.close();}
  });}
  create(scope,reference,relative,text,signal){return this.serial(async()=>{
    if(typeof text!=='string'||!text.trim()||Buffer.byteLength(text)>LIMIT||text.includes('\0'))throw new Error('Enter text up to 256 KB.');
    signal?.throwIfAborted();checkTextName(relative);const folder=await this.folder(scope,reference);requireFolderCreate(folder);
    const parts=segments(relative),parent=parts.slice(0,-1);await this.resolve(folder,parent,{directory:true});
    const target=await this.resolve(folder,parts,{missingLeaf:true});await this.folder(scope,folder.id);signal?.throwIfAborted();
    let file;try{file=await fs.open(target,'wx+');}catch(error){if(error.code==='EEXIST')throw new Error('That filename already exists. Choose another name; existing files are never replaced.');throw error;}
    // Once an exclusive create starts, finish and verify it. Revocation waits for
    // this operation; queued/new operations observe the updated grant afterwards.
    try{await file.writeFile(text,'utf8');await file.sync();await this.resolve(folder,parent,{directory:true});const stat=await file.stat({bigint:true}),current=await fs.lstat(target,{bigint:true});
      if(!inside(folder.root,await fs.realpath(target))||current.isSymbolicLink()||identity(current)!==identity(stat))throw new Error('The output location changed while writing. Inspect the connected folder.');
      const expected=Buffer.from(text),actual=Buffer.alloc(expected.length+1);const {bytesRead}=await file.read(actual,0,actual.length,0);
      if(bytesRead!==expected.length||!actual.subarray(0,bytesRead).equals(expected))throw new Error('The new file could not be verified. Inspect it before retrying.');
      return {folder:folder.label,name:relative,size:bytesRead,created:true};
    }finally{await file.close();}
  });}
}
module.exports={FolderAccess,segments,requireFolderCreate,MODES,inside,samePath};
