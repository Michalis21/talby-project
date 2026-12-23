// Measures the matcher on the held-out phrasings with the real model:
//   node scripts/measure-meaning.cjs <python> <model_quantized.onnx>
const path=require('node:path');
const {MeaningMatcher}=require('../src/core/meaning.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const set=require('../tests/fixtures/odd-phrasings.json'),root=path.join(__dirname,'..');
const [python,model]=process.argv.slice(2);
const local=text=>{const r=interpretRequest(text,{messages:[]});return ['ai','blocked','clarify'].includes(r.type)?null:JSON.stringify(r,(k,v)=>['message','result','until','clarification'].includes(k)?undefined:v);};
(async()=>{
  const matcher=new MeaningMatcher({python,model,script:path.join(root,'audio','meaning.py'),tokenizer:path.join(root,'audio','meaning','tokenizer.json')});
  if(!await matcher.warm())throw new Error('The model did not start.');
  const tally={rules:0,rulesWrong:0,right:0,askedRight:0,wrong:0,askedWrong:0,missed:0,chatActed:0,chatAsked:0};
  for(const {say,want} of set.positives){
    const target=local(want),ruled=local(say);
    if(ruled){tally[ruled===target?'rules':'rulesWrong']++;continue;}
    const found=await matcher.match(say,{timeoutMs:20000}),hit=found?.near?null:found;
    if(!hit)tally.missed++;else tally[local(hit.command)===target?(hit.act?'right':'askedRight'):(hit.act?'wrong':'askedWrong')]++;
  }
  const chat=[];
  for(const say of set.negatives){if(local(say))continue;const hit=await matcher.match(say,{timeoutMs:20000});if(hit&&!hit.near){tally[hit.act?'chatActed':'chatAsked']++;chat.push(`${hit.act?'ACT':'ask'} ${say} -> ${hit.command}`);}}
  matcher.stop();
  console.log(JSON.stringify({positives:set.positives.length,negatives:set.negatives.length,...tally}));
  console.log(chat.join('\n'));
  if(process.argv.includes('--check')){
    const right=tally.rules+tally.right,wrong=tally.wrong;
    if(right<65||tally.right+tally.askedRight<66||wrong>4||tally.chatActed>1)throw new Error('The matcher is worse than when it was approved.');
  }
})();
