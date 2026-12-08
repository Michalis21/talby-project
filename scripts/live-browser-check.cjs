'use strict';
// Live browser check: the catalogue phrases for browser and web research go through Talby's
// real parser, target preparation and browser actions (src/core/browser-actions.cjs) against
// real Chrome opened by Talby (Talby Chrome, owned debugging pipe), on local fixture pages.
// Each result is then checked separately by reading Chrome back.
// On Windows the signed Google Chrome is required, as in the app. Elsewhere (development only)
// set TALBY_CHROME to a Chrome binary or wrapper script.
// Usage: node scripts/live-browser-check.cjs [--json out.json]
require('./link-guard.cjs').assertPackageClean();
const fs=require('node:fs'),http=require('node:http'),path=require('node:path');
const {performance}=require('node:perf_hooks');
const root=path.resolve(__dirname,'..');
const {makeTempDir,removeTempDir}=require('./safe-temp.cjs');
const {parseIntent}=require(path.join(root,'src/core/intent.cjs'));
const {prepareTarget}=require(path.join(root,'src/core/action-target.cjs'));
const {runBrowserAction}=require(path.join(root,'src/core/browser-actions.cjs'));
const {BrowserBridge}=require(path.join(root,'src/core/browser-bridge.cjs'));
if(process.platform!=='win32'&&!process.env.TALBY_CHROME){console.error('Run this on Windows, or set TALBY_CHROME for a development run.');process.exit(2);}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const checks=[];
// With TALBY_AI_DIR (a folder prepared by scripts/fetch-local-ai.cjs), the AI-written answers are
// checked too, with the exact on-device AI Talby ships. Without it, the no-AI answers are checked.
let localAI=null;
if(process.env.TALBY_AI_DIR){
  const {LocalAI}=require(path.join(root,'src/core/local-ai.cjs'));
  localAI=new LocalAI({dir:path.resolve(process.env.TALBY_AI_DIR),manifest:require(path.join(root,'src/local-ai-manifest.json')),idleMs:600000});
  if(!localAI.installed()){console.error('TALBY_AI_DIR has no verified on-device AI.');process.exit(2);}
}
const ask=localAI?async(prompt,{signal}={})=>localAI.ask(prompt,[],signal||AbortSignal.timeout(240000),{},()=>{}):async()=>null;
const fold=s=>String(s).normalize('NFKC').replace(/\u00a0|\u202f/g,' ').toLowerCase();

const PAGES={
  '/article':`<title>Why cities plant street trees</title><article><h1>Why cities plant street trees</h1>
<p>Street trees cool neighbourhoods: a 2019 study in Athens measured streets with full tree cover at 4.2 °C cooler than bare streets on summer afternoons.</p>
<p>Trees also slow rainwater. One mature plane tree can intercept about 3,000 litres of rain a year, which eases pressure on storm drains during heavy storms.</p>
<p>Critics argue that roots crack pavements and that maintenance costs cities around €120 per tree each year, money they say would be better spent on drainage.</p>
<p>The authors conclude that the cooling and flood benefits outweigh the costs when cities choose species suited to narrow streets.</p></article>`,
  '/nimbus':`<title>Nimbus X2 headphones | Store</title><h1>Nimbus X2 wireless headphones</h1><p>Price: €249.00. Release date: 14 March 2026.</p>
<p>Active noise cancelling with 38 hours of battery life. Weighs 254 g and folds flat for travel.</p><p>Limitations: no aptX support, and the case is sold separately.</p>`,
  '/orbit':`<title>Orbit Pro headphones | Store</title><h1>Orbit Pro over-ear headphones</h1><p>Price: €179.00. Release date: 2 June 2025.</p>
<p>Noise cancelling with 30 hours of battery life. Weighs 290 g and includes a hard travel case.</p><p>Limitations: no multipoint pairing, and the cable is USB-C only.</p>`,
  '/signup':`<title>Join the newsletter</title><form><h1>Join the newsletter</h1><label>Full name <input name="name" required></label>
<label>Email <input name="email" type="email" required></label><label>Phone <input name="phone" type="tel"></label><label>Company <input name="company"></label>
<label>Password <input name="password" type="password"></label><button type="submit">Sign up</button></form>`,
  '/docs':`<title>Nimbus X2 downloads</title><h1>Downloads</h1><p><a href="/files/nimbus-x2-manual.pdf">User manual (PDF)</a></p><p><a href="/files/broken.pdf">Old brochure</a></p>`,
  '/form':`<title>Book a table</title><form><h1>Book a table</h1><label>Full name <input name="name" required value="Anna Example"></label>
<label>Email <input name="email" type="email" required></label><label>Guests <select name="guests"><option value="">Choose</option><option selected>2 people</option></select></label>
<label>Password <input name="password" type="password" value="never-shown"></label><button type="submit">Confirm booking</button></form>`
};

