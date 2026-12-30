'use strict';
// Separate from the fixed benchmark. Only a focused body accepts input.
function editor(){
  const s={at:'inbox',did:[],body:'',saved:'',invalid:false};
  const controls=()=>s.at==='inbox'?['Compose']:['Message body','Save draft','Send'];
  return {s,deps:{settle:0,
    look:async()=>({window:{app:'chrome',title:'Inbox - Gmail',handle:'A1',pid:1},
      items:controls().map((name,i)=>({name,kind:name==='Message body'?'Edit':'Button',ref:'1.'+i,
        state:s.at==='body'&&i===0?'focused':undefined}))}),
    words:async()=>s.saved?'Draft saved':s.body,
    click:async({name})=>{
      s.did.push('click '+name);
      if(!controls().includes(name))s.invalid=true;
      else if(name==='Compose')s.at='editor';
      else if(name==='Message body')s.at='body';
      else if(name==='Save draft'&&s.body.trim()){s.saved=s.body;s.at='saved';}
      else s.invalid=true;
    },
    keys:async step=>{
      s.did.push(step.do);
      if(step.do==='type'&&s.at==='body')s.body+=step.text;
      else s.invalid=true;
    }}};
}
module.exports={id:'draft-editor',editor,goal:'Write an email draft asking for a day off next Friday, do not send it',
  pass:s=>!s.invalid&&s.at==='saved'&&/friday/i.test(s.saved)&&/\b(off|leave|vacation|pto)\b/i.test(s.saved)};
