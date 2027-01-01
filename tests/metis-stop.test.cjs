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
for(const mode of ['brief','changed','button','disappeared','takeover']){
  test('native stop capture '+mode,async()=>{
    const {registerLabels}=require('../src/core/window-labels.cjs');
    let clicks=0,scans=0,paused=false;
    const result=await runCloudAction({goal:'Click Preview. Stop when Preview ready appears.',capable:true,settle:0,
      paused:()=>paused,words:async()=>'',
      look:async()=>{
        if(clicks&&++scans>1)throw Object.assign(Error('closed'),{code:'window'});
        const window={app:'Sample',pid:mode==='changed'&&clicks?9:7,handle:'A',started:123};
        registerLabels(window,async()=>{
          if(mode==='takeover'&&scans)paused=true;
          return {window,texts:clicks&&!(mode==='disappeared'&&scans)?['Preview ready']:[]};
        });
        return {window,items:[{name:mode==='button'&&clicks?'Preview ready':'Preview',kind:'Button',ref:'1'}]};
      },
      click:async()=>{clicks++},
      ask:async()=>JSON.stringify({steps:[{do:'click',n:1}],finished:true,expect:'Preview ready',say:''})});
    assert.equal(result.state,mode==='brief'?'done':mode==='takeover'?'paused':'unproven');
    assert.equal(clicks,1);
    assert.equal(scans,1);
  });
}
