'use strict';
const choices={style:['calm','warm','direct','analytical'],goals:['study','focus','writing','computer','planning','projects'],language:['auto','el','en'],responseLength:['concise','balanced','detailed'],voice:['choose','voice','text'],boundaries:['standard','ask'],tools:['browser','files','productivity']};
function initial(){return {revision:0,step:0,complete:false,style:'calm',goals:[],language:'auto',responseLength:'concise',voice:'choose',boundaries:'standard',tools:[]};}
function validate(value){
  if(!value||!Number.isInteger(value.revision)||value.revision<0||!Number.isInteger(value.step)||value.step<0||value.step>5||typeof value.complete!=='boolean'||value.complete&&value.step!==5)throw new Error('Invalid personalization state.');
  for(const [key,allowed] of Object.entries(choices)){
    const field=value[key];
    if(['goals','tools'].includes(key)){if(!Array.isArray(field)||field.length>allowed.length||new Set(field).size!==field.length||field.some(v=>!allowed.includes(v)))throw new Error('Choose supported personalization options.');}
    else if(!allowed.includes(field))throw new Error('Choose supported personalization options.');
  }
  return value;
}
function advance(current,value){
  if(!value||value.revision!==current.revision)throw new Error('Personalization changed. Reopen it to continue with your saved choices.');
  if(!Number.isInteger(value.step)||value.step<0||value.step>Math.min(5,current.step+1))throw new Error('Complete personalization in order.');
  const next={...current};for(const key of Object.keys(choices))if(Object.hasOwn(value,key))next[key]=structuredClone(value[key]);
  next.step=value.step;next.complete=value.complete===true;next.revision++;
  if(next.complete&&next.step!==5)throw new Error('Finish the five steps before completing personalization.');
  return validate(next);
}
module.exports={initial,validate,advance,choices};
