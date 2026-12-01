'use strict';
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
const test=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {FolderAccess}=require('../src/core/folder-access.cjs');
const {FileOperations}=require('../src/core/file-operations.cjs');
const {rotate,resize,flatten,parseImageCommand}=require('../src/core/images.cjs');
const {parseIntent}=require('../src/core/intent.cjs');
const {validateAction,validateActionResult,actionReview}=require('../src/core/action-registry.cjs');

// A stand-in codec: "PNG"/"JPG" tag, width, height, then raw pixels. The real app uses
// Electron's nativeImage (checked by scripts/electron-image-check.cjs).
const codec={
  decode(b){const tag=b.subarray(0,3).toString();if(tag!=='PNG'&&tag!=='JPG')throw Object.assign(new Error('This picture couldn’t be opened.'),{notStarted:true});return {width:b.readUInt16LE(3),height:b.readUInt16LE(5),bitmap:Buffer.from(b.subarray(7)),tag};},
  encode({width,height,bitmap},format){const h=Buffer.alloc(7);h.write(format==='png'?'PNG':'JPG');h.writeUInt16LE(width,3);h.writeUInt16LE(height,5);return Buffer.concat([h,bitmap]);},
};
// 3x2 picture, each pixel's first byte is its index so moves are easy to follow.
const picture=(w=3,h=2,alpha=255)=>{const b=Buffer.alloc(w*h*4);for(let i=0;i<w*h;i++){b[i*4]=i;b[i*4+1]=10;b[i*4+2]=20;b[i*4+3]=alpha;}return {width:w,height:h,bitmap:b};};
const ids=img=>Array.from({length:img.width*img.height},(_,i)=>img.bitmap[i*4]);

test('English and Greek picture requests',()=>{
  const cases=[
    ['Rotate photo.jpg',{edit:'rotate',name:'photo.jpg',degrees:90}],['Rotate IMG_1234.JPG 90 degrees left',{edit:'rotate',name:'IMG_1234.JPG',degrees:270}],
    ['Rotate the picture beach.png upside down',{edit:'rotate',name:'beach.png',degrees:180}],['Rotate scan.jpg in Work 180 degrees',{edit:'rotate',name:'scan.jpg',folder:'Work',degrees:180}],
    ['Γύρισε τη φωτογραφία παραλία.jpg αριστερά',{edit:'rotate',name:'παραλία.jpg',degrees:270}],['Περιέστρεψε το scan.png δεξιά',{edit:'rotate',name:'scan.png',degrees:90}],
    ['Resize photo.jpg to 800 pixels wide',{edit:'resize',name:'photo.jpg',width:800}],['Resize photo.jpg to 1920x1080',{edit:'resize',name:'photo.jpg',width:1920,height:1080}],
    ['Shrink logo.png to 50%',{edit:'resize',name:'logo.png',percent:50}],['Make photo.jpg half size',{edit:'resize',name:'photo.jpg',percent:50}],
    ['Resize photo.jpg in Holiday to 600px tall',{edit:'resize',name:'photo.jpg',folder:'Holiday',height:600}],
    ['Άλλαξε μέγεθος στο photo.jpg σε 800 pixels',{edit:'resize',name:'photo.jpg',width:800}],
    ['Convert logo.png to JPG',{edit:'convert',name:'logo.png',format:'jpeg'}],['Save scan.jpg as PNG',{edit:'convert',name:'scan.jpg',format:'png'}],
    ['Μετάτρεψε το logo.png σε JPEG',{edit:'convert',name:'logo.png',format:'jpeg'}],
  ];
  for(const [text,want] of cases){const got=parseIntent(text);assert.deepEqual(got,{type:'files',op:'image',...want},text);validateAction(got);assert.ok(actionReview(got).data,text);}
  assert.equal(parseIntent('Convert photo.heic to JPG').type,'clarify');
  assert.equal(parseIntent('Rename photo.jpg to Beach').op,'rename');
  assert.equal(parseImageCommand('Rotate the screen'),null);
  for(const bad of [{type:'files',op:'image',name:'a.jpg',edit:'rotate',degrees:45},{type:'files',op:'image',name:'a.jpg',edit:'resize'},{type:'files',op:'image',name:'a.jpg',edit:'resize',percent:50,width:10},{type:'files',op:'image',name:'a.exe',edit:'convert',format:'png'},{type:'files',op:'image',name:'a.jpg',edit:'blur'}])
    assert.throws(()=>validateAction(bad).op&&require('../src/core/file-operations.cjs').validateFileStep(bad),JSON.stringify(bad));
});

