'use strict';
// Screenshots the person asks for: the whole screen (the display under the pointer)
// or one app's window. Talby hides its own windows while capturing, saves a new PNG
// in Pictures\Screenshots, never overwrites a file, and reads the file back before
// saying it is saved. Nothing is captured unless the person asks, and nothing is sent.
const path=require('node:path');
const fsp=require('node:fs/promises');

const PNG=Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);
const SCREEN=/^snip(?: (?:my |the )?(?:whole |entire |full )?screen)?(?: now| please)?$|^(?:take|grab|capture|make|get)(?: me)?(?: a| an)? (?:screen ?shot|screen capture|screen grab|snapshot of (?:my |the )?screen|picture of (?:my |the )?screen)(?: of (?:my |the )?(?:whole |entire |full )?screen)?(?: now| please)?$|^(?:screen ?shot|capture (?:my |the )?(?:whole |entire |full )?screen|print screen)(?: now| please)?$|^(?:βγαλε|τραβα|τραβηξε|κανε|παρε)(?: μου)?(?: ενα| μια)? (?:screenshot|στιγμιοτυπο(?: οθονης)?|φωτογραφια (?:της )?οθονης)(?: της οθονης)?$|^(?:screenshot|στιγμιοτυπο οθονης)$/;
// "capture only Chrome", "screenshot the Spotify window", "τράβα screenshot το Chrome".
const WINDOW=/^(?:(?:take|grab|capture|make|get)(?: me)?(?: a| an)? (?:screen ?shot|screen capture|picture|capture) (?:of )?(?:only )?(?:the )?(.+?)(?: window| app)?|capture (?:only |just )?(?:the )?(.+?)(?: window| app)?|screen ?shot (?:of )?(?:only |just )?(?:the )?(.+?)(?: window| app)?)$|^(?:βγαλε|τραβα|τραβηξε|κανε)(?: μου)?(?: ενα| μια)? (?:screenshot|στιγμιοτυπο) (?:μονο )?(?:το |τον |την |του |της )?(.+?)(?: παραθυρο)?$/;
const SCREEN_WORDS=/^(?:(?:my |the )?(?:whole |entire |full )?(?:screen|desktop|display)|οθονη|οθονης|την οθονη|της οθονης|everything)$/;

// Where a screenshot can be saved besides Pictures\Screenshots (the default).
const SAVE_FOLDERS=Object.freeze(['desktop','documents','downloads','pictures']);
// "… and save it to my desktop", "… to my Documents folder", "… on the desktop".
const SAVE_TO=/(?:,? and| then|,)? (?:save|put|drop|keep) (?:it|that|them|the (?:screen ?shot|picture|capture))(?: (?:to|in|on|into) (?:my |the )?(desktop|documents|downloads|pictures)(?: folder)?)?$|,? (?:and )?(?:save (?:it )?)?(?:to|on|in|into) (?:my |the )?(desktop|documents|downloads|pictures)(?: folder)?$/;
function parseScreenshotCommand(s){
  if(typeof s!=='string')return null;
  s=s.replace(/[.!?;]+$/,'').replace(/\s+/g,' ').trim().replace(/^(?:please |can you |could you |παρακαλω )/,'');
  // A screenshot is always saved, so "and save it" only matters when it names a folder.
  let folder='';const save=s.match(SAVE_TO);
  if(save&&/^(?:take|grab|capture|make|get|snip|screen ?shot|print screen)/.test(s)){folder=save[1]||save[2]||'';s=s.slice(0,save.index).trim();}
  const shot=parseScreenshotOnly(s);
  if(!shot)return null;
  return folder?{...shot,folder}:shot;
}
function parseScreenshotOnly(s){
  if(SCREEN.test(s))return {type:'screenshot',target:'screen'};
  const m=s.match(WINDOW);if(!m)return null;
  const name=(m[1]||m[2]||m[3]||m[4]||'').trim();
  if(!name||SCREEN_WORDS.test(name))return {type:'screenshot',target:'screen'};
  // "capture this idea", "capture the moment": only app-like names are windows.
  if(/\b(?:idea|thought|moment|note|feeling|that|this|it)\b/.test(name)&&!/window/.test(s))return null;
  return {type:'screenshot',target:'window',app:name.slice(0,60)};
}
function validateScreenshotStep(step){
  if(!step||step.type!=='screenshot')return null;
  if(step.folder!==undefined&&!SAVE_FOLDERS.includes(step.folder))throw new Error('Screenshots can be saved to Desktop, Documents, Downloads or Pictures.');
  const where=step.folder?{folder:step.folder}:{};
  const keys=Object.keys(step).filter(k=>!['type','target','folder'].includes(k));
  if(step.target==='screen'){if(keys.length)throw new Error('A screen capture takes no options.');return {type:'screenshot',target:'screen',...where};}
  if(step.target!=='window'||typeof step.app!=='string'||!step.app.trim()||step.app.length>60||/[\x00-\x1f]/.test(step.app)||keys.some(k=>k!=='app'))throw new Error('Name the app to capture in up to 60 characters.');
  return {type:'screenshot',target:'window',app:step.app.trim(),...where};
}

