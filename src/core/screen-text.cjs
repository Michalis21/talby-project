'use strict';
const {clockTime}=require('./clock.cjs');
const {rx}=require('./rx.cjs');
// Text from the screen or from screenshots, read on this PC by the OCR engine built
// into Windows (Windows.Media.Ocr). Nothing is uploaded, no AI model is needed, and a
// capture made only for reading is deleted as soon as its text is out. Three asks:
//   "Read the text on my screen"            -> capture, read, delete the capture
//   "Read the text in my last screenshot"   -> the newest picture in Pictures\Screenshots
//   "Find the screenshot that says invoice" -> search the newest screenshots by their text
const path=require('node:path'),fsp=require('node:fs/promises');
const {execFile}=require('node:child_process'),{promisify}=require('node:util');
const {WarmPowerShell}=require('./warm-powershell.cjs');

const MAX_TEXT=6000,MAX_SEARCH=60,IMAGE=/\.(?:png|jpe?g|bmp)$/i;
const fold=t=>String(t).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();

const SHOT='(?:screen ?shot|screen capture|snip|στιγμιοτυπο|screenshot)';
// Input is accent-free lower case with the final punctuation removed.
function parseScreenTextCommand(s){
  if(typeof s!=='string')return null;
  s=s.replace(/[.!?;]+$/,'').replace(/\s+/g,' ').trim().replace(/^(?:please |can you |could you |παρακαλω )/,'').replace(/ please$/,'');
  const copy=/^(?:copy|grab|αντεγραψε)\b/.test(s);
  let m;
  // Search: "find the screenshot with the invoice number", "search my screenshots for Talby".
  if((m=s.match(rx(`^(?:find|search for|look for|where is|show me) (?:the |my |a |that )?${SHOT}s? (?:with|containing|that (?:says|shows|has|mentions)|which (?:says|shows|has)|about|of|showing|mentioning) (?:the )?(?:text |word |words )?(.+)$`)))
    ||(m=s.match(rx(`^(?:search|look through|go through) (?:my |the )?${SHOT}s? (?:for|to find) (?:the )?(?:text |word |words )?(.+)$`)))
    ||(m=s.match(rx(`^(?:βρες|ψαξε) (?:το |τα |μου )?${SHOT}s? (?:με|που (?:λεει|γραφει|δειχνει|εχει)) (?:το |τη |την |τα )?(.+)$`)))){
    const query=m[1].replace(/^["“'‘]|["”'’]$/g,'').replace(/\s+(?:in it|on it)$/,'').trim();
    if(!query||query.length>80)return {type:'clarify',message:'Say a word or two the screenshot shows, for example “Find the screenshot that says invoice”.'};
    return {type:'screen-text',source:'screenshots',query};
  }
  const READ='(?:read|extract|get|pull|grab|copy|show me|what is|whats|what does|ocr|transcribe|διαβασε|αντεγραψε|βγαλε)';
  // The newest screenshot: "read the text in this screenshot", "copy the text from my last screenshot".
  if(rx(`^${READ}(?: (?:out|me|all))? (?:the |all the )?(?:text|words|writing) (?:in|from|on|of) (?:this|the|my|that)(?: last| latest| newest| most recent)? ${SHOT}$`).test(s)
    ||rx(`^(?:ocr|transcribe) (?:this|the|my|that)(?: last| latest)? ${SHOT}$|^what does (?:this|the|my|that)(?: last| latest)? ${SHOT} say$`).test(s)
    ||rx(`^(?:διαβασε|αντεγραψε|βγαλε) (?:το )?κειμενο (?:απο |του |στο )(?:το )?(?:τελευταιο )?${SHOT}$`).test(s))
    return {type:'screen-text',source:'screenshot',...(copy?{copy:true}:{})};
  // The screen right now: "read the text on my screen", "what does my screen say".
  if(rx(`^${READ}(?: (?:out|me|all))? (?:the |all the )?(?:text|words|writing) (?:on|from|off) (?:my |the |this )?(?:screen|display)(?: right now| now)?$`).test(s)
    ||/^what does (?:my |the )?screen say$|^read (?:my |the )?screen(?: to me)?$/.test(s)
    ||/^(?:διαβασε|αντεγραψε|βγαλε) (?:το )?κειμενο (?:απο |της |στην )(?:την )?οθονη(?:ς)?$/.test(s))
    return {type:'screen-text',source:'screen',...(copy?{copy:true}:{})};
  return null;
}
function validateScreenTextStep(step){
  if(!step||step.type!=='screen-text')return null;
  const keys=Object.keys(step).filter(k=>!['type','source'].includes(k));
  if(!['screen','screenshot','screenshots'].includes(step.source))throw new Error('Choose the screen or a screenshot to read.');
  if(step.source==='screenshots'){
    if(typeof step.query!=='string'||!step.query.trim()||step.query.length>80||/[\x00-\x1f]/.test(step.query)||keys.some(k=>k!=='query'))throw new Error('Say up to 80 characters to look for.');
    return {type:'screen-text',source:'screenshots',query:step.query.trim()};
  }
  if(keys.some(k=>k!=='copy')||step.copy!==undefined&&step.copy!==true)throw new Error('Reading text takes no other options.');
  return {type:'screen-text',source:step.source,...(step.copy?{copy:true}:{})};
}

// Windows PowerShell 5.1 can await WinRT calls through AsTask. The image paths arrive as
// base64 of their JSON inside a single-quoted literal (only A-Z, a-z, 0-9, + / =), so a
// file name can never change what runs.
const OCR_READY=String.raw`$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null=[Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
$null=[Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$null=[Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics,ContentType=WindowsRuntime]
$asTask=([System.WindowsRuntimeSystemExtensions].GetMethods()|Where-Object{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`+"`"+`1'})[0]
function Await($op,[Type]$type){$t=$asTask.MakeGenericMethod($type).Invoke($null,@($op));$null=$t.Wait(-1);$t.Result}
$engine=$null
if('__CONTROLS__' -eq '1'){
  foreach($lang in [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages){
    if($lang.LanguageTag -match '^en(-|$)'){
      $engine=[Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
      if($null -ne $engine){break}
    }
  }
}
if($null -eq $engine){$engine=[Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()}
if($null -eq $engine){$langs=[Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages;if($langs.Count -gt 0){$engine=[Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($langs[0])}}
`;
const OCR_SCRIPT=OCR_READY+String.raw`if($null -eq $engine){[Console]::Out.Write((ConvertTo-Json @{ok=$false;code='no_language'} -Compress));exit 0}
$out=@()
foreach($p in (ConvertFrom-Json ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('__PATHS__'))))){
  try{
    $file=Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($p)) ([Windows.Storage.StorageFile])
    $stream=Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    try{
      $decoder=Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
      $bitmap=Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
      $result=Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
      if('__WORDS__' -eq '1'){$out+=@{path=$p;ok=$true;width=$bitmap.PixelWidth;height=$bitmap.PixelHeight;boxes=@($result.Lines|ForEach-Object{@{text=$_.Text;words=@($_.Words|ForEach-Object{$r=$_.BoundingRect;@{t=$_.Text;x=[int]$r.X;y=[int]$r.Y;w=[int]$r.Width;h=[int]$r.Height}})}})}}
      else{$out+=@{path=$p;ok=$true;lines=@($result.Lines|ForEach-Object{$_.Text})}}
    }finally{$stream.Dispose()}
  }catch{$out+=@{path=$p;ok=$false}}
}
[Console]::Out.Write((ConvertTo-Json @{ok=$true;language=$engine.RecognizerLanguage.LanguageTag;results=$out} -Depth 7 -Compress))`;

const POWERSHELL=()=>path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
function ocrScript(paths,{words=false}={}){
  const b64=Buffer.from(JSON.stringify(paths),'utf8').toString('base64');
  if(!/^[A-Za-z0-9+/=]*$/.test(b64))throw new Error('Invalid image list.');
  return OCR_SCRIPT.replace('__CONTROLS__',words?'1':'0').replace('__PATHS__',b64).replace('__WORDS__',words?'1':'0');
}
// One spare PowerShell waits after each read, so the next read skips the start-up second.
let warmShell=null;
// While it waits, the spare already loads Windows' text reader and reads an empty square, so the first real picture finds it awake.
const OCR_WAKE=OCR_READY.replace('__CONTROLS__','1')+String.raw`if($null -ne $engine){$null=Await ($engine.RecognizeAsync([Windows.Graphics.Imaging.SoftwareBitmap]::new([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8,64,64))) ([Windows.Media.Ocr.OcrResult])}`;
const shell=()=>warmShell||=new WarmPowerShell({binary:POWERSHELL(),fallback:promisify(execFile),prelude:OCR_WAKE});
// Reads the text in each image. Returns {language, results:[{path, ok, text}]}.
async function windowsOcr(paths,{signal,run,words=false,timeout=20000+paths.length*1500}={}){
  if(process.platform!=='win32')throw Object.assign(new Error('Reading text from the screen needs Windows.'),{notStarted:true});
  const exec=run||((binary,args,options)=>shell().run(binary,args,options));
  let stdout='',failure=null;
  try{({stdout}=await exec(POWERSHELL(),['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(ocrScript(paths,{words}),'utf16le').toString('base64')],{windowsHide:true,timeout,maxBuffer:8*1024*1024,signal}));}
  catch(error){failure=error;stdout=error?.stdout||'';}
  if(signal?.aborted)throw Object.assign(new Error('Cancelled.'),{cancelled:true});
  let data;try{data=JSON.parse(String(stdout).trim());}catch{throw new Error(failure?.killed?'Reading the text took too long. Nothing was saved.':'Windows could not read the text. Nothing was saved.');}
  if(data.ok!==true)throw Object.assign(new Error(data.code==='no_language'?'Windows has no text-recognition language installed. Add English in Settings > Time & language > Language & region, then try again.':'Windows could not read the text.'),{notStarted:true,code:data.code||'unavailable'});
  const list=Array.isArray(data.results)?data.results:data.results?[data.results]:[];
  const arr=v=>Array.isArray(v)?v:v?[v]:[];
  // With words, each line keeps its words' boxes in image pixels (PowerShell turns one-item arrays into objects).
  if(words)return {language:typeof data.language==='string'?data.language:'',results:list.map(r=>({path:String(r.path),ok:r.ok===true,width:Number(r.width)||0,height:Number(r.height)||0,
    lines:arr(r.boxes).map(l=>({text:String(l?.text||''),words:arr(l?.words).map(w=>({text:String(w?.t||''),x:Number(w?.x)||0,y:Number(w?.y)||0,width:Number(w?.w)||0,height:Number(w?.h)||0}))}))}))};
  return {language:typeof data.language==='string'?data.language:'',results:list.map(r=>({path:String(r.path),ok:r.ok===true,text:arr(r.lines).map(String).join('\n')}))};
}
// Starts the spare early, for example when the Read-text command is first typed.
// "Click …", "what's on my screen", "read this window": the reader wakes while the person is still speaking.
const readsScreen=action=>!!action&&(action.type==='click'||action.type==='screen-text'||action.type==='help'&&/^(?:screen-|point$)/.test(action.topic||''));
function warmOcr(){if(process.platform==='win32')shell().warm();}
function closeOcr(){warmShell?.close();warmShell=null;}

async function newestImages(dir,{limit=MAX_SEARCH,fs=fsp}={}){
  let names;try{names=await fs.readdir(dir);}catch{return [];}
  const files=[];
  for(const name of names.filter(n=>IMAGE.test(n))){const file=path.join(dir,name);try{const st=await fs.stat(file);if(st.isFile())files.push({file,mtimeMs:st.mtimeMs});}catch{}}
  return files.sort((a,b)=>b.mtimeMs-a.mtimeMs).slice(0,limit);
}
const clip=text=>text.length>MAX_TEXT?{text:text.slice(0,MAX_TEXT),truncated:true}:{text,truncated:false};
const when=ms=>{const d=new Date(ms);return clockTime(d,{day:'numeric',month:'short'});};

// deps: {ocr(paths)->{results}, capture()->{file,cleanup()}, dir (Pictures\Screenshots), copyText(text), cache, fs}
async function runScreenText(action,deps){
  const a=validateScreenTextStep(action);
  const {ocr=windowsOcr,capture,dir,copyText,cache=new Map(),fs=fsp,signal}=deps;
  const evidence={state:'verified',method:'windows-ocr'};
  if(a.source==='screenshots'){
    const images=await newestImages(dir,{fs});
    if(!images.length)return {message:`There are no screenshots in ${path.basename(dir)} yet.`,kind:'screen-text',evidence:{state:'unchanged',method:'windows-ocr'}};
    // Text already read for an unchanged file comes from memory, so a second search is instant.
    const fresh=images.filter(i=>cache.get(i.file)?.mtimeMs!==i.mtimeMs);
    if(fresh.length){const {results}=await ocr(fresh.map(i=>i.file),{signal});for(const r of results){const i=fresh.find(f=>f.file===r.path);if(i&&r.ok)cache.set(i.file,{mtimeMs:i.mtimeMs,text:r.text});}}
    const words=fold(a.query).split(/\s+/).filter(Boolean);
    const hits=images.filter(i=>{const t=fold(cache.get(i.file)?.text||'');return words.every(w=>t.includes(w));});
    if(!hits.length)return {message:`None of your ${images.length} newest screenshots shows “${a.query}”.`,kind:'screen-text',evidence};
    const lines=hits.slice(0,5).map((h,i)=>`${i+1}. ${path.basename(h.file)} (${when(h.mtimeMs)})`);
    return {message:`${hits.length===1?'One screenshot shows':hits.length+' screenshots show'} “${a.query}”:\n${lines.join('\n')}`,kind:'screen-text',evidence};
  }
  let file,cleanup=null,what;
  if(a.source==='screenshot'){
    const [latest]=await newestImages(dir,{limit:1,fs});
    if(!latest)throw Object.assign(new Error(`There are no screenshots in ${path.basename(dir)} yet. Say “Take a screenshot” first, or “Read the text on my screen”.`),{notStarted:true});
    file=latest.file;what=path.basename(file);
  }else{
    if(typeof capture!=='function')throw Object.assign(new Error('Reading the screen is unavailable.'),{notStarted:true});
    ({file,cleanup}=await capture());what='your screen';
  }
  let result;
  try{result=(await ocr([file],{signal})).results[0];}
  // The capture existed only to be read: it is gone before Talby answers.
  finally{if(cleanup)await cleanup().catch(()=>{});}
  if(!result?.ok)throw new Error(`Windows could not read the text in ${what}.`);
  const text=result.text.trim();
  if(!text)return {message:`I couldn’t find any text in ${what}.`,kind:'screen-text',evidence};
  const shown=clip(text);
  if(a.copy&&typeof copyText==='function'){await copyText(text);
    return {message:`Copied ${text.split('\n').length} lines of text from ${what}.`,kind:'screen-text',evidence:{state:'verified',method:'clipboard-read-back'},preview:shown};}
  return {message:`Text in ${what}:\n\n${shown.text}${shown.truncated?'\n…':''}`,kind:'screen-text',evidence,preview:shown};
}

module.exports={parseScreenTextCommand,validateScreenTextStep,runScreenText,windowsOcr,warmOcr,readsScreen,closeOcr,newestImages,ocrScript,OCR_SCRIPT};
