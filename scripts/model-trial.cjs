'use strict';
// Is there a better on-device model than the one Talby ships? Downloads one candidate, runs it the way the app does,
// and reports quality on the practice tasks, reply time, memory, download size and licence. Run in CI, not on users' PCs.
// Usage: node scripts/model-trial.cjs <huggingface GGUF repo> <folder holding the llama.cpp runtime>
const fs=require('node:fs'),path=require('node:path'),{spawn,execFileSync}=require('node:child_process'),{Readable}=require('node:stream'),{pipeline}=require('node:stream/promises');
const [repo,dir]=process.argv.slice(2);
const find=(root,name)=>fs.readdirSync(root,{recursive:true}).map(f=>path.join(root,f)).find(f=>path.basename(f)===name);
async function main(){
  const info=await (await fetch(`https://huggingface.co/api/models/${repo}?blobs=true`)).json();
  const file=(info.siblings||[]).find(f=>/q4_k_m\.gguf$/i.test(f.rfilename)&&!/mmproj/i.test(f.rfilename));
  if(!file)throw new Error(`No Q4_K_M file in ${repo}: ${info.error||(info.siblings||[]).map(f=>f.rfilename).join(', ')}`);
  const licence=info.cardData?.license_name||info.cardData?.license||'unstated';
  const model=path.join(dir,'trial.gguf');
  await pipeline(Readable.fromWeb((await fetch(`https://huggingface.co/${repo}/resolve/${info.sha}/${file.rfilename}`)).body),fs.createWriteStream(model));
  const size=fs.statSync(model).size;
  const server=spawn(find(dir,'llama-server.exe'),['--model',model,'--alias','talby-local','--host','127.0.0.1','--port','8080','--ctx-size','8192','--parallel','1','--no-webui','--offline',...(/gpt-oss/i.test(repo)?['--jinja','--chat-template-kwargs','{"reasoning_effort":"low"}']:['--reasoning-budget','0'])],{stdio:['ignore','ignore','pipe']});
  let log='';server.stderr.on('data',d=>{log=(log+d).slice(-3000);});
  try{
    let up=false;for(let i=0;i<180&&!up&&server.exitCode===null;i++){up=await fetch('http://127.0.0.1:8080/health').then(r=>r.ok,()=>false);if(!up)await new Promise(r=>setTimeout(r,2000));}
    if(!up)throw new Error(`${repo} did not start: ${log}`);
    // How surely taught tasks answer to other words (CAT-A564), first, because it is quick.
    if(!process.env.BENCH_SET)await new Promise(done=>spawn(process.execPath,[path.join(__dirname,'wording-bench.cjs')],{stdio:'inherit',env:{...process.env,BENCH_URL:'http://127.0.0.1:8080/v1',BENCH_TIMEOUT:'600000',...(/gpt-oss/i.test(repo)?{BENCH_EXTRA:'{"chat_template_kwargs":{"reasoning_effort":"low"}}'}:{})}}).on('exit',done));
    if(process.env.WORDING_ONLY)return;
    const run=spawn(process.execPath,[path.join(__dirname,'free-ai-bench.cjs'),'--models','talby-local','--wide','--hard','--out','trial.json'],{stdio:'inherit',env:{...process.env,BENCH_URL:'http://127.0.0.1:8080/v1',BENCH_TIMEOUT:'600000',...(/gpt-oss/i.test(repo)?{BENCH_CLOUD:'1'}:{})}});
    await new Promise((done,fail)=>run.on('exit',code=>code?fail(new Error('bench failed')):done()));
    const peak=Number(execFileSync('powershell',['-NoProfile','-Command',`(Get-Process -Id ${server.pid}).PeakWorkingSet64`]).toString().trim());
    const rows=JSON.parse(fs.readFileSync('trial.json','utf8')).planning['talby-local'],times=rows.flatMap(r=>r.ms).sort((a,b)=>a-b),gb=n=>(n/1e9).toFixed(2)+' GB';
    console.log(`TRIAL | ${repo} | ${require('./free-ai-bench.cjs').score(rows)} | median ${(times[times.length>>1]/1000).toFixed(1)} s | slowest tenth ${(times[Math.floor(times.length*.9)]/1000).toFixed(1)} s | memory ${gb(peak)} | download ${gb(size)} | licence ${licence}`);
  }finally{server.kill();}
}
main().catch(error=>{console.error('::error::'+error.message);process.exit(1);});
