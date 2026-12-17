'use strict';
// "What is twelve plus thirty" → "What is 12 plus 30": spoken arithmetic written in words is turned into digits,
// only for a sentence that really is arithmetic, so the on-PC calculator answers it instantly with no AI call.
const ONES={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19};
const TENS={twenty:20,thirty:30,forty:40,fourty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90};
const SCALE={hundred:100,thousand:1000,million:1e6};
const OP=/\b(?:plus|minus|times|multiplied by|divided by|over|percent of|per cent of|to the power of|squared|cubed)\b/i;
function parseRun(words){
  let total=0,cur=0,seen=false;
  for(const w of words){
    if(w in ONES){cur+=ONES[w];seen=true;}
    else if(w in TENS){cur+=TENS[w];seen=true;}
    else if(w==='hundred'){cur=(cur||1)*100;seen=true;}
    else if(w==='thousand'||w==='million'){total+=(cur||1)*SCALE[w];cur=0;seen=true;}
    else if(w==='and'&&seen){continue;}
    else return null;
  }
  return seen?total+cur:null;
}
function wordsToDigits(text){
  const s=String(text||'');
  if(!OP.test(s)||s.length>160||!/\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fourty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million)\b/i.test(s))return s;
  const tokens=s.split(/(\s+)/);const out=[];let run=[],runRaw=[];
  const flush=()=>{if(run.length){const n=parseRun(run.map(w=>w.toLowerCase().replace(/-/g,' ')).flatMap(w=>w.split(' ')));out.push(n===null?runRaw.join(''):String(n));run=[];runRaw=[];}};
  for(let i=0;i<tokens.length;i++){
    const t=tokens[i];if(/^\s+$/.test(t)){if(run.length)runRaw.push(t);else out.push(t);continue;}
    const bare=t.replace(/[?.!,]+$/,'').toLowerCase();
    const parts=bare.split('-');
    const isNum=parts.every(p=>p in ONES||p in TENS||p in SCALE)||(bare==='and'&&run.length&&tokens[i+2]&&/^(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)/i.test(tokens[i+2]));
    if(isNum){run.push(bare);runRaw.push(t);}else{
      if(run.length){while(runRaw.length&&/^\s+$/.test(runRaw.at(-1)))runRaw.pop();flush();out.push(' ');}
      out.push(t);}
  }
  flush();
  return out.join('').replace(/\s{2,}/g,' ');
}
module.exports={wordsToDigits};
