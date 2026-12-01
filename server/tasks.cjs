'use strict';
const {fail}=require('./policy.cjs');
const {textRequirements}=require('../src/core/command-request.cjs');
const groups=require('./model-groups.json');
const CATEGORIES=Object.freeze(['conversation','summarization','reasoning','coding','research','file-analysis','data','planning','browser','desktop','multimodal']);
const CAPABILITIES=Object.freeze(['text','streaming','structured','tools','vision','audio','webSearch','browser','desktop']);
const fold=t=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const SENSITIVE=/\b(password|secret|api key|medical record|bank account)\b|κωδικος προσβασης|ιατρικ|τραπεζικ/;
// context is the earlier conversation that will be sent with the request: if it looks
// private, the whole request is treated as private, not just the newest message.
function classifyTask(text,{capabilities=['text'],privacy='standard',budgetMicro,maxOutput,minimumQuality='standard',inputMode='text',context=''}={}){
  if(typeof text!=='string'||!text.trim())fail(400,'input','Write a request.');
  if(!Array.isArray(capabilities)||capabilities.length>CAPABILITIES.length||capabilities.some(v=>!CAPABILITIES.includes(v)))fail(400,'capability','Unsupported task capability.');
  if(!['standard','local-only','eu-only'].includes(privacy))fail(400,'privacy','Unsupported data-processing requirement.');
  if(!['standard','high'].includes(minimumQuality))fail(400,'quality','Unsupported answer quality.');
  if(!Number.isSafeInteger(budgetMicro)||budgetMicro<0||!Number.isSafeInteger(maxOutput)||maxOutput<1)throw new Error('Task needs trusted finite limits.');
  const s=fold(text);
  let category='conversation';
  if(/\b(code|coding|debug|javascript|typescript|python|sql|stack trace|compile|function)\b|κωδικ|προγραμματισ/.test(s))category='coding';
  else if(/\b(summar[yi][sz]e|summary|extract)\b|συνοψ|περιληψη/.test(s))category='summarization';
  else if(/\b(csv|spreadsheet|dataset|statistics|median)\b|πινακα|στατιστικ/.test(s))category='data';
  else if(/\b(file|document|pdf|attachment)\b|αρχει|εγγραφ/.test(s))category='file-analysis';
  else if(/\b(research|latest|today|search the web)\b|ερευν|σημερα|διαδικτυ/.test(s))category='research';
  else if(/\b(prove|reasoning|analy[sz]e|compare|solve)\b|αποδει|συγκριν|επιλυ/.test(s))category='reasoning';
  else if(/\b(plan|workflow|steps)\b|σχεδιασ|βηματα/.test(s))category='planning';
  const required=new Set(['text',...capabilities]);
  // Text classification is advisory. Privileged executor requirements come from trusted tool contracts.
  if(required.has('desktop'))category='desktop';else if(required.has('browser'))category='browser';else if(required.has('vision')||required.has('audio'))category='multimodal';
  const shared=textRequirements(text);
  if(category==='research'||shared.required.includes('webSearch')){category='research';required.add('webSearch');}
  const simple=/^(?:what (?:is|are|does)|define|τι ειναι)\s/.test(s);
  const sensitive=SENSITIVE.test(s)||typeof context==='string'&&context.length>0&&SENSITIVE.test(fold(context));
  const advanced=minimumQuality==='high'||shared.quality==='high'||!simple&&['reasoning','coding','research','planning'].includes(category);
  const inputBytes=Buffer.byteLength(text);
  let group=groups.categories[category];
  if(category==='conversation'){
    if(advanced)group=groups.categories.reasoning;
    else if(inputMode==='voice')group=groups.voice;
    else if(inputBytes>groups.longConversationBytes)group=groups.longConversation;
  }
  return Object.freeze({category,group,required:Object.freeze([...required]),privacy,sensitivity:sensitive?'sensitive':'standard',risk:required.has('desktop')||required.has('browser')?'action':'text',quality:advanced?'high':'standard',simple,budgetMicro,maxOutput,inputBytes});
}
module.exports={classifyTask,CATEGORIES,CAPABILITIES};
