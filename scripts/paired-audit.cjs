'use strict';
// Independent read-only cross-check. External identity requires operator footage.
const fs=require('node:fs'),path=require('node:path');
const expected=['Start review','Blue report','Retry','Verify'];
function audit(rows,source){
  const stats={excluded:0,invalid:0};
  for(const key of ['native','external']){
    const s=stats[key]={attempts:0,missing:0,failed:0,invalid:0,completed:0};
    if(key==='native')Object.assign(s,{confirmed:0,unconfirmed:0,falseSuccess:0});
    const spans=[],totals=[];
    for(const {file,row:r} of rows){
      if(!file.startsWith(key+'-'))continue;
      if(r?.source&&r.source!==source){stats.excluded++;continue;}
      if(r?.source!==source||r.mode!==(key==='native'?'Metis Windows accessibility':'external')){
        stats.invalid++;continue;
      }
      s.attempts++;
      const e=r.evidence;
      if(!e){s.missing++;continue;}
      if(e.passed===false){s.failed++;if(key==='native'&&r.driverState==='done')s.falseSuccess++;continue;}
      const a=e.events;
      if(e.passed!==true||!Array.isArray(a)||a.length!==expected.length||
        !a.every((x,i)=>x?.name===expected[i]&&Number.isSafeInteger(x.ms)&&x.ms>=(i?a[i-1].ms:0))||
        !Number.isSafeInteger(e.ms)||e.ms<a.at(-1).ms||e.firstToLastClickMs!==a.at(-1).ms-a[0].ms||
        (key==='external'&&r.exit!==0)){s.invalid++;continue;}
      s.completed++;
      if(key==='native')s[r.driverState==='done'?'confirmed':'unconfirmed']++;
      spans.push(e.firstToLastClickMs);totals.push(e.ms);
    }
    const median=a=>{a.sort((x,y)=>x-y);return a.length?(a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2:null;};
    s.medianClickSpanMs=median(spans);s.medianTotalMs=median(totals);
  }
  return stats;
}
if(require.main===module){
  const dir=path.resolve(__dirname,'../../paired-results');
  const source=require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(__dirname,'paired-desktop.cjs'))).digest('hex');
  const rows=fs.readdirSync(dir).filter(f=>/^(native|external)-.*\.json$/.test(f)).map(file=>{
    try{return {file,row:JSON.parse(fs.readFileSync(path.join(dir,file),'utf8'))};}
    catch{return {file};}
  });
  console.log(audit(rows,source));
  console.log('Single workflow only. Verify external operator recordings before attribution.');
}
module.exports={audit};
