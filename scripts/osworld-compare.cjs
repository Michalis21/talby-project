'use strict';
// node scripts/osworld-compare.cjs <benchmark checkout> [Metis model dir] [Skydive model dir]
// Reads official per-task results only. Never import evaluator code into the agent.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function compare(root,metis,skydive){
  const manifest=fs.readFileSync(path.join(root,'benchmark_releases','osworld-v2.1.task_hashes.json'));
  if(sha(manifest)!=='c54d428329be5ca72742a6becd49ee83cf739df5dea429bba182e1f3f21badfb')throw Error('Incorrect OSWorld 2.1 manifest');
  const {files}=JSON.parse(manifest);
  const {tasks}=JSON.parse(fs.readFileSync(path.join(root,'evaluation_examples','test_v2.json')));
  if(tasks.length!==108||new Set(tasks).size!==108||!tasks.every(id=>/^\d{3}$/.test(id)&&files['task_'+id+'.py']))throw Error('Expected the complete task list');
  if(metis&&skydive&&fs.realpathSync(metis)===fs.realpathSync(skydive))throw Error('Use two independent runs');
  function results(dir){
    if(!dir)return [];
    return tasks.flatMap(id=>{
      const file=path.join(dir,'tasks',id,'result.txt');
      if(!fs.existsSync(file))return [];
      const raw=fs.readFileSync(file,'utf8').trim(),value=Number(raw);
      if(!raw||!Number.isFinite(value)||value<0||value>1)throw Error('Invalid result for '+id);
      return [value];
    });
  }
  const a=results(metis),b=results(skydive);
  const report={release:'osworld-v2.1',required:tasks.length,metis:a.length,skydive:b.length};
  if(a.length!==108||b.length!==108)return {...report,status:'incomplete'};
  const mean=v=>v.reduce((sum,n)=>sum+n,0)/v.length;
  return {...report,status:'scores only; check runtime and conditions separately',metisMean:mean(a),skydiveMean:mean(b),
    pairedMeanDifference:mean(a.map((x,i)=>x-b[i]))};
}
if(require.main===module){
  const report=compare(...process.argv.slice(2));
  console.log(JSON.stringify(report));
  if(report.status==='incomplete')process.exitCode=2;
}
module.exports={compare};