test('pixels rotate, resize and flatten correctly',()=>{
  const p=picture();// 0 1 2 / 3 4 5
  const r90=rotate(p,90);assert.deepEqual([r90.width,r90.height],[2,3]);assert.deepEqual(ids(r90),[3,0,4,1,5,2]);
  const r270=rotate(p,270);assert.deepEqual(ids(r270),[2,5,1,4,0,3]);
  assert.deepEqual(ids(rotate(p,180)),[5,4,3,2,1,0]);
  assert.deepEqual(ids(rotate(rotate(rotate(rotate(p,90),90),90),90)),ids(p));
  const half=resize(picture(4,4),2,2);assert.deepEqual([half.width,half.height],[2,2]);assert.equal(half.bitmap[0],Math.round((0+1+4+5)/4));
  const big=resize(picture(2,2),4,4);assert.deepEqual([big.width,big.height],[4,4]);assert.equal(big.bitmap[0],0);assert.equal(big.bitmap[(15)*4],3);
  const flat=flatten(picture(1,1,0));assert.deepEqual([...flat.bitmap],[255,255,255,255]);
});

async function setup(t,mode='create'){
  const temp=makeTempDir('images');t.after(()=>removeTempDir(temp));
  const root=path.join(temp,'Holiday');await fs.mkdir(root);
  const data=new Map(),access=new FolderAccess({load:async id=>structuredClone(data.get(id)||null),save:async(id,v)=>data.set(id,structuredClone(v))});
  await access.connect('local',{root,name:'Holiday',mode});
  const trashed=[];const ops=new FileOperations({access,images:codec,trash:async f=>{trashed.push(f);await fs.rm(f);}});
  return {root:await fs.realpath(root),ops,trashed};
}

test('edits save a new picture beside the original and never replace anything',async t=>{
  const {root,ops,trashed}=await setup(t);
  const original=codec.encode(picture(),'jpeg');await fs.writeFile(path.join(root,'beach.jpg'),original);
  let r=await ops.run('local',{type:'files',op:'image',name:'beach.jpg',edit:'rotate',degrees:90});
  assert.match(r.message,/Rotated beach\.jpg 90° to the right\. Saved as “beach \(rotated right\)\.jpg”/);
  validateActionResult('files',r,{type:'files',op:'image',name:'beach.jpg',edit:'rotate',degrees:90});
  const rotated=codec.decode(await fs.readFile(path.join(root,'beach (rotated right).jpg')));assert.deepEqual([rotated.width,rotated.height],[2,3]);assert.equal(rotated.tag,'JPG');
  assert.ok((await fs.readFile(path.join(root,'beach.jpg'))).equals(original),'original unchanged');
  r=await ops.run('local',{type:'files',op:'image',name:'beach.jpg',edit:'rotate',degrees:90});
  assert.match(r.message,/beach \(rotated right\) \(2\)\.jpg/,'a second run never overwrites the first');
  r=await ops.run('local',{type:'files',op:'image',name:'beach.jpg',edit:'resize',percent:200});assert.match(r.message,/from 3×2 to 6×4.*beach \(6x4\)\.jpg/);
  r=await ops.run('local',{type:'files',op:'image',name:'beach.jpg',edit:'convert',format:'png'});assert.match(r.message,/Converted beach\.jpg to PNG\. Saved as “beach\.png”/);
  assert.equal(codec.decode(await fs.readFile(path.join(root,'beach.png'))).tag,'PNG');
  await assert.rejects(ops.run('local',{type:'files',op:'image',name:'beach.png',edit:'convert',format:'png'}),/already a PNG/);
  await assert.rejects(ops.run('local',{type:'files',op:'image',name:'beach.jpg',edit:'resize',width:30000}),/./);
  // Undo sends the last new picture to the Recycle Bin.
  r=await ops.run('local',{type:'files',op:'undo'});assert.equal(trashed.length,1);assert.match(trashed[0],/beach\.png$/);
  await fs.writeFile(path.join(root,'broken.jpg'),'not a picture');
  await assert.rejects(ops.run('local',{type:'files',op:'image',name:'broken.jpg',edit:'rotate',degrees:90}),/couldn’t be opened/);
});

test('read-only folders are not edited',async t=>{
  const {root,ops}=await setup(t,'read');await fs.writeFile(path.join(root,'a.png'),codec.encode(picture(),'png'));
  await assert.rejects(ops.run('local',{type:'files',op:'image',name:'a.png',edit:'rotate',degrees:90}),/read only|Read & create/);
  assert.deepEqual((await fs.readdir(root)).sort(),['a.png']);
});
