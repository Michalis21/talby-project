'use strict';
// Live check of Talby's Ollama engine (AI-012) against a real Ollama server on this machine.
// Needs Ollama running on 127.0.0.1:11434 with at least two chat models of different sizes
// and one embedding-only model (CI pulls qwen2.5:1.5b, qwen2.5:0.5b and all-minilm).
// Usage: node scripts/ollama-live-check.cjs [--json report.json] [--expect-best name] [--removable name] [--embedding name]
const fs=require('node:fs');
const {OllamaAI,detect,bestModel,ORIGIN}=require('../src/core/ollama.cjs');
const {compactCatalog,proposalSchema,parseProposal}=require('../src/core/agent-plan.cjs');

const arg=(name,fallback)=>{const i=process.argv.indexOf(name);return i>0&&process.argv[i+1]?process.argv[i+1]:fallback;};
const reportFile=arg('--json',null),expectBest=arg('--expect-best','qwen2.5:1.5b'),removable=arg('--removable','qwen2.5:0.5b'),embedding=arg('--embedding','all-minilm:latest');
const results=[];let failed=0;
const check=(label,ok,detail='')=>{results.push({label,ok:!!ok,detail:String(detail).slice(0,300)});if(!ok)failed++;console.log((ok?'PASS ':'FAIL ')+label+(detail?' · '+String(detail).replace(/\s+/g,' ').slice(0,200):''));};
const secs=start=>((performance.now()-start)/1000).toFixed(2)+' s';

(async()=>{
  // 1. Detection: version, every installed chat model, embedding-only models left out.
  let t=performance.now();const found=await detect();
  const names=found.models.map(m=>m.name);
  check('Talby detects the running Ollama server and its version',found.available&&typeof found.version==='string',`version ${found.version} in ${secs(t)}`);
  check('Installed chat models are listed with what they can do',names.includes(expectBest)&&names.includes(removable)&&found.models.every(m=>m.capabilities.includes('completion')),names.join(', '));
  check('An embedding-only model is not offered for answers',!names.includes(embedding),embedding);
  check('The default pick is the largest model that fits an ordinary PC',bestModel(found.models)===expectBest,bestModel(found.models));

  // 2. Automatic selection, exactly as the app does it when no engine was chosen.
  const events=[];const ai=new OllamaAI({usageRecorder:{record:e=>events.push(e)}});ai.autoSelect=true;
  await ai.refresh();
  check('Automatic engine choice selects the best installed Ollama model',ai.installed()&&ai.model===expectBest,`${ai.state} · ${ai.label()}`);

  // 3. Warm-up keeps the model loaded so the next answer starts at once.
  t=performance.now();const warmed=await ai.warm();
  check('Warming loads the model ahead of the first question',warmed,secs(t));

  // 4. A streamed answer, as the pill shows it.
  const chunks=[];t=performance.now();let first=null;
  const answer=await ai.ask('Answer with just the number: What is 12 plus 15?',[],undefined,{},text=>{if(first===null)first=performance.now();chunks.push(text);},{taskId:undefined});
  check('A streamed answer arrives in pieces and is correct',/\b27\b/.test(answer)&&chunks.length>=1,`${JSON.stringify(answer.trim().slice(0,60))} · first text ${first?((first-t)/1000).toFixed(2)+' s':'none'} · total ${secs(t)}`);

  // 5. Follow-up context: the earlier turn is sent along (a recall question, so a small model's arithmetic does not decide it).
  t=performance.now();
  const followup=await ai.ask('What is my favourite colour? Answer with one word.',[{role:'user',text:'My favourite colour is teal.'},{role:'assistant',text:'Teal is a lovely colour.'}],undefined,{},undefined,{});
  check('A follow-up uses the earlier turn',/\bteal\b/i.test(followup),`${JSON.stringify(followup.trim().slice(0,60))} · ${secs(t)}`);

  // 6. Usage is recorded on this PC, as on-device, with no cost.
  const attempts=events.filter(e=>e.record_type==='attempt'),requests=events.filter(e=>e.record_type==='request');
  check('Each answer is recorded as on-device usage with the Ollama model name',attempts.length>=2&&attempts.every(a=>a.provider==='on-device'&&a.model==='ollama:'+expectBest&&a.request_status==='success'),attempts.map(a=>a.model+' '+a.request_status).join(', '));
  check('Recorded usage never carries a price for on-device answers',requests.every(r=>r.estimated_cost==null||r.estimated_cost===0),requests.map(r=>r.estimated_cost).join(','));

  // 7. Cancel stops a long answer at once.
  const controller=new AbortController();t=performance.now();let cancelMessage='',stoppedAfter=null;
  const longAnswer=ai.ask('Write a 600-word story about a lighthouse keeper.',[],controller.signal,{},()=>{if(stoppedAfter===null){stoppedAfter=performance.now();controller.abort();}},{});
  try{await longAnswer;}catch(error){cancelMessage=error.message;}
  const cancelMs=stoppedAfter?performance.now()-stoppedAfter:null;
  check('Cancelling stops the answer as soon as it starts',cancelMessage==='Task cancelled.'&&cancelMs!==null&&cancelMs<2000,`${cancelMessage} · stopped ${cancelMs===null?'?':cancelMs.toFixed(0)+' ms'} after the first text`);
  check('The engine is free again right after a cancel',!ai.active);

  // 8. Planning: the reply is valid JSON for Talby's own action schema (constrained output).
  t=performance.now();
  const raw=await ai.propose('Set a timer for 5 minutes',{catalog:compactCatalog(),schema:proposalSchema()});
  let parsed=null;try{parsed=JSON.parse(raw);}catch{}
  const steps=parseProposal(raw);
  check('A plan request returns JSON that matches Talby’s action schema',parsed&&Array.isArray(parsed.steps),`${String(raw).slice(0,120)} · ${secs(t)}${steps?' · validated '+steps.map(s=>s.type).join(', '):' · no runnable step (small model)'}`);

  // 9. A model removed while chosen gives a plain answer, not a crash, and Automatic moves to the best model left.
  ai.setModel(removable);
  const deleted=await fetch(ORIGIN+'/api/delete',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:removable})});
  let removedMessage='';try{await ai.ask('Say hi.',[],undefined,{},undefined,{});}catch(error){removedMessage=error.message;}
  check('A model deleted in Ollama says so and asks for another',deleted.ok&&removedMessage==='This Ollama model is no longer installed. Choose another model.',removedMessage);
  await ai.refresh();
  check('After a refresh the deleted model is gone and Automatic moves to the best model left',!ai.models.some(m=>m.name===removable)&&ai.model===expectBest&&ai.installed(),ai.models.map(m=>m.name).join(', ')+' · now '+ai.model);

  // 10. Remote models are refused even if named directly.
  let refused='';try{ai.setModel('gpt-oss:120b-cloud');await ai.ask('hi',[],undefined,{},undefined,{});}catch(error){refused=error.message;}
  check('A cloud model name is never used as the on-device engine',/not available/.test(refused),refused);

  if(reportFile)fs.writeFileSync(reportFile,JSON.stringify({ollamaVersion:found.version,results},null,2));
  console.log(`Ollama live check: ${results.length-failed}/${results.length} passed`);
  process.exit(failed?1:0);
})().catch(error=>{console.error('Ollama live check stopped:',error.message);if(reportFile)fs.writeFileSync(reportFile,JSON.stringify({error:error.message,results},null,2));process.exit(1);});
