const test=require('node:test'),assert=require('node:assert/strict');
const {cloudGoal,runCloudAction}=require('../src/core/cloud-actions.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {mailTarget,documentPrompt}=require('../src/core/writing-target.cjs');
const route=q=>cloudGoal(q,interpretRequest(q),{smart:true,writing:true});
const goal='Write a short brief about AI in this document';
const line='An English paragraph about the topic.';
const model=(extra=[])=>JSON.stringify({steps:[{do:'type',text:line},...extra],finished:false,expect:'',say:''});
test('explicit target required, no instructions inside ordinary writing requests',()=>{
  for(const q of [goal,'Could you draft an overview of astronomy in the open document?','In this document, write a paragraph about space'])assert.equal(route(q),q);
  for(const q of ['Write a poem','Write a paragraph about editing documents','Do not write a brief about AI in this document','Write a title for this document','Write a paragraph about AI then delete this document','Write a paragraph about AI in this document and publish it'])assert.equal(documentPrompt(q),null);
  for(const q of ['Draft an email asking for Friday off, do not send','Prepare a draft asking to reschedule, do not send','Can you write a draft asking for Friday off, leave it unsent?'])assert.equal(route(q),q);
  for(const q of ['Draft an email to Alex, do not send','Draft an email to me','Draft an email but do not send then forward it','Draft an email in Gmail and Outlook, leave it unsent'])assert.equal(mailTarget(q),null);
});
for(const mode of ['ok','wrong app','switched','duplicate','no proof','malformed','takeover','wrong field']){
  test('document insertion '+mode,async()=>{
    let asks=0,writes=0;
    const r=await runCloudAction({goal,capable:true,settle:0,
      look:async()=>({window:{pid:7,handle:'1',app:mode==='wrong app'?'chrome':'WINWORD',title:asks&&mode==='switched'?'Other':'Private document'},
        items:[{ref:'1',name:'Private editor',kind:mode==='wrong field'?'Edit':'Document',state:'focused'}]}),
      words:async()=>mode==='duplicate'||writes&&mode!=='no proof'?line:'Private content',
      ask:async m=>{asks++;assert.doesNotMatch(JSON.stringify(m),/Private/);return model(mode==='malformed'?[{do:'key',combo:'enter'}]:[])},
      paused:()=>mode==='takeover'&&asks>0,keys:async s=>{writes++;assert.equal(s.text,line)}});
    assert.equal(writes,['ok','no proof'].includes(mode)?1:0);
    assert.equal(r.state==='done',mode==='ok');
    assert.equal(asks,['wrong app','wrong field'].includes(mode)?0:1);
  });
}
test('mail app destination cannot drift',async()=>{
  const t=require('../scripts/draft-editor.cjs'),{s,deps}=t.editor();
  const r=await runCloudAction({goal:'Draft an email in Outlook asking for Friday off, do not send',...deps,capable:true,ask:()=>assert.fail()});
  assert.equal(r.state,'stuck');assert.deepEqual(s.did,[]);
});
test('spoken unsent email stays in the guarded compose path',async()=>{
  for(const goal of ['Draft an email asking for Friday off, do not send','Prepare a draft asking to reschedule Friday, leave it unsent','Can you write a draft asking for Friday off, leave it unsent?']){
    const t=require('../scripts/draft-editor.cjs'),{s,deps}=t.editor();
    const r=await runCloudAction({goal,...deps,capable:true,ask:async()=>model().replace(line,'May I move our Friday meeting?')});
    assert.equal(r.state,'done');assert.ok(s.saved.includes('Friday'));assert.equal(s.invalid,false);
    assert.ok(!s.did.includes('click Send'));
  }
});
for(const mode of ['ok','existing','dirty','other','change','failed','no proof']){
  test('launch and write in Notepad '+mode,async()=>{
    let opened=false,asks=0,writes=0;
    const q='Open Notepad and write a short poem about the sea';
    assert.equal(route(q),q);
    const r=await runCloudAction({goal:q,capable:true,settle:0,
      open:async name=>{assert.equal(name,'notepad');opened=true;return mode!=='failed'},
      look:async()=>!opened?{window:{app:'chrome',handle:'1',pid:1,title:'Private'},items:[]}:
        {window:{app:mode==='other'?'WINWORD':'Notepad.exe',pid:2,handle:'2',
          title:mode==='existing'||mode==='change'&&asks?'Private.txt - Notepad':mode==='dirty'?'*Untitled - Notepad':'Untitled - Notepad'},
          items:[{ref:'2',kind:'Document',state:'focused',name:'Private'}]},
      words:async()=>writes&&mode!=='no proof'?line:'',
      ask:async m=>{asks++;assert.equal(m[1].content,'write a short poem about the sea');return model()},
      keys:async s=>{writes++;assert.equal(s.text,line)}});
    assert.equal(opened,true);
    assert.equal(asks,['ok','change','no proof'].includes(mode)?1:0);
    assert.equal(writes,['ok','no proof'].includes(mode)?1:0);
    assert.equal(r.state==='done',mode==='ok');
  });
}
