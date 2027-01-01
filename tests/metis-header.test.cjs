const test=require('node:test'),assert=require('node:assert/strict');
const {workflow,nextAction}=require('../src/core/guarded-workflows.cjs');
const task={kind:'header'};
test('two distinct header operations required',()=>{
  for(const s of ['Could you freeze and bold the top row?','In Excel, bold the header row then freeze it','Freeze the first row and make it bold'])assert.deepEqual(workflow(s),task);
  for(const s of ['Bold the first row and make it bold','Freeze the top row and freeze it','Bold and freeze the first row then save'])assert.ok(!workflow(s));
});
const button=(name,state='selected',kind='Button')=>({name,kind,state,ref:name});
const frame=(extra=[],sheet='Sheet1')=>({window:{pid:7,app:'excel',title:'Book',handle:'A'},items:[button(sheet,'selected','TabItem'),button('Row 1'),...extra]});
for(const mode of ['same','sheet','row','off','missing','negative']){
  test('Excel changes ribbon '+mode,()=>{
    const seen={},moves=[{name:'Row 1'},{name:'Bold'}];
    const first=frame([button('Bold'),button('View','off')]);
    assert.equal(nextAction(task,first,'',moves,seen).want.name,'View');
    const after=frame(mode==='off'?[button('Bold','off')]:[],mode==='sheet'?'Sheet2':'Sheet1');
    if(mode==='row')after.items[1].ref='other';
    if(mode==='missing')after.items.shift();
    const result=nextAction(task,after,mode==='negative'?'First row not bold\nFirst row frozen':'First row frozen',[...moves,{name:'View'}],seen);
    assert.equal(Boolean(result?.proof),mode==='same');
  });
}
test('a command and an unbound toggle cannot prove row formatting',()=>{
  const f=frame([button('Bold')]);f.items.splice(1,1);
  assert.equal(nextAction(task,f,'Freeze Top Row done',[])?.proof,undefined);
  assert.equal(nextAction(task,f,'Top row is frozen and bold.',[])?.proof,'Header row bold and frozen');
});
