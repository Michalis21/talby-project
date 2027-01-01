'use strict';
// Count all attempts per driver. Timing covers successful runs only.
const fs=require('node:fs'),path=require('node:path');
const dir=path.resolve(__dirname,'..','..','paired-results');
const source=require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(__dirname,'paired-desktop.cjs'))).digest('hex');
const rows=fs.readdirSync(dir).filter(f=>/^(native|external)-.*\.json$/.test(f))
  .map(f=>JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'))).filter(r=>r.source===source);
const median=xs=>{if(!xs.length)return 'pending';xs.sort((a,b)=>a-b);return (xs[Math.floor(xs.length/2)]+xs[Math.floor((xs.length-1)/2)])/2};
for(const mode of ['Metis Windows accessibility','external']){
  const runs=rows.filter(r=>r.mode===mode);
  const completed=runs.filter(r=>r.evidence?.passed===true);
  const timing=completed.map(r=>r.evidence.firstToLastClickMs).filter(Number.isFinite);
  console.log(mode, {attempts:runs.length,passed:completed.length,noScore:runs.filter(r=>!r.evidence).length,medianClickSpanMs:median(timing)});
}
console.log('Check external operator recordings. This measures a single two-window task only.');
