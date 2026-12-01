'use strict';
// Rotate, resize and convert pictures in connected folders. The result is always a new file
// next to the original ("photo (rotated).jpg"); the original is never changed or replaced.
// Pixels are handled here as 4-byte-per-pixel bitmaps; decoding and encoding PNG/JPEG is done
// by a codec passed in (Electron's nativeImage in the app; see image-codec.cjs).

const EDITS=Object.freeze(['rotate','resize','convert']);
const FORMATS=Object.freeze({png:'.png',jpeg:'.jpg'});
const INPUTS=Object.freeze(['.png','.jpg','.jpeg']);
const LIMITS=Object.freeze({bytes:50*1024*1024,pixels:80e6,side:20000});
const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();

// ---- Parsing ------------------------------------------------------------------
const NAME=String.raw`["“]?(.{1,120}?\.(?:png|jpe?g|gif|webp|heic|bmp|tiff?))["”]?`;
const IN=String.raw`(?:\s+(?:in|from|στον φακελο|στο φακελο|απο τον φακελο|στο)\s+(?:the |my )?(?:folder )?["“]?(.{1,60}?)["”]?)?`;
const ROT=new RegExp(String.raw`^(?:rotate|turn|γυρισε|περιστρεψε|περιεστρεψε)\s+(?:the |my |this |την |το |τη )?(?:photo |picture |image |φωτογραφια |εικονα )?${NAME}${IN}(?:\s+(?:by\s+)?(90|180|270)(?:\s*(?:degrees?|°|μοιρες))?)?(?:\s+(?:to the\s+)?(left|right|clockwise|counter-?clockwise|anti-?clockwise|upside down|αριστερα|δεξια|αναποδα))?$`,'i');
const RES=new RegExp(String.raw`^(?:resize|scale|shrink|make|αλλαξε (?:το )?μεγεθος (?:στο |στην |της |του )?|μικρυνε)\s*(?:the |my |this |την |το |τη )?(?:photo |picture |image |φωτογραφια |εικονα )?${NAME}${IN}\s+(?:(?:to|down to|σε|στο|στα)\s+)?(?:(\d{1,5})\s*[x×]\s*(\d{1,5})|(\d{1,3})\s*%|half(?: (?:the )?size)?|(?:το )?μισο|(\d{1,5})\s*(?:px|pixels?|πιξελ)(?:\s+(wide|across|tall|high|πλατος|υψος))?)(?:\s+smaller)?$`,'i');
const CONV=new RegExp(String.raw`^(?:convert|save|turn|change|μετατρεψε|αποθηκευσε)\s+(?:the |my |this |την |το |τη )?(?:photo |picture |image |φωτογραφια |εικονα )?${NAME}${IN}\s+(?:to|into|as|σε|ως)\s+(?:an? )?(png|jpe?g)(?:\s+(?:file|image|αρχειο))?$`,'i');

function parseImageCommand(text){
  const original=String(text||'').trim().replace(/[.!]+$/,'').replace(/\s+/g,' ');
  const clean=original.split('').map(c=>{const f=fold(c);return f.length===1?f:c.toLowerCase();}).join('');
  const take=(m,i)=>{if(!m[i])return undefined;const at=m.index+m[0].indexOf(m[i]);return original.slice(at,at+m[i].length).trim();};
  let m;
  if((m=ROT.exec(clean))){
    const name=take(m,1),folder=take(m,2);let degrees=m[3]?Number(m[3]):null;const dir=m[4]||'';
    if(/upside|αναποδα/.test(dir))degrees=180;
    else if(/left|counter|anti|αριστερα/.test(dir))degrees=degrees?(360-degrees)%360||180:270;
    else if(!degrees)degrees=90; // "rotate photo.jpg" / "to the right" / "clockwise"
    return unsupported(name)||{type:'files',op:'image',edit:'rotate',name,degrees,...(folder?{folder}:{})};
  }
  if((m=RES.exec(clean))){
    const name=take(m,1),folder=take(m,2);const out={type:'files',op:'image',edit:'resize',name,...(folder?{folder}:{})};
    if(m[3])Object.assign(out,{width:Number(m[3]),height:Number(m[4])});
    else if(m[5])out.percent=Number(m[5]);
    else if(m[6]){if(/tall|high|υψος/.test(m[7]||''))out.height=Number(m[6]);else out.width=Number(m[6]);}
    else out.percent=50;
    return unsupported(name)||out;
  }
  if((m=CONV.exec(clean))){
    const name=take(m,1),folder=take(m,2);const format=/png/.test(m[3])?'png':'jpeg';
    return unsupported(name)||{type:'files',op:'image',edit:'convert',name,format,...(folder?{folder}:{})};
  }
  return null;
}
function unsupported(name){
  const ext=(/\.[a-z]+$/i.exec(name)?.[0]||'').toLowerCase();
  if(INPUTS.includes(ext))return null;
  return {type:'clarify',message:`Talby can rotate, resize and convert PNG and JPEG pictures. ${ext.slice(1).toUpperCase()} isn’t supported yet.`,clarification:{kind:'command'}};
}
function validateImageFields(step,out){
  if(!EDITS.includes(step.edit))throw new Error('Choose rotate, resize or convert.');out.edit=step.edit;
  if(!INPUTS.includes((/\.[a-z]+$/i.exec(out.name||'')?.[0]||'').toLowerCase()))throw new Error('Choose a PNG or JPEG picture.');
  const int=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
  if(step.edit==='rotate'){if(![90,180,270].includes(step.degrees))throw new Error('Rotate by 90, 180 or 270 degrees.');out.degrees=step.degrees;}
  if(step.edit==='resize'){
    const has=['width','height','percent'].filter(k=>step[k]!==undefined);
    if(!has.length)throw new Error('Say the new size, for example “to 800 pixels wide” or “to 50%”.');
    if(step.percent!==undefined){if(has.length>1||!int(step.percent,1,400))throw new Error('Choose a size from 1% to 400%.');out.percent=step.percent;}
    if(step.width!==undefined){if(!int(step.width,1,LIMITS.side))throw new Error('Choose a width up to 20,000 pixels.');out.width=step.width;}
    if(step.height!==undefined){if(!int(step.height,1,LIMITS.side))throw new Error('Choose a height up to 20,000 pixels.');out.height=step.height;}
  }
  if(step.edit==='convert'){if(!Object.hasOwn(FORMATS,step.format))throw new Error('Convert to PNG or JPEG.');out.format=step.format;}
  return out;
}

