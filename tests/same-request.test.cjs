const test=require('node:test');
const assert=require('node:assert');
const {same}=require('../src/core/same-request.cjs');
const moves=require('../src/core/learned-moves.cjs');

test('the same request in other words is the same',()=>{
  for(const [a,b] of [['make a new folder','create a folder'],['turn on dark mode','could you switch dark mode on please'],['open the sales report','bring up my sales report for me'],
    ['export the picture','Hey Talby, export the image'],['find the invoice','can you search for the invoice'],['empty the list in notepad','please empty my list']])
    assert.ok(same(a,b,'notepad'),`${a} / ${b}`);
});
test('a different request is never the same',()=>{
  for(const [a,b] of [['turn on dark mode','turn off dark mode'],['copy notes to backup','copy backup to notes'],['delete page 2','delete page 3'],['save the file','export the file'],
    ['mute the chat','do not mute the chat'],['open word','close word'],['open the start menu','open the menu'],['new tab','close tab']])
    assert.ok(!same(a,b),`${a} / ${b}`);
});
const learned=(goal,app,list,expect='Saved')=>[{key:moves.keyOf(goal,app),expect,moves:list,at:1}];
test('a learned task answers to another wording, in its own app only',()=>{
  const list=learned('turn on focus view','Word',[{do:'click',name:'Focus',kind:'Button'}]);
  assert.ok(moves.recall(list,'please switch focus view on','Word'));
  assert.strictEqual(moves.recall(list,'please switch focus view on','Excel'),null);
  assert.deepStrictEqual(moves.knows(list,'can you enable focus view'),{alias:'can you enable focus view',goal:'can you enable focus view',app:'word',said:'can you enable focus view',reworded:true});
  assert.strictEqual(moves.knows(list,'disable focus view'),null);
});
test('the one new word still changes when the rest is reworded',()=>{
  const list=learned('make a new folder called Holiday','explorer',[{do:'click',name:'New folder',kind:'Button'},{do:'type',text:'Holiday'},{do:'key',combo:'enter'}],'Holiday');
  list[0].slot={before:'',after:'',app:'explorer'};
  const found=moves.recall(list,'could you create a folder named Tax 2026 please','explorer');
  assert.strictEqual(found.moves[1].text,'Tax 2026');
  assert.strictEqual(found.expect,'Tax 2026');
  assert.strictEqual(moves.recall(list,'create a folder named Work and share it','explorer'),null);
});
test('a task that types words never types words that were not said',()=>{
  const list=learned('search the photo','Photos',[{do:'type',text:'photo'},{do:'key',combo:'enter'}]);
  assert.strictEqual(moves.recall(list,'find the image','Photos'),null);
});

test('a fill-in task whose blank follows “called” is shared, and works on another PC in other words',()=>{
  const {shareable,accept}=require('../src/core/shared-moves.cjs');
  const entry={key:moves.keyOf('make a folder called Holiday','explorer'),expect:'Holiday',moves:[{do:'click',name:'New folder',kind:'Button'},{do:'type',text:'Holiday'}],at:1,runs:1,slot:{before:'',after:'',app:'explorer'}};
  const recipe=shareable(entry);
  assert.strictEqual(recipe.goal,'make a folder called namehere');
  assert.ok(!JSON.stringify(recipe).toLowerCase().includes('holiday'));
  assert.strictEqual(moves.recall([accept(recipe).entry],'create a new folder named Work','explorer').moves[1].text,'Work');
  assert.strictEqual(shareable({...entry,key:moves.keyOf('make a folder for Anna called Holiday','explorer')}),null);
});

test('learned tasks chain in one sentence, each said its own way',()=>{
  const list=[...learned('turn on focus view','word',[{do:'click',name:'Focus',kind:'Button'}]),...learned('export the picture','photos',[{do:'click',name:'Export',kind:'Button'}])];
  assert.deepStrictEqual(moves.chain(list,'enable focus view, then export my image').map(t=>t.app),['word','photos']);
  assert.strictEqual(moves.chain(list,'enable focus view, then make me a sandwich'),null);
});

test('a first question goes back to the request once; a second one is put to the person',async()=>{
  const {runCloudAction}=require('../src/core/cloud-actions.cjs');
  const window={app:'explorer',title:'Downloads',handle:1,pid:2},items=[{ref:1,name:'Sort',kind:'Button'}];let asked=0;
  const result=await runCloudAction({goal:'Sort this list by size',capable:true,look:async()=>({window,items}),ask:async()=>{asked++;return JSON.stringify({steps:[],say:'Which column should I sort by?',finished:false,expect:''});},press:async()=>{},wait:async()=>{},words:async()=>''});
  assert.strictEqual(asked,2);
  assert.strictEqual(result.state,'question');
});

test('with no AI, only a request to do something is offered to be shown once, in words that start it',()=>{
  const {looksLikeDoing,SHOW_ME}=require('../src/core/cloud-actions.cjs'),{parseShowOnce}=require('../src/core/show-once.cjs');
  assert.ok(looksLikeDoing('turn on word wrap'));
  assert.ok(!looksLikeDoing('what is word wrap'));
  assert.ok(SHOW_ME.includes('Say watch me')&&parseShowOnce('watch me'));
});

test('loose wording is the same only when every word that matters is there',()=>{
  for(const [a,b] of [['turn on focus view','get the focus view on for me'],['turn on focus view','focus view, switch it on'],['open the quarterly report','quarterly report, go ahead and open it']])
    assert.ok(same(a,b),`${a} / ${b}`);
  for(const [a,b] of [['open the quarterly report','archive the quarterly report'],['turn on focus view','turn off focus view'],['copy notes to backup','copy backup to notes'],['export the report','export the report as pdf'],['open focus view','open view'],['zoom 150','zoom 200']])
    assert.ok(!same(a,b),`${a} / ${b}`);
});
