'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),{performance}=require('node:perf_hooks');
const {parseIntent}=require('../src/core/intent.cjs');
const {parseScreenTextCommand,validateScreenTextStep,runScreenText,windowsOcr,newestImages,ocrScript,closeOcr}=require('../src/core/screen-text.cjs');
const {validateActionResult}=require('../src/core/action-registry.cjs');
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');

test('reading text is recognised in English and Greek and never confused with taking a screenshot',()=>{
  const cases=[
    ['Read the text in this screenshot.',{type:'screen-text',source:'screenshot'}],
    ['Copy the text from my last screenshot',{type:'screen-text',source:'screenshot',copy:true}],
    ['What does this screenshot say?',{type:'screen-text',source:'screenshot'}],
    ['Read the text on my screen',{type:'screen-text',source:'screen'}],
    ['Copy the text from my screen.',{type:'screen-text',source:'screen',copy:true}],
    ['What does my screen say?',{type:'screen-text',source:'screen'}],
    ['Find the screenshot containing the Talby logo.',{type:'screen-text',source:'screenshots',query:'talby logo'}],
    ['Search my screenshots for invoice',{type:'screen-text',source:'screenshots',query:'invoice'}],
    ['Find the screenshot that says “order 1042”',{type:'screen-text',source:'screenshots',query:'order 1042'}],
    ['Διάβασε το κείμενο της οθόνης',{type:'screen-text',source:'screen'}],
    ['Βρες το screenshot με το Talby',{type:'screen-text',source:'screenshots',query:'talby'}]
  ];
  for(const [text,want] of cases)assert.deepEqual(parseIntent(text),want,text);
  assert.deepEqual(parseIntent('Take a screenshot'),{type:'screenshot',target:'screen'});
  assert.deepEqual(parseIntent('Capture only Chrome.'),{type:'screenshot',target:'window',app:'chrome'});
  for(const text of ['Read this article','Read the text','What does it say?'])assert.notEqual(parseIntent(text).type,'screen-text',text);
  assert.equal(parseScreenTextCommand('find the screenshot with '+'x'.repeat(90)).type,'clarify');
});

test('the step contract refuses anything it does not need',()=>{
  assert.throws(()=>validateScreenTextStep({type:'screen-text',source:'disk'}));
  assert.throws(()=>validateScreenTextStep({type:'screen-text',source:'screen',path:'C:/x.png'}));
  assert.throws(()=>validateScreenTextStep({type:'screen-text',source:'screenshots'}));
  assert.throws(()=>validateScreenTextStep({type:'screen-text',source:'screenshot',copy:false}));
  assert.deepEqual(validateScreenTextStep({type:'screen-text',source:'screenshots',query:' bill '}),{type:'screen-text',source:'screenshots',query:'bill'});
});

function shots(files){
  const dir=makeTempDir('shots');
  files.forEach(([name,ageMs])=>{const f=path.join(dir,name);fs.writeFileSync(f,'png');const t=(Date.now()-ageMs)/1000;fs.utimesSync(f,t,t);});
  return dir;
}

test('the screen is read from a temporary capture that is gone before the answer',async()=>{
  let cleaned=0;const seen=[];
  const r=await runScreenText({type:'screen-text',source:'screen'},{dir:'/none',capture:async()=>({file:'/tmp/capture.png',cleanup:async()=>{cleaned++;}}),
    ocr:async paths=>{seen.push(...paths);return {results:[{path:paths[0],ok:true,text:'Invoice 1042\nTotal 99.50 EUR'}]};}});
  assert.deepEqual(seen,['/tmp/capture.png']);assert.equal(cleaned,1);
  assert.equal(r.message,'Text in your screen:\n\nInvoice 1042\nTotal 99.50 EUR');
  assert.deepEqual(r.preview,{text:'Invoice 1042\nTotal 99.50 EUR',truncated:false});
  validateActionResult('screen-text',r,{type:'screen-text',source:'screen'});
  // A failed read still removes the capture.
  await assert.rejects(runScreenText({type:'screen-text',source:'screen'},{dir:'/none',capture:async()=>({file:'/tmp/c.png',cleanup:async()=>{cleaned++;}}),ocr:async()=>{throw new Error('boom');}}),/boom/);
  assert.equal(cleaned,2);
});

test('the newest screenshot is read, copied when asked, and long text is cut honestly',async()=>{
  const dir=shots([['old.png',60000],['new.png',1000],['notes.txt',0]]);
  try{
    const asked=[];let copied=null;
    const ocr=async paths=>{asked.push(...paths.map(p=>path.basename(p)));return {results:paths.map(p=>({path:p,ok:true,text:'Line one\nLine two'}))};};
    let r=await runScreenText({type:'screen-text',source:'screenshot',copy:true},{dir,ocr,copyText:async t=>{copied=t;}});
    assert.deepEqual(asked,['new.png']);assert.equal(copied,'Line one\nLine two');assert.equal(r.message,'Copied 2 lines of text from new.png.');
    validateActionResult('screen-text',r,{type:'screen-text',source:'screenshot',copy:true});
    r=await runScreenText({type:'screen-text',source:'screenshot'},{dir,ocr:async p=>({results:[{path:p[0],ok:true,text:'  '}]})});
    assert.equal(r.message,'I couldn’t find any text in new.png.');
    r=await runScreenText({type:'screen-text',source:'screenshot'},{dir,ocr:async p=>({results:[{path:p[0],ok:true,text:'x'.repeat(7000)}]})});
    assert.equal(r.preview.truncated,true);assert.equal(r.preview.text.length,6000);assert.ok(r.message.endsWith('…'));
    validateActionResult('screen-text',r,{type:'screen-text',source:'screenshot'});
  }finally{removeTempDir(dir);}
  const empty=makeTempDir('none');
  try{await assert.rejects(runScreenText({type:'screen-text',source:'screenshot'},{dir:empty,ocr:async()=>{throw new Error('not reached');}}),/no screenshots .*“Take a screenshot”/);}
  finally{removeTempDir(empty);}
});

