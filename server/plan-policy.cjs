'use strict';
const DEFAULT_PLANS=Object.freeze({
  free:Object.freeze({name:'Talby Free',dailyRequests:10,periodRequests:10,period:'day',maxInput:6000,maxOutput:1200,budgetMicro:100000}),
  premium:Object.freeze({name:'Talby Premium',dailyRequests:100,periodRequests:1000,period:'subscription',maxInput:12000,maxOutput:2400,budgetMicro:4000000})
});
const LAUNCH_OFFER=Object.freeze({amount:1499,currency:'eur',taxBehavior:'inclusive'});
function validatePlans(plans=DEFAULT_PLANS){
  if(!plans||Object.keys(plans).sort().join(',')!=='free,premium')throw new Error('Configure exactly the Free and Premium plans.');
  const result={};for(const [id,p] of Object.entries(plans)){
    if(!p||typeof p.name!=='string'||p.name.length<1||p.name.length>60||p.period!==(id==='free'?'day':'subscription'))throw new Error('Invalid plan definition.');
    for(const [key,max] of Object.entries({dailyRequests:100000,periodRequests:1000000,maxInput:80000,maxOutput:16000,budgetMicro:1000000000}))if(!Number.isSafeInteger(p[key])||p[key]<1||p[key]>max)throw new Error(`Invalid ${id} plan ${key}.`);
    result[id]=Object.freeze({...p});
  }return Object.freeze(result);
}
module.exports={DEFAULT_PLANS,LAUNCH_OFFER,validatePlans};
