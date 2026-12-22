'use strict';
// "Click Archive" when the app doesn't tell Windows what its buttons are called
// (custom-drawn apps, some games and Electron apps, remote desktops). UI Automation is
// asked first; only when it finds nothing does Talby read the window's own pixels with
// the OCR engine built into Windows, find the words on screen, and click their middle.
// The capture stays on this PC and is deleted right after reading. The helper clicks
// only if the same window is still in front, the point is inside it, and the spot is
// not a password field.
const fold=t=>String(t||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase()
  .replace(/[“”"'‘’.,:;!?…()[\]{}<>|*_]+/g,' ').replace(/\s+/g,' ').trim();

// Every place where the words of `name` appear in order, on one OCR line.
// Returns [{text, box:{x,y,width,height}, exact}] in image pixels, exact matches first.
// The reader sometimes cuts one row of text into columns ("Pricing", "starts here"). Pieces on the same row, a few spaces apart, are one row again.
function joinRows(lines){
  const rows=[];
  const parts=(Array.isArray(lines)?lines:[]).map(l=>(l?.words||[]).filter(w=>w.width>0&&w.height>0)).filter(w=>w.length).map(words=>{const x=Math.min(...words.map(w=>w.x)),y=Math.min(...words.map(w=>w.y));return {words,x,y,right:Math.max(...words.map(w=>w.x+w.width)),bottom:Math.max(...words.map(w=>w.y+w.height))};}).sort((a,b)=>a.x-b.x);
  for(const p of parts){
    const h=p.bottom-p.y,row=rows.find(r=>{const tall=Math.max(h,r.bottom-r.y),shared=Math.min(r.bottom,p.bottom)-Math.max(r.y,p.y);return shared>tall*.5&&p.x>=r.right-tall*.3&&p.x-r.right<tall*1.6;});
    if(!row)rows.push({...p,words:[...p.words]});
    else{row.words.push(...p.words);row.right=Math.max(row.right,p.right);row.y=Math.min(row.y,p.y);row.bottom=Math.max(row.bottom,p.bottom);}
  }
  return rows.sort((a,b)=>a.y-b.y||a.x-b.x).map(r=>({words:r.words}));
}
function findWords(lines,name){
  const whole=wordsIn(lines,name);
  return whole.length?whole:wordsIn(joinRows(lines),name);
}
function wordsIn(lines,name){
  const want=fold(name).split(' ').filter(Boolean);
  if(!want.length||want.length>8)return [];
  const found=[];
  for(const line of Array.isArray(lines)?lines:[]){
    const words=(line?.words||[]).map(w=>({...w,key:fold(w.text)})).filter(w=>w.key&&w.width>0&&w.height>0);
    for(let i=0;i+want.length<=words.length;i++){
      const run=words.slice(i,i+want.length);
      // OCR may glue punctuation to a word ("Save…", "Archive:") but never changes the letters.
      if(!run.every((w,k)=>w.key===want[k]))continue;
      const x=Math.min(...run.map(w=>w.x)),y=Math.min(...run.map(w=>w.y));
      const right=Math.max(...run.map(w=>w.x+w.width)),bottom=Math.max(...run.map(w=>w.y+w.height));
      found.push({text:run.map(w=>w.text).join(' '),box:{x,y,width:right-x,height:bottom-y},exact:words.length===want.length});
    }
  }
  // A line that is only the label (a button) beats the same words inside a sentence.
  return found.sort((a,b)=>Number(b.exact)-Number(a.exact)||a.box.y-b.box.y||a.box.x-b.box.x);
}

// The middle of a box in the picture, as a point on the screen. The picture is the
// window's own capture, so it is scaled to the window's frame in physical pixels.
function toScreen(box,image,bounds){
  if(!(image?.width>0&&image?.height>0&&bounds?.width>0&&bounds?.height>0))throw new Error('The window picture has no size.');
  const sx=bounds.width/image.width,sy=bounds.height/image.height;
  const x=Math.round(bounds.x+(box.x+box.width/2)*sx),y=Math.round(bounds.y+(box.y+box.height/2)*sy);
  if(x<bounds.x||y<bounds.y||x>=bounds.x+bounds.width||y>=bounds.y+bounds.height)throw new Error('That text is outside the window.');
  return {x,y};
}

// deps: {front()->window {handle,bounds,app,pid}, capture(window)->{file,cleanup}, ocr(file)->{width,height,lines}, click({x,y,handle})->{window}, talbyPid}
async function clickBySight(name,{pick,how,front,capture,ocr,click,talbyPid,signal}={}){
  const window=await front();
  if(!window||window.pid===talbyPid)throw Object.assign(new Error('Click into the app you want first, then say it by voice.'),{notStarted:true});
  const shot=await capture(window);
  let read;try{read=await ocr(shot.file,{signal});}finally{await shot.cleanup?.().catch?.(()=>{});}
  signal?.throwIfAborted?.();
  const matches=findWords(read?.lines,name);
  if(!matches.length)throw Object.assign(new Error(`I couldn’t find “${name}” in this window, by name or on screen. Say it exactly as it’s written.`),{notStarted:true,code:'not_found',seen:(read?.lines||[]).map(l=>(l.words||[]).map(w=>w.text).join(' ')).join(' / ').slice(0,200),frontApp:window.app||'',pictureSize:`${read?.width}x${read?.height}`});
  if(matches.length>1&&!pick&&!(matches[0].exact&&!matches[1].exact))
    return {choices:matches.slice(0,9).map(m=>({name:m.text,kind:'Text on screen'})),total:matches.length,window};
  if(pick&&pick>matches.length)throw Object.assign(new Error('There aren’t that many matches.'),{notStarted:true});
  const target=matches[pick?pick-1:0],point=toScreen(target.box,{width:read.width,height:read.height},window.bounds);
  const done=await click({...point,handle:window.handle,...(how?{how}:{})});
  return {window:done?.window||window,clicked:target.text,kind:'Text on screen',point,verified:false,sight:true};
}

module.exports={fold,findWords,joinRows,toScreen,clickBySight};
