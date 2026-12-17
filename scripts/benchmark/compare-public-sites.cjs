'use strict';
// A single matched smoke check of public homepages. No desktop capability or aesthetic scores.
const {chromium}=require('playwright-core');
const fs=require('node:fs'),path=require('node:path');
const output=path.resolve(process.argv[2]||'comparison-results');
const sites=[['talby','https://talby.pages.dev/'],['heyclicky','https://www.heyclicky.com/']];
async function inspect(browser,[name,url],width,height){
  const ctx=await browser.newContext({viewport:{width,height},locale:'en-US',reducedMotion:'reduce',permissions:[]});
  try{
    const page=await ctx.newPage();
    const response=await page.goto(url,{waitUntil:'domcontentloaded',timeout:30000});
    if(response.status()!==200)throw Error('HTTP '+response.status());
    await page.waitForTimeout(3500);
    const result=await page.evaluate(()=>{
      const body=document.body.innerText;
      if(body.length<150||/verify you are human|checking your browser/i.test(body))throw Error('No comparable homepage');
      return {title:document.title,overflow:document.documentElement.scrollWidth-innerWidth,
        runningLongAnimations:document.getAnimations().filter(a=>a.playState==='running'&&a.effect?.getComputedTiming().endTime>1000).length,
        missingAlt:[...document.images].filter(el=>!el.hasAttribute('alt')).length,
        h1:document.querySelectorAll('h1').length};
    });
    await page.screenshot({path:path.join(output,name+'-'+width+'.png')});
    await page.keyboard.press('Tab');
    result.firstTab=await page.evaluate(()=>document.activeElement?.tagName);
    await page.evaluate(fs.readFileSync(require.resolve('axe-core/axe.min.js'),'utf8'));
    const axe=await page.evaluate(async()=>{
      const r=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});
      return {version:r.testEngine.version,violations:r.violations.map(v=>({rule:v.id,nodes:v.nodes.length,impact:v.impact})),incomplete:r.incomplete.length};
    });
    return {name,width,height,url,...result,axe};
  }finally{await ctx.close()}
}
(async()=>{
  fs.mkdirSync(output,{recursive:true});
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'});
  const data={date:new Date().toISOString(),browser:browser.version(),results:[]};
  try{
    for(const [w,h] of [[1440,900],[390,844]]){
      for(const site of w===390?[...sites].reverse():sites){
        try{data.results.push(await inspect(browser,site,w,h))}
        catch(e){data.results.push({name:site[0],width:w,error:e.message.slice(0,160)});process.exitCode=1}
        fs.writeFileSync(path.join(output,'web.json'),JSON.stringify(data,null,2)+'\n');
      }
    }
  }finally{await browser.close()}
})().catch(err=>{console.error(err.message);process.exitCode=1});
