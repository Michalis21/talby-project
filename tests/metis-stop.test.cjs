const test=require('node:test'),assert=require('node:assert/strict');
const {runCloudAction}=require('../src/core/cloud-actions.cjs');
for(const mode of ['immediate','delayed','transient','closed','cancelled']){
  test('explicit stop signal '+mode,async()=>{
    let clicks=0,reads=0;
    const c=new AbortController();
    const result=runCloudAction({goal:'Click Preview. Stop when Preview ready appears.',capable:true,settle:5,signal:c.signal,
      look:async()=>{
        if(clicks)reads++;
        if(clicks&&mode==='closed')throw Object.assign(Error('closed'),{code:'window'});
        return {window:{app:'Sample',pid:7,handle:'A'},items:['Preview','More'].map((name,i)=>({name,kind:'Button',ref:String(i+1)}))};
      },
      words:async()=>clicks&&!(mode==='delayed'&&reads<2||mode==='transient'&&reads>1)?'Preview ready':'',
      click:async()=>{clicks++;if(mode==='cancelled')c.abort()},
      ask:async()=>JSON.stringify({steps:[{do:'click',n:1},{do:'click',n:2}],finished:false,expect:'',say:''})});
    if(mode==='cancelled')await assert.rejects(result);
    else assert.equal((await result).state,['immediate','delayed'].includes(mode)?'done':'unproven');
    assert.equal(clicks,1);
  });
}
for(const mode of ['existing','late','wrong']){
  test('explicit stop outranks model '+mode,async()=>{
    let clicks=0,reads=0;
    const result=await runCloudAction({goal:'Click Preview. Stop when Preview ready appears.',capable:true,settle:0,
      look:async()=>({window:{app:'Sample',pid:7,handle:'A'},items:['Preview','More'].map((name,i)=>({name,kind:'Button',ref:String(i+1)}))}),
      words:async()=>mode==='existing'||clicks&&mode==='late'&&++reads>=2?'Preview ready':clicks?'Report loaded':'',
      click:async()=>{clicks++},
      ask:async()=>JSON.stringify({steps:mode==='wrong'?[{do:'click',n:1}]:[{do:'click',n:1},{do:'click',n:2}],finished:true,expect:'Report loaded',say:''})});
    assert.equal(clicks,mode==='existing'?0:1);
    assert.equal(result.state,mode==='late'?'done':'unproven');
  });
}
