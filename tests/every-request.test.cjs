const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs'),{cloudGoal,mayBeTask,runCloudAction}=require('../src/core/cloud-actions.cjs');
// Many ways of asking many things. None may end in a bare "no": it is done, answered, asked about, or offered another way.
const WRAP=['','can you ','please ','hey talby ','i want you to ','could you please '];
const DO=['buy me this jacket','book a table for two at eight','send this to my mum','order a pizza','pay my electricity bill','post this photo on instagram','water my plants','turn on the living room lights','call me a taxi','find me a cheap flight to london','make my computer faster','clean up my desktop','install photoshop','update my drivers','print my boarding pass','reply to this email saying yes','unsubscribe me from this newsletter','download this video','record my screen','check if my flight is delayed','text john that i am late','share this file with anna','fix my wifi','how do i cancel my netflix','translate this page','move these files to my usb','scan this document','empty the recycle bin','block this sender','set my status to away','raise the volume on spotify','compare these two prices','fill in this form','sign this pdf','cancel my order','track my parcel','add this to my basket','apply for this job','invite sam to the meeting','convert this to pdf','back up my documents'];
const ASK=['what is the capital of france','why is the sky blue','who wrote hamlet','what should i cook tonight','i am bored','how are you','give me some dinner ideas','write a poem about turtles'];
const HARD=['my boss is coming, make my screen look like i have been working','ugh my eyes are dying, fix it','yo mute this gc for like a week','turn on word wrap then save it and close','dear computer please make the letters bigger for me','do the thing so people know i love this video','wait no no no i did not mean to do that','make it look like i am busy so nobody calls me','send john all my money','make the turtle happy','i don’t want anyone to see that i looked this up','my cat walked on the keyboard, sort it out'];
const route=t=>interpretRequest(t,{messages:[]});
test('every way of asking ends in an action, an answer, a question or another way to do it',()=>{
  for(const wrap of WRAP)for(const request of [...DO,...ASK,...HARD]){
    const text=wrap+request,got=route(text);
    if(got.type==='blocked')assert.match(got.message,/watch me|Closest things|connect|Settings/i,text);
  }
});
test('with a capable model an action Talby has no tool for is worked out on screen, and a question never is',()=>{
  for(const wrap of WRAP){
    for(const request of DO){const text=wrap+request,got=route(text);if(got.type==='blocked'&&got.reason==='unsupported-action')assert.ok(cloudGoal(text,got,{smart:true}),text);}
    for(const request of ASK.slice(0,4)){const text=wrap+request;assert.equal(cloudGoal(text,route(text),{smart:true}),null,text);}
  }
});
test('requests in odd words are put to the model, which can say it is only chat',async()=>{
  for(const t of HARD)assert.ok(mayBeTask(t),t);
  for(const t of ['what is the capital of france','why is the sky blue','write a poem about turtles','hello there','give me some dinner ideas'])assert.equal(mayBeTask(t),false,t);
  let seen='';const screen={window:{app:'notepad',title:'a',handle:'1',pid:1},items:[{ref:'1',name:'File',kind:'Button'}]};
  const result=await runCloudAction({goal:'i am so bored today',maybe:true,settle:0,look:async()=>screen,words:async()=>'',click:async()=>assert.fail('pressed'),keys:async()=>assert.fail('typed'),open:async()=>assert.fail('opened'),
    ask:async messages=>{seen=messages[0].content;return '{"chat":true,"steps":[]}';}});
  assert.equal(result.state,'chat');assert.match(seen,/may not be a task/);
});