// ---- Pixels -------------------------------------------------------------------
function rotate({width,height,bitmap},degrees){
  if(degrees===180){const out=Buffer.alloc(bitmap.length);const n=width*height;for(let i=0;i<n;i++)bitmap.copy(out,(n-1-i)*4,i*4,i*4+4);return {width,height,bitmap:out};}
  const out=Buffer.alloc(bitmap.length),W=height,H=width;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    // 90 clockwise: (x,y) -> (height-1-y, x); 270: (x,y) -> (y, width-1-x)
    const nx=degrees===90?height-1-y:y,ny=degrees===90?x:width-1-x;
    bitmap.copy(out,(ny*W+nx)*4,(y*width+x)*4,(y*width+x)*4+4);
  }
  return {width:W,height:H,bitmap:out};
}
// Area-averaging when shrinking (no jagged edges), bilinear when enlarging.
function resize({width,height,bitmap},W,H){
  const out=Buffer.alloc(W*H*4);
  if(W<=width&&H<=height){
    const sx=width/W,sy=height/H;
    for(let y=0;y<H;y++){const y0=Math.floor(y*sy),y1=Math.max(y0+1,Math.floor((y+1)*sy));
      for(let x=0;x<W;x++){const x0=Math.floor(x*sx),x1=Math.max(x0+1,Math.floor((x+1)*sx));const acc=[0,0,0,0];let n=0;
        for(let yy=y0;yy<y1&&yy<height;yy++)for(let xx=x0;xx<x1&&xx<width;xx++){const i=(yy*width+xx)*4;acc[0]+=bitmap[i];acc[1]+=bitmap[i+1];acc[2]+=bitmap[i+2];acc[3]+=bitmap[i+3];n++;}
        const o=(y*W+x)*4;for(let c=0;c<4;c++)out[o+c]=Math.round(acc[c]/n);}}
    return {width:W,height:H,bitmap:out};
  }
  for(let y=0;y<H;y++){const fy=Math.min(height-1,Math.max(0,(y+0.5)*height/H-0.5)),y0=Math.floor(fy),y1=Math.min(height-1,y0+1),ty=fy-y0;
    for(let x=0;x<W;x++){const fx=Math.min(width-1,Math.max(0,(x+0.5)*width/W-0.5)),x0=Math.floor(fx),x1=Math.min(width-1,x0+1),tx=fx-x0;
      const o=(y*W+x)*4;for(let c=0;c<4;c++){const p=(xx,yy)=>bitmap[(yy*width+xx)*4+c];out[o+c]=Math.round(p(x0,y0)*(1-tx)*(1-ty)+p(x1,y0)*tx*(1-ty)+p(x0,y1)*(1-tx)*ty+p(x1,y1)*tx*ty);}}}
  return {width:W,height:H,bitmap:out};
}
// JPEG has no transparency: transparent areas become white, as most viewers show them.
// Bitmaps are premultiplied (colour already scaled by alpha), so white shows through as 255-alpha.
function flatten({width,height,bitmap}){
  const out=Buffer.from(bitmap);for(let i=0;i<out.length;i+=4){const a=out[i+3];if(a===255)continue;const add=255-a;out[i]=Math.min(255,out[i]+add);out[i+1]=Math.min(255,out[i+1]+add);out[i+2]=Math.min(255,out[i+2]+add);out[i+3]=255;}
  return {width,height,bitmap:out};
}
function targetSize(a,width,height){
  let W,H;
  if(a.percent){W=Math.round(width*a.percent/100);H=Math.round(height*a.percent/100);}
  else if(a.width&&a.height){W=a.width;H=a.height;}
  else if(a.width){W=a.width;H=Math.round(height*a.width/width);}
  else{H=a.height;W=Math.round(width*a.height/height);}
  W=Math.max(1,W);H=Math.max(1,H);
  if(W>LIMITS.side||H>LIMITS.side||W*H>LIMITS.pixels)throw Object.assign(new Error('That size is too large. Choose up to 20,000 pixels on a side.'),{notStarted:true});
  return [W,H];
}
// Applies one edit. Returns {image, format, suffix} for the new file.
function editImage(image,a,sourceExt){
  const source=sourceExt==='.png'?'png':'jpeg';
  if(a.edit==='rotate')return {image:rotate(image,a.degrees),format:source,suffix:a.degrees===180?'rotated 180':a.degrees===90?'rotated right':'rotated left'};
  if(a.edit==='resize'){const [W,H]=targetSize(a,image.width,image.height);return {image:resize(image,W,H),format:source,suffix:`${W}x${H}`};}
  if(source===a.format)throw Object.assign(new Error(`It’s already a ${a.format==='png'?'PNG':'JPEG'} file.`),{notStarted:true});
  return {image:a.format==='jpeg'?flatten(image):image,format:a.format,suffix:null};
}

module.exports={EDITS,FORMATS,INPUTS,LIMITS,parseImageCommand,validateImageFields,rotate,resize,flatten,targetSize,editImage};
