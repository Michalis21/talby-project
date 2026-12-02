'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
const {parseIntent}=require('../src/core/intent.cjs');
const {extractFacts,planFill,aiFill,chooseFile,runDownload,runFill,safeName}=require('../src/core/web-tasks.cjs');

test('form fill and download requests are understood in English and Greek',()=>{
  assert.deepEqual(parseIntent('Fill in this form using the information I provided.'),{type:'browser-fill'});
  assert.deepEqual(parseIntent('Fill out the form with email: anna@example.com'),{type:'browser-fill',info:'email: anna@example.com'});
  assert.equal(parseIntent('Συμπλήρωσε τη φόρμα').type,'browser-fill');
  assert.deepEqual(parseIntent('Download the PDF from this page.'),{type:'browser-download',kind:'pdf'});
  assert.deepEqual(parseIntent('Download the last PDF'),{type:'browser-download',pick:-1,kind:'pdf'});
  assert.deepEqual(parseIntent('Save the file called price list from this page'),{type:'browser-download',match:'price list'});
  assert.notEqual(parseIntent('Download Spotify').type,'browser-download');
});

test('facts come only from the person\'s words and land in the right fields',()=>{
  const facts=extractFacts('my name Anna Example, email anna@example.com and phone +30 210 555 0100; Company: Talby Labs');
  assert.equal(facts.get('name'),'Anna Example');assert.equal(facts.get('email'),'anna@example.com');
  assert.equal(facts.get('phone'),'+30 210 555 0100');assert.equal(facts.get('company'),'Talby Labs');
  const elements=[{label:'First name',editable:true},{label:'Last name',editable:true},{label:'Email address',editable:true},{label:'Mobile',editable:true},{label:'Company',editable:true},{label:'Website',editable:true},{label:'Search',editable:true},{label:'Submit',editable:false}];
  const plan=planFill(elements,facts);
  assert.deepEqual(plan.entries.map(e=>[e.label,e.value]),[['First name','Anna'],['Last name','Example'],['Email address','anna@example.com'],['Mobile','+30 210 555 0100'],['Company','Talby Labs']]);
  assert.ok(plan.missing.includes('Website'));
  // A field that already holds text is left alone unless named explicitly.
  assert.equal(planFill([{label:'Email',editable:true}],facts,{filled:new Set(['email'])}).entries.length,0);
  assert.equal(planFill([{label:'Email',editable:true}],extractFacts('Email: new@example.com'),{filled:new Set(['email'])}).entries[0].value,'new@example.com');
});

test('the person\'s AI may only fill values the person actually wrote',async()=>{
  const elements=[{label:'Your role',editable:true},{label:'Budget',editable:true}];
  const out=await aiFill(async()=>'{"Your role":"Head of design","Budget":"€5,000"}',{elements,info:'I am the head of design at a small studio',taken:new Set()});
  assert.deepEqual(out,[{index:1,label:'Your role',value:'Head of design'}],'an invented budget is dropped');
});

test('form fill asks once, never types into protected fields and reports what the page kept',async()=>{
  const elements=[{label:'Full name',editable:true,ref:'r1'},{label:'Email',editable:true,ref:'r2'}];
  let sent;const grant={id:'t1',url:'https://shop.example/join',mode:'interact',clientId:'c'};
  const browser={grant:()=>grant,select(){},read:async()=>({title:'Join',elements,form:{fields:[{label:'Full name',filled:false,required:true},{label:'Email',filled:false,required:true}],submit:'Join'}}),
    fill:async(id,entries)=>{sent=entries;return {fields:entries.map(e=>({label:elements[e.index-1].label,value:e.value,ok:e.index===1}))};}};
  const r=await runFill({type:'browser-fill',info:'name Anna Example, email anna@example.com'},{browser,resource:{browser:{...grant}}});
  assert.deepEqual(sent,[{index:1,value:'Anna Example'},{index:2,value:'anna@example.com'}]);
  assert.match(r.message,/Filled 1 field/);assert.match(r.message,/didn’t keep Email/);assert.equal(r.evidence.state,'handoff');
  await assert.rejects(runFill({type:'browser-fill'},{browser,resource:{browser:{...grant}}}),/Tell Talby what to put in the form/);
});

test('download picks the right file and refuses fakes, big files and sign-in walls',async()=>{
  const files=[{label:'User manual (PDF)',url:'https://x.test/a/manual.pdf'},{label:'Price list',url:'https://x.test/prices.xlsx'},{label:'Spec sheet',url:'https://x.test/spec.pdf'}];
  assert.match(chooseFile(files,{kind:'pdf'}).error,/2 PDFs: 1\. User manual/);
  assert.equal(chooseFile(files,{kind:'pdf',pick:2}).file.label,'Spec sheet');
  assert.equal(chooseFile(files,{match:'price list'}).file.url,'https://x.test/prices.xlsx');
  assert.match(chooseFile([],{kind:'pdf'}).error,/doesn’t link to a PDF/);
  assert.equal(safeName('con','pdf'),'_con.pdf');assert.equal(safeName('a/b:c?.pdf','pdf'),'a b c.pdf');
  const dir=makeTempDir('talby-dl');
  const grant={id:'t1',url:'https://x.test/docs',mode:'read',clientId:'c'};
  const browser={grant:()=>grant,select(){},read:async()=>({title:'Docs',elements:[],files:[files[0]]})};
  const pdf=Buffer.from('%PDF-1.7\n%%EOF');
  const reply=(body,headers={},status=200,url='https://x.test/a/manual.pdf')=>async()=>({ok:status<400,status,url,headers:new Headers(headers),body:[Buffer.from(body)]});
  try{
    const ok=await runDownload({type:'browser-download',kind:'pdf'},{browser,resource:{browser:{...grant}},downloads:dir,fetch:reply(pdf,{'content-type':'application/pdf'})});
    assert.equal(ok.evidence.method,'file-read-back');assert.ok(fs.readFileSync(path.join(dir,'manual.pdf')).equals(pdf));
    await runDownload({type:'browser-download',kind:'pdf'},{browser,resource:{browser:{...grant}},downloads:dir,fetch:reply(pdf,{'content-type':'application/pdf'})});
    assert.ok(fs.existsSync(path.join(dir,'manual (2).pdf')),'never overwrites');
    await assert.rejects(runDownload({type:'browser-download',kind:'pdf'},{browser,resource:{browser:{...grant}},downloads:dir,fetch:reply('<html>',{'content-type':'application/pdf'})}),/isn’t a real PDF/);
    await assert.rejects(runDownload({type:'browser-download',kind:'pdf'},{browser,resource:{browser:{...grant}},downloads:dir,fetch:reply('',{},403)}),/signed-in visitors/);
    await assert.rejects(runDownload({type:'browser-download',kind:'pdf'},{browser,resource:{browser:{...grant}},downloads:dir,fetch:reply(pdf,{'content-length':'999999999'})}),/up to 200 MB/);
    assert.deepEqual(fs.readdirSync(dir).filter(n=>n.endsWith('.pdf')).sort(),['manual (2).pdf','manual.pdf'],'refused downloads leave nothing behind');
  }finally{removeTempDir(dir);}
});
