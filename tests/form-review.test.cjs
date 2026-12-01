'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parseIntent}=require('../src/core/intent.cjs');
const {validateAction,actionReview}=require('../src/core/action-registry.cjs');
const {parseFormReview,validForm,formReviewMessage}=require('../src/core/form-review.cjs');

test('asking to review a form before submitting reads the form, in English and Greek',()=>{
  for(const text of ['Show me everything you entered before I submit it.','Review this form before I submit','Is the form ready to submit?','Can I submit this?','Did I miss anything in the form?','What did I enter in the form?','Check my order before I pay','Double-check the application before I send it','Δείξε μου τι συμπλήρωσα','Έλεγξε τη φόρμα πριν την υποβολή']){
    assert.deepEqual(parseIntent(text),{type:'browser-capture',mode:'form'},text);
    assert.deepEqual(validateAction(parseIntent(text)),{type:'browser-capture',mode:'form'},text);
  }
});

test('everyday sentences that only sound similar are left alone',()=>{
  for(const text of ['Did I miss anything?','What did I enter?','Check my order','Show me the price on this page','Review my week','Fill in this form'])
    assert.equal(parseFormReview(text),null,text);
  assert.notDeepEqual(parseIntent('Check my order'),{type:'browser-capture',mode:'form'});
  assert.throws(()=>validateAction({type:'browser-capture',mode:'form',url:'https://example.com'}));
  assert.throws(()=>validateAction({type:'browser-capture',mode:'form',question:'x'}));
});

const field=(label,extra={})=>({label,kind:'text',value:'',filled:false,required:false,problem:'',secret:false,...extra});
test('the bridge accepts only a well-formed form and never a secret value',()=>{
  assert.equal(validForm(undefined),null);
  const ok={fields:[field('Name',{value:'Mike',filled:true}),field('Password',{kind:'password',filled:true,secret:true})],submit:'Send'};
  assert.deepEqual(validForm(ok),ok);
  for(const bad of [null,{fields:'x',submit:''},{fields:[],submit:'x'.repeat(81)},{fields:Array(61).fill(field('a')),submit:''},
    {fields:[field('Password',{kind:'password',value:'hunter2',filled:true,secret:true})],submit:''},
    {fields:[field('a',{kind:'script'})],submit:''},{fields:[field('a',{value:'x'.repeat(201)})],submit:''},{fields:[field('a\u0007')],submit:''},{fields:[{...field('a'),required:'yes'}],submit:''}])
    assert.throws(()=>validForm(bad),JSON.stringify(bad)?.slice(0,60));
  // Extra properties from the page are dropped.
  assert.deepEqual(validForm({fields:[{...field('a'),html:'<b>'}],submit:''}).fields[0],field('a'));
});

test('the review lists each field, hides secrets, flags what blocks submitting and never submits',()=>{
  const page={title:'Sign up',form:{submit:'Create account',fields:[
    field('Email',{kind:'email',value:'mike@',filled:true,required:true,problem:'Please enter a part following “@”.'}),
    field('Password',{kind:'password',filled:true,secret:true,required:true}),
    field('Country',{kind:'select',value:'Greece',filled:true}),
    field('Phone',{kind:'tel',required:true}),
    field('News*letter',{kind:'checkbox',value:'Not checked'})]}};
  const message=formReviewMessage(page);
  assert.match(message,/^\*\*Sign up\*\*: 3 of 5 fields filled\./);
  assert.match(message,/- \*\*Email\*\*: mike@ ⚠ Please enter a part following “@”\./);
  assert.match(message,/- \*\*Password\*\*: •••• \(hidden\)/);
  assert.match(message,/- \*\*Phone\*\*: empty ⚠ required/);
  assert.match(message,/- \*\*News\\\*letter\*\*: Not checked/);
  assert.match(message,/Not ready yet: 1 required field is empty \(Phone\) and 1 field needs a fix \(Email\)\. Talby didn’t submit anything\.$/);
  const ready=formReviewMessage({title:'Sign up',form:{submit:'Create account',fields:[field('Name',{value:'Mike',filled:true,required:true})]}});
  assert.match(ready,/1 of 1 field filled\.[\s\S]*Everything required is filled in\. When you’re happy, press “Create account” yourself\. Talby didn’t submit anything\.$/);
  assert.throws(()=>formReviewMessage({title:'News',form:{fields:[],submit:''}}),/no form/);
  assert.throws(()=>formReviewMessage({title:'News'}),/no form/);
});

test('the approval card says nothing is typed, clicked, submitted or sent',()=>{
  const review=actionReview({type:'browser-capture',mode:'form'});
  assert.match(review.data,/Nothing is typed, clicked or submitted/);
  assert.match(review.recipient,/Nothing is sent anywhere/);
});

test('the executor reads the pinned page once and returns the review as verified page evidence',async()=>{
  const {captureBrowserPage}=require('../src/core/browser-source.cjs');
  const page={title:'Sign up',url:'https://shop.example.test/join',text:'Join',elements:[],form:{submit:'Join',fields:[field('Name',{value:'Mike',filled:true,required:true})]}};
  const grant={id:'t1',url:page.url,mode:'read',clientId:'c1'};let reads=0;
  const browser={grant:()=>grant,select(){},read:async()=>{reads++;return page;}};
  const result=await captureBrowserPage({type:'browser-capture',mode:'form'},{browser,resource:{browser:{...grant}}});
  assert.equal(reads,1);assert.equal(result.kind,'browser');assert.deepEqual(result.evidence,{state:'verified',method:'chrome-current-page'});
  assert.match(result.message,/\*\*Name\*\*: Mike/);
  await assert.rejects(captureBrowserPage({type:'browser-capture',mode:'form'},{browser:{...browser,read:async()=>({...page,form:undefined})},resource:{browser:{...grant}}}),e=>e.notStarted===true);
});
