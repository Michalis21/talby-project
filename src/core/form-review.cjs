'use strict';
// "Show me everything you entered before I submit it": reads what the form on the Talby
// Chrome page holds right now and lists it field by field, flagging empty required fields and
// anything the page itself says is invalid. Nothing is typed, clicked or sent anywhere, and
// password, card and code fields only say whether they are filled.
const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[’']/g,"'");
const FORM='(?:the |this |my |that )?(?:form|application form|sign ?up form|registration(?: form)?)';
const BEFORE='(?:,? (?:before|so) (?:i|we) (?:submit|send|pay|book|order|sign up|apply)(?: it)?)';
// An order, booking or checkout counts only with "before I pay/submit": "check my order" alone is order tracking.
const PURCHASE='(?:the |this |my )?(?:order|checkout|booking|application|details)';
const PATTERNS=[
  /^(?:please )?(?:show|tell|list|read)(?: me)? (?:everything|all|what) (?:you|i|we)(?:'ve| have)? (?:entered|filled(?: in| out)?|typed|put in|wrote|written)(?: (?:in|into|on) (?:the |this )?(?:form|page|fields))?(?:,? (?:before|so) (?:i|we) (?:submit|send|check)(?: it)?(?: out)?)?$/,
  new RegExp(`^(?:please )?(?:review|check|double[- ]check|look over|go over|verify|proofread|show me|read(?: me)?|summari[sz]e)(?: (?:everything|what's|what is|what i (?:entered|filled) )?(?:in|on))? (?:${FORM}(?: (?:fields|details|entries|answers))?${BEFORE}?|${PURCHASE}${BEFORE})(?: for me)?$`),
  new RegExp(`^(?:please )?(?:what (?:did|have) (?:i|you) (?:enter|entered|fill(?:ed)? in|type|typed|put) (?:in|into|on) ${FORM}|is (?:the |this |my )?form (?:ready|complete|ok|okay|filled(?: in| out)?(?: correctly)?)(?: to submit)?|am i ready to submit|can i submit (?:this|it|the form)(?: now)?|did i (?:miss|forget) anything (?:in|on) ${FORM})$`),
  /^(?:δειξε|πες|διαβασε)(?: μου)? (?:τι|ολα οσα) (?:συμπληρωσα|εγραψα|εβαλα|συμπληρωσες|εγραψες)(?: στη φορμα)?(?: πριν (?:την )?(?:υποβολη|υποβαλω|στειλω))?$/,
  /^(?:ελεγξε|τσεκαρε|κοιτα|ξανακοιτα)(?: μου)? (?:τη|την|αυτη τη|αυτην την) (?:φορμα|αιτηση|παραγγελια)(?: πριν (?:την )?(?:υποβολη|υποβαλω|στειλω))?$/
];
function parseFormReview(text){
  const f=fold(String(text||'').trim().replace(/\s+/g,' ')).replace(/[.!?]+$/,'');
  if(!f||f.length>200)return null;
  return PATTERNS.some(re=>re.test(f))?{type:'browser-capture',mode:'form'}:null;
}
const KINDS=new Set(['text','textarea','email','tel','url','number','date','time','password','select','checkbox','choice']);
const clean=(value,max)=>typeof value==='string'&&value.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value);
// The bridge accepts only this shape from the page; anything else is dropped as invalid.
function validForm(form){
  if(form===undefined)return null;
  if(!form||typeof form!=='object'||!Array.isArray(form.fields)||form.fields.length>60||!clean(form.submit,80))throw new Error('The browser returned an invalid form snapshot.');
  const fields=form.fields.map(f=>{
    if(!f||!clean(f.label,180)||!KINDS.has(f.kind)||!clean(f.value,200)||!clean(f.problem,120)||!['filled','required','secret'].every(k=>typeof f[k]==='boolean')||f.secret&&f.value)throw new Error('The browser returned an invalid form field.');
    return {label:f.label,kind:f.kind,value:f.value,filled:f.filled,required:f.required,problem:f.problem,secret:f.secret};
  });
  return {fields,submit:form.submit};
}
const md=s=>String(s).replace(/([*_[\]`])/g,'\\$1');
function formReviewMessage(page){
  const form=page?.form;
  if(!form||!form.fields.length)throw Object.assign(new Error('There’s no form on the Talby Chrome page right now. Open the form, click into it, then ask again.'),{notStarted:true});
  const {fields}=form,filled=fields.filter(f=>f.filled&&f.kind!=='checkbox'||f.kind==='checkbox'&&f.filled);
  const missing=fields.filter(f=>f.required&&!f.filled),flagged=fields.filter(f=>f.problem&&!(f.required&&!f.filled));
  const lines=fields.map(f=>{
    const value=f.secret?(f.filled?'•••• (hidden)':'empty'):f.kind==='checkbox'?f.value:f.filled&&f.value?f.value:'empty';
    const note=f.required&&!f.filled?' ⚠ required':f.problem?' ⚠ '+md(f.problem):'';
    return `- **${md(f.label)}**: ${f.secret||!f.filled||f.kind==='checkbox'?value:md(value)}${note}`;
  });
  const status=missing.length||flagged.length
    ?`Not ready yet: ${[missing.length?`${missing.length} required ${missing.length===1?'field is':'fields are'} empty (${missing.map(f=>f.label).slice(0,4).join(', ')})`:'',flagged.length?`${flagged.length} ${flagged.length===1?'field needs':'fields need'} a fix (${flagged.map(f=>f.label).slice(0,4).join(', ')})`:''].filter(Boolean).join(' and ')}.`
    :`Everything required is filled in.${form.submit?` When you’re happy, press “${form.submit}” yourself.`:''}`;
  const head=`**${md(page.title||'This form')}**: ${filled.length} of ${fields.length} ${fields.length===1?'field':'fields'} filled.`;
  return `${head}\n\n${lines.join('\n')}\n\n${status} Talby didn’t submit anything.`;
}
module.exports={parseFormReview,validForm,formReviewMessage};