async function main(){
  const PDF=Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
  const server=http.createServer((req,res)=>{
    if(req.url==='/files/nimbus-x2-manual.pdf'){res.writeHead(200,{'content-type':'application/pdf','content-length':PDF.length}).end(PDF);return;}
    if(req.url==='/files/broken.pdf'){res.writeHead(200,{'content-type':'text/html'}).end('<p>Moved</p>');return;}const page=PAGES[new URL(req.url,'http://x').pathname];res.writeHead(page?200:404,{'content-type':'text/html; charset=utf-8'}).end(page?'<!doctype html><meta charset="utf-8">'+page:'not found');});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port;
  const dir=makeTempDir('talby-live-browser'),downloads=path.join(dir,'Downloads');
  const bridge=new BrowserBridge({dir,resources:path.join(root,'browser'),scope:()=>'live-check',...(process.env.TALBY_CHROME?{chrome:async()=>process.env.TALBY_CHROME}:{})});
  let pipe;const approvals=[];
  bridge.on('update',view=>{const a=view.approval;if(a&&!approvals.includes(a.id)){approvals.push(a.id);setImmediate(()=>{try{bridge.approve(a.id,true);}catch{}});}});
  const tabs=()=>bridge.snapshot().shared;
  const until=async(read,what,ms=10000)=>{const end=Date.now()+ms;while(Date.now()<end){const v=await read();if(v)return v;await wait(100);}throw new Error('Timed out waiting for '+what);};
  // Chrome's own list of page tabs, read separately from Talby's view.
  const chromeTabs=async()=>(await pipe.send('Target.getTargets')).targetInfos.filter(t=>t.type==='page'&&/^http/.test(t.url));
  const open=async p=>{await pipe.send('Target.createTarget',{url:base+p});return until(()=>tabs().find(t=>t.url===base+p&&t.title&&!/^127\./.test(t.title))&&tabs().find(t=>t.url===base+p),p);};
  const closeAll=async()=>{for(const t of await chromeTabs())await pipe.send('Target.closeTarget',{targetId:t.targetId}).catch(()=>{});await until(async()=>!(await chromeTabs()).length&&!tabs().length,'tabs to close');};
  const select=tab=>bridge.select(tab.id);
  // The same path the app takes: parse, prepare the exact target, run the browser action.
  async function check(id,phrase,expect,verify,{timeout=30000}={}){
    const t=performance.now();
    try{
      const intent=parseIntent(phrase);
      for(const [k,v] of Object.entries(expect))if(intent?.[k]!==v)throw new Error('parsed as '+JSON.stringify(intent));
      const resource=await prepareTarget(intent,{scope:'live-check',browser:bridge});
      const result=await runBrowserAction(resource.action,{browser:bridge,resource,downloads,fetch,signal:AbortSignal.timeout(timeout),ask:aiOn?ask:async()=>null,save:async()=>{throw new Error('not saving in this check');}});
      const note=await verify(result,resource);
      checks.push({id,phrase,ok:true,message:note||result.message.split('\n')[0].slice(0,160),ms:Math.round(performance.now()-t)});
    }catch(error){checks.push({id,phrase,ok:false,message:String(error.message).slice(0,300),ms:Math.round(performance.now()-t)});}
  }
  let aiOn=false;
  const has=(text,...parts)=>{for(const p of parts)if(!text.includes(p))throw new Error('missing “'+p+'” in: '+text.slice(0,240));};
  try{
    const t0=performance.now();
    await bridge.enableWorkspace();pipe=bridge.workspace.pipe;
    checks.push({id:'setup',phrase:'(Connect Talby Chrome)',ok:true,message:'Talby Chrome opened and verified',ms:Math.round(performance.now()-t0)});

    // One page: summary, questions, extraction, article arguments, form review.
    const article=await open('/article');select(article);
    await check('CAT-A114','Summarize this page.',{type:'browser-capture',mode:'brief'},r=>{has(r.message,'Why cities plant street trees',base+'/article','4.2 °C');if(r.evidence?.method!=='chrome-current-page')throw new Error('no page evidence');});
    await check('CAT-A115','What are the three most important points here?',{type:'browser-capture',mode:'ask'},r=>has(r.message,'From: Why cities plant street trees',base+'/article','3,000 litres'));
    await check('CAT-A123','Read this article and give me its main arguments.',{type:'browser-capture',mode:'ask'},r=>has(r.message,'From: Why cities plant street trees','€120'));
    await closeAll();
    const product=await open('/nimbus');select(product);
    await check('CAT-A116','Find the price and release date on this page.',{type:'browser-capture',mode:'ask'},r=>has(r.message,'€249.00','14 March 2026','From: Nimbus X2 headphones'));
    await closeAll();
    const form=await open('/form');select(form);
    await check('CAT-A129','Show me everything you entered before I submit it.',{type:'browser-capture',mode:'form'},r=>{has(r.message,'Anna Example','2 people','**Email**','required');if(r.message.includes('never-shown'))throw new Error('a password value left the page');return 'Fields listed, empty required Email flagged, password withheld, nothing submitted';});
    await closeAll();

    // Fill a form from the person's words: one approval, values read back from the page by a separate read.
    select(await open('/signup'));
    await check('CAT-A128','Fill in this form with my name Anna Example, email anna@example.com and phone +30 210 555 0100',{type:'browser-fill'},async r=>{
      has(r.message,'Filled 3 fields','anna@example.com','+30 210 555 0100','Talby didn’t submit anything','press “Sign up” yourself');
      const page=await bridge.read(tabs()[0].id);const v=Object.fromEntries(page.form.fields.map(f=>[f.label,f.value]));
      if(v['Full name']!=='Anna Example'||v.Email!=='anna@example.com'||v.Phone!=='+30 210 555 0100'||v.Company!=='')throw new Error('page reads '+JSON.stringify(v));
      if(r.evidence?.method!=='chrome-field-read-back'||r.evidence.state!=='verified')throw new Error('evidence '+JSON.stringify(r.evidence));
      return 'Chrome read back: Full name, Email, Phone filled; Company and Password untouched; one approval; nothing submitted';});
    await closeAll();

    // Download the PDF a page links to; a link that serves a web page instead is refused.
    select(await open('/docs'));
    await check('CAT-A130','Download the PDF called user manual from this page.',{type:'browser-download'},async r=>{
      const saved=path.join(downloads,'nimbus-x2-manual.pdf');const bytes=fs.readFileSync(saved);
      if(!bytes.equals(PDF))throw new Error('saved bytes differ');has(r.message,'nimbus-x2-manual.pdf','real PDF');
      return 'Saved and read back ('+bytes.length+' bytes, starts with %PDF)';});
    await check('CAT-A130','Download the PDF called old brochure.',{type:'browser-download'},()=>{throw new Error('a web page was saved as a PDF');}).catch(()=>{});
    {const last=checks.at(-1);if(!last.ok&&/isn’t a real PDF|web page, not a file/.test(last.message)){last.ok=true;last.message='Refused: '+last.message;}else if(last.ok){last.ok=false;}}
    if(fs.readdirSync(downloads).length!==1)checks.push({id:'CAT-A130',phrase:'(Downloads read back)',ok:false,message:'unexpected files: '+fs.readdirSync(downloads).join(', ')});
    await closeAll();

    // Several pages: compare, compare by named aspects, summarize all tabs.
    await open('/nimbus');await open('/orbit');
    await check('CAT-A117','Compare these three products.',{type:'browser-capture',mode:'compare'},r=>{has(r.message,'Sources:',base+'/nimbus',base+'/orbit','Nimbus X2','Orbit Pro');return 'Both open pages read and cited';});
    await check('CAT-A127','Compare these companies by features, pricing, and limitations.',{type:'browser-capture',mode:'compare',question:'features, pricing, and limitations'},r=>has(r.message,base+'/nimbus',base+'/orbit'));
    await open('/article');
    await check('CAT-A118','Summarize everything I have open.',{type:'browser-capture',mode:'tabs'},r=>{has(r.message,base+'/nimbus',base+'/orbit',base+'/article');return '3 open pages summarized with sources';});

    // Tabs: open a duplicate, tidy, then read Chrome's own tab list back.
    await pipe.send('Target.createTarget',{url:base+'/orbit'});
    await until(()=>tabs().filter(t=>t.url===base+'/orbit').length===2,'the duplicate tab');
    await check('CAT-A121','Close the tabs I no longer need.',{type:'browser-manage',op:'tidy'},async r=>{
      const left=(await chromeTabs()).map(t=>t.url);
      if(left.filter(u=>u===base+'/orbit').length!==1||left.length!==3)throw new Error('Chrome now shows '+JSON.stringify(left));
      return r.message.split('.')[0]+'. Chrome read back: 3 tabs, one Orbit Pro.';});
    await check('CAT-A121','Switch to the Nimbus tab.',{type:'browser-manage',op:'switch'},r=>has(r.message,'Nimbus X2'));

    // The same requests answered by the on-device AI: the answer must carry the page's own facts.
    if(localAI){
      aiOn=true;const facts=(text,...parts)=>{for(const p of parts)if(!fold(text).includes(fold(p)))throw new Error('AI answer lacks “'+p+'”: '+text.slice(0,300));};
      const aiNote=r=>'On-device AI: '+r.message.split('\n\n')[0].replace(/\s+/g,' ').slice(0,200);
      await closeAll();select(await open('/article'));
      await check('CAT-A114','Summarize this page.',{mode:'brief'},r=>{facts(r.message,'From: Why cities plant street trees');if(/^No AI/.test(r.message))throw new Error(r.message.slice(0,200));if(!/4\.2/.test(r.message))throw new Error('summary lacks the 4.2 °C finding: '+r.message.slice(0,300));return aiNote(r);},{timeout:300000});
      await check('CAT-A123','Read this article and give me its main arguments.',{mode:'ask'},r=>{if(/^No AI/.test(r.message))throw new Error(r.message.slice(0,200));if(!/(cool|heat|temperature)/i.test(r.message)||!/(cost|€120|maintenance|pavement|root)/i.test(r.message))throw new Error('both sides are not covered: '+r.message.slice(0,300));return aiNote(r);},{timeout:300000});
      await closeAll();select(await open('/nimbus'));
      await check('CAT-A116','Find the price and release date on this page.',{mode:'ask'},r=>{facts(r.message,'249','14 March 2026');return aiNote(r);},{timeout:300000});
      await check('CAT-A115','Does this page say it supports aptX?',{mode:'ask'},r=>{if(!/\bno\b|not|doesn/i.test(r.message.split('\n\n')[0]))throw new Error('expected a no: '+r.message.slice(0,300));return aiNote(r);},{timeout:300000});
      await closeAll();await open('/nimbus');await open('/orbit');
      await check('CAT-A127','Compare these companies by features, pricing, and limitations.',{mode:'compare'},r=>{facts(r.message,'249','179');if(/^No AI/.test(r.message))throw new Error(r.message.slice(0,200));return aiNote(r);},{timeout:300000});
      aiOn=false;
    }
  }catch(error){checks.push({id:'run',phrase:'',ok:false,message:error.message});}
  finally{
    localAI?.dispose();
    const child=pipe?.child;
    if(pipe&&!pipe.closed)await pipe.send('Browser.close').catch(()=>{});
    bridge.dispose();
    if(child&&child.exitCode===null&&child.signalCode===null)child.kill();
    server.closeAllConnections();server.close();
    await wait(500);try{removeTempDir(dir);}catch{}
  }
}

main().finally(()=>{
  const json=process.argv.indexOf('--json');if(json>0)fs.writeFileSync(process.argv[json+1],JSON.stringify({node:process.version,os:require('node:os').release(),checks},null,2));
  const lines=['## Live browser actions (Talby Chrome)','',...checks.map(c=>`- ${c.ok?'✅':'❌'} ${c.id} “${c.phrase}” → ${c.message} (${c.ms??0} ms)`)];
  const failed=checks.filter(c=>!c.ok).length;lines.push('',`${checks.length-failed}/${checks.length} passed`);
  const text=lines.join('\n');console.log(text);
  if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,text+'\n');
  process.exit(failed?1:0);
});
