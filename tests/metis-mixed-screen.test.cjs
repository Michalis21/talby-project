const test=require('node:test'),assert=require('node:assert/strict');
const {withWords}=require('../src/core/screen-words.cjs');
const {runCloudAction}=require('../src/core/cloud-actions.cjs');
const make=(prefix,n)=>Array.from({length:n},(_,i)=>({name:prefix+i,ref:prefix+i,kind:prefix==='tool'?'Button':'Words'}));
test('duplicate OCR does not displace controls',()=>{
  const tools=make('tool',99);
  assert.deepEqual(withWords(tools,tools.slice(0,40)),tools);
});
test('mixed screen retains focus, native target and late visual target',()=>{
  const tools=make('tool',99),labels=make('label',60);
  tools[98].state='focused';
  const list=withWords(tools,labels,'Click tool96 then label58');
  assert.equal(list.length,99);
  for(const item of [tools[98],tools[96],labels[58]])assert.ok(list.includes(item));
});
for(const mode of ['mixed','native','moving','no consent']){
  test('find an explicit visual control '+mode,async()=>{
    let reads=0,asks=0,pressed=0,first='';
    const window={title:'Art',app:'Paint',handle:'A',pid:42};
    const result=await runCloudAction({goal:'Click Brush',capable:true,settle:0,maySee:mode!=='no consent',
      look:async()=>({window,items:[{ref:'1',kind:'Button',name:mode==='native'?'Brush':'Tools',bounds:{x:mode==='moving'?Math.min(1,reads):0,y:10}}]}),
      see:async()=>{reads++;return {items:[{ref:'words:1.2',name:'Brush',kind:'Words',point:{x:reads===1?10:43,y:20}}],text:'Private sentence'}},
      words:async()=>pressed?'Brush ready':'',
      ask:async m=>{
        const text=m[1].content;
        if(!asks++)first=text;
        assert.doesNotMatch(text,/Private sentence/);
        return JSON.stringify({steps:mode==='no consent'?[]:[{do:'click',n:mode==='native'?1:2}],finished:mode!=='no consent',expect:'Brush ready',say:''});
      },
      click:async item=>{pressed++;assert.equal(item.name,'Brush');if(mode!=='native')assert.equal(item.point.x,43)}});
    if(mode==='no consent'){assert.equal(reads,0);assert.equal(pressed,0);return}
    if(mode==='native')assert.equal(reads,0);
    else {assert.match(first,/Words: Brush/);assert.ok(reads>=2);}
    assert.equal(asks,1);assert.equal(pressed,1);assert.equal(result.state,'done');
  });
}
for(const mode of ['new','preexisting','brief','wrong tab','ambiguous']){
  test('named visual action '+mode,async()=>{
    let clicks=0,reads=0,plans=0;
    const window={title:'Art',app:'Paint',handle:'A',pid:42};
    const result=await runCloudAction({goal:'Click Preview',maySee:true,capable:true,settle:0,
      look:async()=>({window:clicks&&mode==='wrong tab'?{...window,title:'Elsewhere'}:window,items:[{name:'Tools',kind:'Button',ref:'1'}]}),
      words:async()=>'',
      see:async()=>{
        const names=['Preview'];
        if(mode==='ambiguous')names.push('Preview');
        if(mode==='preexisting'||clicks&&(mode!=='brief'||!reads++))names.push('Preview ready');
        return {items:names.map((name,i)=>({kind:'Words',ref:'words:'+i,name,point:{x:plans?200:25,y:i}})),text:names.join(' ')};
      },
      ask:async()=>JSON.stringify({steps:plans++?[]:[{do:'click',name:'Preview'}],finished:true,expect:'Preview',say:''}),
      click:async i=>{assert.equal(i.point.x,200);clicks++}});
    assert.equal(clicks,mode==='ambiguous'?0:1);
    assert.equal(result.state==='done',mode==='new');
  });
}
