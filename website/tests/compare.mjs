// Run from website with Chrome installed. No interactions that submit forms or download files.
import {chromium} from 'playwright-core';
import {appendFileSync, mkdirSync} from 'node:fs';
const out = process.env.RESULTS || '.bench';
mkdirSync(out,{recursive:true});
const pages = {talby:process.env.TALBY_URL || 'http://127.0.0.1:4189/',clicky:'https://www.hiclicky.com/',nixi:'https://heynixi.app/'};
const names = process.argv.slice(2);
if (!names.length) names.push(...Object.keys(pages));
const browser = await chromium.launch({channel:'chrome',headless:true});
try {
  for (let round=0; round<Number(process.env.ROUNDS||3);round++) {
    for (const width of [1280,390]) for (const name of names) {
      const row={name,width,round};
      const page=await browser.newPage({viewport:{width,height:width===390?844:800},isMobile:width===390,hasTouch:width===390,reducedMotion:'no-preference'});
      try {
        const cdp=await page.context().newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
        await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:80,downloadThroughput:1250000,uploadThroughput:500000});
        await cdp.send('Emulation.setCPUThrottlingRate',{rate:2});
        let bytes=0;
        cdp.on('Network.loadingFinished',e=>{bytes+=e.encodedDataLength});
        await page.addInitScript(()=>{
          const sample=window.__measure={lcp:null,shift:0,blocking:0,frames:[]};
          for(const [type,cb] of Object.entries({
            'largest-contentful-paint':e=>sample.lcp=Math.round(e.startTime),
            'layout-shift':e=>{if(!e.hadRecentInput) sample.shift+=e.value},
            longtask:e=>sample.blocking+=e.duration-50
          })) new PerformanceObserver(list=>list.getEntries().forEach(cb)).observe({type,buffered:true});
          let prev=0;
          function frame(now){
            if(prev && now>2500) sample.frames.push(now-prev);
            prev=now;
            requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);
        });
        const res=await page.goto(pages[name],{waitUntil:'commit',timeout:18000});
        row.status=res.status();
        await page.waitForTimeout(6000);
        row.kb=Math.round(bytes/1000);
        Object.assign(row,await page.evaluate(()=>{
          const {lcp,shift,blocking,frames}=window.__measure;
          const nav=performance.getEntriesByType('navigation')[0];
          return {title:document.title.slice(0,40),lcp,ttfb:Math.round(nav.responseStart),shift:+shift.toFixed(4),blocking,
            frame95:Math.round(frames.sort((a,b)=>a-b)[Math.floor(frames.length*.95)]||0),
            overflow:document.documentElement.scrollWidth>innerWidth};
        }));
        if (!round) await page.screenshot({path:out+'/'+name+width+'.jpg',quality:87,timeout:6000});
      }catch(e){row.error=e.message.slice(0,140)}
      finally{await page.close()}
      appendFileSync(out+'/runs.jsonl',JSON.stringify(row)+'\n');
      console.log(row.name,width,round,row.lcp,row.blocking,row.error||'');
    }
    names.push(names.shift());
  }
}finally{await browser.close()}
