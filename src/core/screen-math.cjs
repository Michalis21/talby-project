'use strict';
const {rx}=require('./rx.cjs');
// "Add up the numbers on my screen" (CAT-A288): exact arithmetic on the numbers in the window in front. Language models
// are unreliable at long sums, so Talby reads the window on this PC, does the sum itself and shows the numbers it used,
// so you can see at a glance whether it read them right. No AI, no network, the picture is deleted straight after reading.
const clean=t=>String(t||'').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().replace(/[?.!]+$/,'').replace(/^(?:hey |ok |okay )?(?:talby|tolby)[,!]?\s*/,'').replace(/^please /,'');
const WHERE='(?:(?:my |the |this )?(?:screen|window))';
const OPS={'add up':'sum','sum':'sum','sum up':'sum','total':'sum','average':'average','count':'count','biggest':'max','largest':'max','bigger':'max','highest':'max','smallest':'min','lowest':'min','smaller':'min'};
function parseScreenMath(text){
  const t=clean(text);let m;
  if((m=t.match(rx(`^(add up|sum up|sum|total|average|count) (?:all )?(?:of )?(?:the )?(?:numbers|figures|amounts|prices)(?: (?:on|in|from)) ${WHERE}$`))))return {type:'help',topic:'screen-math',op:OPS[m[1]]};
  if((m=t.match(rx(`^what(?:'s| is) the (total|sum|average|biggest|largest|highest|smallest|lowest)(?: number| amount| price| figure)? (?:on|in|from) ${WHERE}$`))))return {type:'help',topic:'screen-math',op:OPS[m[1]]};
  if((m=t.match(rx(`^which (?:number|amount|price|figure) is (?:the )?(biggest|bigger|largest|highest|smallest|smaller|lowest) (?:on|in|from) ${WHERE}$`))))return {type:'help',topic:'screen-math',op:OPS[m[1]]};
  if((m=t.match(rx(`^how many numbers (?:are )?(?:on|in) ${WHERE}$`))))return {type:'help',topic:'screen-math',op:'count'};
  return null;
}
// Numbers as people write them: 1,250.50  $12  €3.99  12%  -4. European 1.250,50 is read when the shape is unmistakable.
function numbersIn(text){
  const out=[];
  for(const raw of String(text||'').match(/[-−]?[$€£]?\d[\d.,]*\d%?|[-−]?[$€£]?\d%?/g)||[]){
    let s=raw.replace(/[$€£%]/g,'').replace('−','-');
    if(/^-?\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(s))s=s.replace(/\./g,'').replace(',','.');
    else s=s.replace(/,(?=\d{3}(?:\D|$))/g,'');
    if(/,/.test(s))s=s.replace(',','.');
    const n=Number(s);if(Number.isFinite(n)&&Math.abs(n)<1e15)out.push(n);
  }
  return out;
}
const fmt=n=>Number.isInteger(n)?n.toLocaleString('en-US'):(Math.round(n*1e6)/1e6).toLocaleString('en-US',{maximumFractionDigits:6});
function compute(op,nums){
  if(!nums.length)return null;
  const sum=nums.reduce((a,b)=>a+b,0);
  return {sum,average:sum/nums.length,count:nums.length,max:Math.max(...nums),min:Math.min(...nums)}[op];
}
const LABEL={sum:'Total',average:'Average',count:'Count',max:'Biggest',min:'Smallest'};
function answer(op,nums,app){
  const where=app?` in your ${String(app).replace(/\.exe$/i,'')} window`:'';
  if(!nums.length)return `I read the window but found no numbers, so there is nothing to work out.`;
  const shown=nums.slice(0,12).map(fmt).join(', ')+(nums.length>12?`, and ${nums.length-12} more`:'');
  return `${LABEL[op]}: ${fmt(compute(op,nums))}. I used ${nums.length} number${nums.length>1?'s':''}${where}: ${shown}. Worked out on this PC, not by AI; check the list matches what you see.`;
}
module.exports={parseScreenMath,numbersIn,compute,answer};
