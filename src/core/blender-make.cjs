'use strict';
// “Make me a … in Blender” (CAT-A549): the AI gives measurements only; Talby's fixed script builds them.
const fs=require('node:fs'),path=require('node:path');
const wants=text=>/\bblender\b/i.test(text)&&/\b(?:make|create|model|design|build|sculpt)\b/i.test(text)&&String(text).length<=400;
const triple={type:'array',minItems:3,maxItems:3,items:{type:'number'}};
const SCHEMA={type:'object',required:['name','note','parts'],properties:{name:{type:'string'},note:{type:'string'},parts:{type:'array',minItems:1,maxItems:60,items:{type:'object',required:['op','shape','size','at'],properties:{
  op:{type:'string',enum:['add','cut']},shape:{type:'string',enum:['box','cylinder','sphere']},size:triple,at:triple,corner:{type:'number'}}}}}};
const messages=request=>[{role:'system',content:'You design one 3D object as simple solid parts, in millimetres, Z up, centred on the origin. Reply only with JSON {"name":"...","note":"one short sentence saying which real model and measurements you assumed","parts":[{"op":"add"|"cut","shape":"box"|"cylinder"|"sphere","size":[x,y,z],"at":[x,y,z],"corner":0}]}. The first part is added and the rest are joined to it or cut from it in order. "size" is the full width, depth and height; "at" is the centre; "corner" rounds a box\'s upright edges by that radius. A cylinder stands along Z. Make cuts slightly larger than the wall so they go through. Use real dimensions of real products as well as you know them. At most 60 parts.'},
  {role:'user',content:`Object asked for: ${String(request).slice(0,400)}`}];
const nums=(v,lo,hi)=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&n>=lo&&n<=hi);
// Only these numbers and words ever reach the script.
function parseSpec(raw){
  let d;try{d=JSON.parse(String(raw).match(/\{[\s\S]*\}/)[0]);}catch{return null;}
  if(!Array.isArray(d.parts)||!d.parts.length||d.parts.length>60||d.parts[0]?.op!=='add')return null;
  const parts=[];
  for(const p of d.parts){
    if(!p||!['add','cut'].includes(p.op)||!['box','cylinder','sphere'].includes(p.shape)||!nums(p.size,0.1,3000)||!nums(p.at,-3000,3000))return null;
    parts.push({op:p.op,shape:p.shape,size:p.size,at:p.at,corner:Number.isFinite(p.corner)&&p.corner>0?Math.min(p.corner,1500):0});
  }
  const text=(v,max)=>String(v||'').replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,max);
  return {name:text(d.name,50)||'Object',note:text(d.note,200),parts};
}
// Blender installs under its version number; the newest wins.
function findBlender(env=process.env,exists=fs.existsSync,list=fs.readdirSync){
  for(const root of [env.ProgramFiles,env['ProgramFiles(x86)']].filter(Boolean)){
    const base=path.join(root,'Blender Foundation');let names=[];try{names=list(base);}catch{}
    for(const name of names.sort((a,b)=>b.localeCompare(a,undefined,{numeric:true}))){const exe=path.join(base,name,'blender.exe');if(exists(exe))return exe;}
    const steam=path.join(root,'Steam','steamapps','common','Blender','blender.exe');if(exists(steam))return steam;
  }
  return null;
}
async function make({request,ask,dir,exe,start,web=async()=>{},signal}){
  const none=message=>({message,evidence:{state:'unchanged',method:'local-state'}});
  const spec=parseSpec(await ask(messages(request),SCHEMA))||parseSpec(await ask(messages(request),SCHEMA));
  if(!spec)return none('The AI couldn’t turn that into measurements. Say what it is and roughly how big.');
  signal?.throwIfAborted?.();
  // No Blender: it has no browser version, so say so, open a free one that does, and hand over the measurements (CAT-A550).
  if(!exe){await web('https://www.tinkercad.com/');
    const rows=spec.parts.slice(0,12).map((p,i)=>`${i+1}. ${p.op==='cut'?'Hole':'Solid'} ${p.shape}: ${p.size.join(' × ')} mm at ${p.at.join(', ')}`).join('\n');
    return {message:`Blender isn’t on this PC and has no browser version, so I can’t build it there. I opened Tinkercad, a free 3D tool in your browser. Sign in yourself; I never type passwords.\n\nShapes to make “${spec.name}”:\n${rows}\n\n_Or install Blender from blender.org and ask again: then I build it for you._`,evidence:{state:'handoff',method:'shell-open'}};}
  fs.mkdirSync(dir,{recursive:true});const script=path.join(dir,'build.py'),data=path.join(dir,'shape.json');
  fs.writeFileSync(script,fs.readFileSync(path.join(__dirname,'blender-build.py')));fs.writeFileSync(data,JSON.stringify(spec));
  await start(exe,['--python',script,'--',data]);
  return {used:'cloud',message:`Opening Blender with “${spec.name}”, ${spec.parts.length} part${spec.parts.length===1?'':'s'}, in millimetres.${spec.note?` ${spec.note}`:''}\n\n_The sizes are the AI’s best knowledge: measure before you print._`,evidence:{state:'handoff',method:'shell-open'}};
}
module.exports={wants,messages,parseSpec,findBlender,make,SCHEMA};
