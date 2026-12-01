'use strict';
require('./link-guard.cjs').assertPackageClean(); // refuse to run if a link points outside the Talby folder
const {makeTempDir,removeTempDir,copyTree}=require('./safe-temp.cjs');
// Picture editing with the real Electron image codec (nativeImage), not a stand-in.
// It builds PNG and JPEG files, then rotates, resizes and converts them through the same
// FileOperations path the app uses, in a temporary connected folder.
// Usage: node scripts/electron-image-check.cjs   (on Linux without a display: xvfb-run -a ...)
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const ROOT=path.resolve(__dirname,'..');
const dir=makeTempDir('image-check');
const core=p=>JSON.stringify(path.join(ROOT,'src','core',p));
fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({name:'talby-image-check',main:'main.cjs'}));
fs.writeFileSync(path.join(dir,'main.cjs'),`
const {app,nativeImage}=require('electron');const fs=require('node:fs'),path=require('node:path');
const {createImageCodec}=require(${core('image-codec.cjs')});const {FolderAccess}=require(${core('folder-access.cjs')});const {FileOperations}=require(${core('file-operations.cjs')});
const results=[];const check=async(name,fn)=>{try{await fn();results.push(['PASS',name]);}catch(e){results.push(['FAIL',name,e.message]);}};
const ok=(v,m)=>{if(!v)throw new Error(m);};
app.whenReady().then(async()=>{
  const codec=createImageCodec(nativeImage);const root=path.join(${JSON.stringify(dir)},'Pictures');fs.mkdirSync(root);
  // 40x20: left half red, right half blue, opaque. Bitmap order is B,G,R,A.
  const w=40,h=20,px=Buffer.alloc(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;if(x<20){px[i+2]=255;}else{px[i]=255;}px[i+3]=255;}
  fs.writeFileSync(path.join(root,'flag.png'),codec.encode({width:w,height:h,bitmap:px},'png'));
  fs.writeFileSync(path.join(root,'flag.jpg'),codec.encode({width:w,height:h,bitmap:px},'jpeg'));
  // Half-transparent picture for the JPEG conversion.
  const t=Buffer.alloc(4*4*4);for(let i=0;i<16;i++){t[i*4+3]=0;}fs.writeFileSync(path.join(root,'clear.png'),codec.encode({width:4,height:4,bitmap:t},'png'));
  const data=new Map(),access=new FolderAccess({load:async id=>data.get(id)||null,save:async(id,v)=>data.set(id,JSON.parse(JSON.stringify(v)))});
  await access.connect('local',{root,name:'Pictures',mode:'create'});
  const ops=new FileOperations({access,images:codec});const run=a=>ops.run('local',{type:'files',op:'image',...a});
  const at=(img,x,y)=>{const i=(y*img.width+x)*4;return [img.bitmap[i+2],img.bitmap[i+1],img.bitmap[i]];};
  const red=c=>c[0]>200&&c[2]<60,blue=c=>c[2]>200&&c[0]<60;
  await check('PNG decodes at its real size',()=>{const img=codec.decode(fs.readFileSync(path.join(root,'flag.png')));ok(img.width===40&&img.height===20,'size '+img.width+'x'+img.height);ok(red(at(img,5,5))&&blue(at(img,35,5)),'colours');});
  await check('Rotate right: red half ends up on top, original unchanged',async()=>{const before=fs.readFileSync(path.join(root,'flag.png'));const r=await run({name:'flag.png',edit:'rotate',degrees:90});const img=codec.decode(fs.readFileSync(path.join(root,'flag (rotated right).png')));ok(img.width===20&&img.height===40,'size');ok(red(at(img,10,5))&&blue(at(img,10,35)),'colours '+at(img,10,5)+' / '+at(img,10,35));ok(fs.readFileSync(path.join(root,'flag.png')).equals(before),'original changed');ok(/Saved as/.test(r.message),r.message);});
  await check('Rotate left on a JPEG keeps it a JPEG',async()=>{await run({name:'flag.jpg',edit:'rotate',degrees:270});const file=fs.readFileSync(path.join(root,'flag (rotated left).jpg'));ok(file[0]===0xff&&file[1]===0xd8,'not a JPEG');const img=codec.decode(file);ok(img.width===20&&img.height===40,'size');ok(blue(at(img,10,5))&&red(at(img,10,35)),'colours '+at(img,10,5)+' / '+at(img,10,35));});
  await check('Resize to 50% and to a width',async()=>{await run({name:'flag.png',edit:'resize',percent:50});let img=codec.decode(fs.readFileSync(path.join(root,'flag (20x10).png')));ok(img.width===20&&img.height===10,'50%');ok(red(at(img,2,2))&&blue(at(img,17,2)),'colours');await run({name:'flag.png',edit:'resize',width:100});img=codec.decode(fs.readFileSync(path.join(root,'flag (100x50).png')));ok(img.width===100&&img.height===50,'width');});
  await check('Convert PNG to JPEG and JPEG to PNG',async()=>{await run({name:'clear.png',edit:'convert',format:'jpeg'});const j=fs.readFileSync(path.join(root,'clear.jpg'));ok(j[0]===0xff&&j[1]===0xd8,'jpeg magic');const img=codec.decode(j);const c=at(img,1,1);ok(c.every(v=>v>240),'transparent became white: '+c);
    fs.renameSync(path.join(root,'flag.jpg'),path.join(root,'photo.jpg'));await run({name:'photo.jpg',edit:'convert',format:'png'});const p=fs.readFileSync(path.join(root,'photo.png'));ok(p.subarray(1,4).toString()==='PNG','png magic');});
  await check('A damaged picture is refused',async()=>{fs.writeFileSync(path.join(root,'bad.jpg'),'nope');let refused=false;try{await run({name:'bad.jpg',edit:'rotate',degrees:90});}catch(e){refused=/couldn’t be opened/.test(e.message);}ok(refused,'not refused');});
  for(const r of results)console.log(r.join('  '));console.log(results.filter(r=>r[0]==='PASS').length+'/'+results.length+' image checks passed');
  app.exit(results.every(r=>r[0]==='PASS')?0:1);
});`);
const electron=process.env.TALBY_ELECTRON||require('electron');
const out=spawnSync(electron,[dir,'--no-sandbox','--disable-gpu'],{encoding:'utf8',timeout:60000});
process.stdout.write((out.stdout||'').split('\n').filter(l=>/PASS|FAIL|image checks/.test(l)).join('\n')+'\n');
if(out.status!==0)process.stderr.write((out.stderr||'').split('\n').filter(l=>!/ERROR:|dbus|Fontconfig/.test(l)).slice(0,20).join('\n'));
removeTempDir(dir);
process.exit(out.status===0?0:1);
