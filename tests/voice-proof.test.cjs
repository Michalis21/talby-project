'use strict';
// Every command Talby suggests must mean the same thing however a person happens to say it.
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const commands=require('../src/ui/commands.json');
const bare=s=>s.replace(/[.?!]+$/,'');
const WAYS={
  'all lower case':s=>s.toLowerCase(),'all capitals':s=>s.toUpperCase(),'no final punctuation':s=>bare(s.toLowerCase()),'a full stop added':s=>bare(s)+'.',
  'um first':s=>'Um, '+s,'hey, uh':s=>'Hey, uh, '+s,'Okay Talby first':s=>'Okay Talby, '+s,'um so … thanks':s=>'um so '+s.toLowerCase()+' thanks',
  'please last':s=>bare(s)+', please','for me':s=>bare(s)+' for me','can you':s=>'Can you '+s[0].toLowerCase()+s.slice(1),'could you … please':s=>'could you '+bare(s.toLowerCase())+' please','I want you to':s=>'I want you to '+s.toLowerCase(),
};
const meaning=r=>`${r.type}:${r.op||r.control||r.action||r.combo||''}`;
test(`every suggested command keeps its meaning in ${Object.keys(WAYS).length} spoken forms`,()=>{
  const changed=[];
  for(const {example} of commands){
    const want=meaning(interpretRequest(example));
    assert.ok(!want.startsWith('ai:'),`${example} should be done on the PC`);
    for(const [way,say] of Object.entries(WAYS)){const got=meaning(interpretRequest(say(example)));if(got!==want)changed.push(`${way}: “${say(example)}” ${want} → ${got}`);}
  }
  assert.deepEqual(changed,[]);
});