const two=n=>String(n).padStart(2,'0');
function screenshotName(now=new Date(),label=''){
  const stamp=`${now.getFullYear()}-${two(now.getMonth()+1)}-${two(now.getDate())} ${two(now.getHours())}.${two(now.getMinutes())}.${two(now.getSeconds())}`;
  const clean=String(label).replace(/[<>:"/\\|?*\x00-\x1f]/g,'').replace(/\s+/g,' ').trim().slice(0,40);
  return `Talby screenshot ${stamp}${clean?' '+clean:''}`;
}
// Writes a new file (never replacing one) and checks the bytes on disk match.
async function saveScreenshot(png,{dir,now=new Date(),label='',fs=fsp}){
  if(!Buffer.isBuffer(png)||png.length<PNG.length+12||!png.subarray(0,8).equals(PNG))throw new Error('The screenshot could not be captured.');
  await fs.mkdir(dir,{recursive:true});
  const base=screenshotName(now,label);
  for(let i=1;i<=50;i++){
    const file=path.join(dir,`${base}${i>1?` (${i})`:''}.png`);
    try{await fs.writeFile(file,png,{flag:'wx'});}catch(error){if(error.code==='EEXIST')continue;throw error;}
    const back=await fs.readFile(file);
    if(!back.equals(png))throw Object.assign(new Error('The saved screenshot could not be verified.'),{mayHaveRun:true});
    return {file,bytes:back.length};
  }
  throw new Error('Too many screenshots with the same name. Try again in a second.');
}

// Electron's desktopCapturer gives window sources ids like "window:132456:0", where the
// number is the window handle in decimal; the controls helper reports handles in hex.
const handleOf=id=>{const m=String(id).match(/^window:(\d+):/);return m?BigInt(m[1]).toString(16).toUpperCase():null;};

const sizeOf=w=>{const width=Math.round(Number(w?.width)),height=Math.round(Number(w?.height));return width>0&&height>0?{width,height}:null;};
// Largest size that fits inside box while keeping the picture's shape.
const fit=(size,box)=>{const k=Math.min(box.width/size.width,box.height/size.height,1);return {width:Math.max(1,Math.round(size.width*k)),height:Math.max(1,Math.round(size.height*k))};};
// Window thumbnails are scaled to fit thumbnailSize, small windows included, so ask for the
// window's own size (from the controls helper) and never more than the biggest screen.
function windowThumbSize(wanted,screen){
  let cap={width:3840,height:2160};
  try{const all=screen?.getAllDisplays?.()||[];if(all.length)cap={width:Math.max(...all.map(d=>Math.round(d.size.width*(d.scaleFactor||1)))),height:Math.max(...all.map(d=>Math.round(d.size.height*(d.scaleFactor||1))))};}catch{}
  const sizes=(wanted||[]).map(sizeOf).filter(Boolean);
  if(!sizes.length)return cap;
  return {width:Math.min(cap.width,Math.max(...sizes.map(x=>x.width))),height:Math.min(cap.height,Math.max(...sizes.map(x=>x.height)))};
}

// deps: {capturer, screen, hideTalby, windowsFor(app)->[{handle,app}]|null, dir, now, fs, processesFor}
async function takeScreenshot(action,deps){
  const a=validateScreenshotStep(action);
  const {capturer,screen,hideTalby=async()=>()=>{},windowsFor,dir,now=new Date(),fs=fsp}=deps;
  const restore=await hideTalby();
  let image,label='',what;
  try{
    if(a.target==='screen'){
      const display=screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
      const size={width:Math.round(display.size.width*display.scaleFactor),height:Math.round(display.size.height*display.scaleFactor)};
      const sources=await capturer.getSources({types:['screen'],thumbnailSize:size});
      const source=sources.find(s=>String(s.display_id)===String(display.id))||(sources.length===1?sources[0]:null);
      if(!source)throw new Error('Talby could not find the screen to capture.');
      image=source.thumbnail;what='your screen';
    }else{
      const wanted=await windowsFor?.(a.app);
      const sources=await capturer.getSources({types:['window'],thumbnailSize:windowThumbSize(wanted,screen),fetchWindowIcons:false});
      let source=null,match=null;
      if(wanted?.length){const handles=new Set(wanted.map(w=>String(w.handle).toUpperCase()));source=sources.find(s=>handles.has(handleOf(s.id)));
        if(source)match=wanted.find(w=>String(w.handle).toUpperCase()===handleOf(source.id));}
      if(!source&&!wanted?.length){const want=a.app.toLowerCase();source=sources.find(s=>String(s.name).toLowerCase().includes(want));}
      if(!source)throw Object.assign(new Error(`${a.app} isn’t open, or its window is minimized.`),{notStarted:true});
      image=source.thumbnail;label=wanted?.[0]?.label||a.app;what=label;
      // Never save a window bigger than it really is: Windows scales thumbnails up to fit.
      const native=sizeOf(match);
      if(native&&image&&!image.isEmpty()){const got=image.getSize();if(got.width>native.width||got.height>native.height)image=image.resize({...fit(got,native),quality:'best'});}
    }
  }finally{await restore();}
  if(!image||image.isEmpty())throw new Error('Windows returned an empty picture. Try again.');
  const png=image.toPNG(),{width,height}=image.getSize();
  const saved=await saveScreenshot(png,{dir,now,label:a.target==='window'?label:'',fs});
  return {message:`Saved a screenshot of ${what} (${width} × ${height}) to ${path.basename(dir)}: ${path.basename(saved.file)}.`,kind:'screenshot',
    evidence:{state:'verified',method:'file-read-back'}};
}

module.exports={SAVE_FOLDERS,parseScreenshotCommand,validateScreenshotStep,screenshotName,saveScreenshot,takeScreenshot,handleOf,windowThumbSize};
