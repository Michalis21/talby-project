'use strict';
// One button, "Enable recommended access", walks through the permissions Talby needs for
// everyday requests, one at a time, and then checks what was actually granted.
// It only starts each normal flow: Windows prompts, the folder picker and Google sign-in
// still ask the person themselves. Nothing is bypassed, and every item stays revocable
// in Access & extensions. Google is offered but not pre-selected (least privilege).
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.TalbyRecommendedAccess=api;})(typeof self!=='undefined'?self:this,function(){
  const STEPS=Object.freeze([
    {id:'microphone',title:'Microphone',why:'Hear “Hey Talby” and your requests. Speech is turned into text on this PC.',recommended:true},
    {id:'windows',title:'Windows',why:'Open, arrange and type into the apps you name. Talby asks before typing or clicking.',recommended:true},
    {id:'files',title:'One folder',why:'Read the files in a folder you pick, read-only. You can add more later.',recommended:true},
    {id:'chrome',title:'Chrome',why:'Read and act in web pages, in a separate Talby window of Chrome.',recommended:true},
    {id:'google',title:'Google account',why:'Sign in with Google. Identity only: no Gmail, Drive or Calendar.',recommended:false}
  ]);
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  // Polls the app state until check() decides, so a result is only reported once it is real.
  async function settle(api,check,{tries=12,every=500}={}){let last=null;for(let i=0;i<tries;i++){last=await api.snapshot();const verdict=check(last);if(verdict)return verdict;await wait(every);}return check(last,true)||{state:'pending',message:'Still starting. Check Access & extensions in a moment.'};}
  const RUN={
    async microphone(api){
      await api.audio(true);
      return settle(api,(s,final)=>{const mic=s?.mic||{};
        if(mic.state==='ready')return {state:'granted',message:'Listening for “Hey Talby”.'};
        if(mic.state==='error')return {state:'blocked',message:(mic.message||'Windows did not allow the microphone.')+' Turn on “Let desktop apps access your microphone” in Windows settings.',fix:'microphone-settings'};
        if(final&&['loading','starting','reconnecting'].includes(mic.state))return {state:'granted',message:'Voice is starting. The first start downloads the speech model.'};
        return null;});
    },
    async windows(api){
      await api.desktop({action:'enable'});
      return settle(api,s=>s?.desktop?.enabled?{state:'granted',message:'Talby can work with your open windows.'}:s?.desktop?.state==='error'?{state:'blocked',message:s.desktop.message||'Window access could not start.'}:null,{tries:6});
    },
    async files(api){
      const result=await api.access({action:'connect',name:'',mode:'read'});
      if(result?.cancelled)return {state:'skipped',message:'No folder chosen. You can connect one any time.'};
      return {state:'granted',message:'Folder connected, read-only.'};
    },
    async chrome(api){
      await api.browser({action:'workspace',enabled:true});
      return settle(api,s=>{const b=s?.browser||{};return b.workspace?{state:'granted',message:'Talby Chrome is connected.'}:b.state==='error'?{state:'blocked',message:b.message||'Chrome could not start. Is Chrome installed?'}:null;},{tries:20});
    },
    async google(api){
      await api.account('signin');
      return settle(api,s=>{const a=s?.account||{};return a.signedIn?{state:'granted',message:'Signed in with Google.'}:!a.configured?{state:'unavailable',message:'Google sign-in is not available in this build.'}:null;},{tries:4})
        .then(r=>r.state==='pending'?{state:'pending',message:'Finish signing in in your browser.'}:r);
    }
  };
  // Runs the chosen steps in order. A failed step never stops the rest.
  async function run(api,ids,report=()=>{}){
    const results={};
    for(const step of STEPS){if(!ids.includes(step.id))continue;
      report(step.id,{state:'working',message:'Waiting for you…'});
      let result;try{result=await RUN[step.id](api);}catch(error){result={state:'blocked',message:error?.message||'That did not work.'};}
      results[step.id]=result;report(step.id,result);
    }
    const counts=Object.values(results).reduce((c,r)=>{c[r.state]=(c[r.state]||0)+1;return c;},{});
    const done=counts.granted||0,total=Object.keys(results).length,needs=(counts.blocked||0)+(counts.unavailable||0);
    return {results,summary:needs?`${done} of ${total} ready. ${needs} need${needs===1?'s':''} attention below.`:done===total?`All ${total} ready.`:`${done} of ${total} ready. The rest can be set up any time.`};
  }
  return Object.freeze({STEPS,run});
});