test('screenshot search matches every word, accent-free, and reads each unchanged file only once',async()=>{
  const dir=shots([['a.png',3000],['b.png',2000],['c.png',1000]]);
  try{
    const texts={'a.png':'Talby logo draft','b.png':'Τιμολόγιο 1042 — Talby','c.png':'weather'};let reads=0;
    const ocr=async paths=>{reads+=paths.length;return {results:paths.map(p=>({path:p,ok:true,text:texts[path.basename(p)]}))};};
    const cache=new Map();
    let r=await runScreenText({type:'screen-text',source:'screenshots',query:'talby'},{dir,ocr,cache});
    assert.equal(reads,3);assert.match(r.message,/^2 screenshots show “talby”:\n1\. b\.png .*\n2\. a\.png/);
    validateActionResult('screen-text',r,{type:'screen-text',source:'screenshots',query:'talby'});
    r=await runScreenText({type:'screen-text',source:'screenshots',query:'τιμολογιο 1042'},{dir,ocr,cache});
    assert.equal(reads,3,'cached text is reused');assert.match(r.message,/^One screenshot shows/);
    r=await runScreenText({type:'screen-text',source:'screenshots',query:'passport'},{dir,ocr,cache});
    assert.equal(r.message,'None of your 3 newest screenshots shows “passport”.');
  }finally{closeOcr();removeTempDir(dir);}
});

test('newest images ignores other files and a missing folder',async()=>{
  assert.deepEqual(await newestImages(path.join(os.tmpdir(),'talby-missing-'+Date.now())),[]);
});

test('image paths can never change the OCR script',()=>{
  const evil=["C:\\x'; Remove-Item -Recurse C:\\ ;'.png",'D:\\$(calc).png'];
  const script=ocrScript(evil);
  const m=script.match(/FromBase64String\('([A-Za-z0-9+/=]+)'\)/);assert.ok(m);
  assert.deepEqual(JSON.parse(Buffer.from(m[1],'base64').toString('utf8')),evil);
  assert.ok(!script.includes('Remove-Item')&&!script.includes('calc'));
});

test('the OCR runner sends one encoded script and reads its JSON',{skip:process.platform!=='win32'&&'Windows only'},async()=>{
  let seen;const run=async(binary,args)=>{seen=args;return {stdout:JSON.stringify({ok:true,language:'en-US',results:{path:'a.png',ok:true,lines:'Hello'}})};};
  const r=await windowsOcr(['a.png'],{run});
  assert.deepEqual(seen.slice(0,3),['-NoProfile','-NonInteractive','-EncodedCommand']);assert.equal(seen.length,4);
  assert.deepEqual(r,{language:'en-US',results:[{path:'a.png',ok:true,text:'Hello'}]});
  await assert.rejects(windowsOcr(['a.png'],{run:async()=>({stdout:JSON.stringify({ok:false,code:'no_language'})})}),/no text-recognition language/);
});

test('Windows OCR reads real rendered text on this PC',{skip:process.platform!=='win32'&&'Windows only'},async()=>{
  const {execFileSync}=require('node:child_process');
  const dir=makeTempDir('ocr');const file=path.join(dir,'sample.png');
  try{
    // Draw known words into a PNG with System.Drawing, then read them back.
    const ps=`Add-Type -AssemblyName System.Drawing;$b=New-Object Drawing.Bitmap 900,200;$g=[Drawing.Graphics]::FromImage($b);$g.Clear([Drawing.Color]::White);$g.TextRenderingHint='AntiAlias';$f=New-Object Drawing.Font('Arial',40);$g.DrawString('Invoice 1042 Talby',$f,[Drawing.Brushes]::Black,20,60);$b.Save($env:TALBY_SAMPLE,[Drawing.Imaging.ImageFormat]::Png)`;
    execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',ps],{env:{...process.env,TALBY_SAMPLE:file},windowsHide:true});
    let result;
    try{result=await windowsOcr([file]);}
    catch(error){if(error.code==='no_language')return test.skip?.('no OCR language on this machine');throw error;}
    assert.equal(result.results.length,1);assert.equal(result.results[0].ok,true);
    assert.match(result.results[0].text,/Invoice\s*1042\s*Talby/i);
    // The second read uses the spare PowerShell the first one left waiting.
    await new Promise(r=>setTimeout(r,1500));
    const t=performance.now();const again=await windowsOcr([file]);const ms=performance.now()-t;
    assert.match(again.results[0].text,/Invoice/i);console.log(`warm OCR read: ${Math.round(ms)} ms`);
    assert.ok(ms<2500,`warm OCR took ${Math.round(ms)} ms`);
  }finally{closeOcr();removeTempDir(dir);}
});
