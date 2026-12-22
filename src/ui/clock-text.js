'use strict';
// The same clock as Talby's answers (core/clock.cjs): the one Windows uses, sent with every state.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.TalbyClock=api;})(typeof globalThis==='object'?globalThis:this,()=>{
  let cycle=null,format=null;
  return {
    follow(value){if(value!==cycle&&(value==='h12'||value==='h23')){cycle=value;format=null;}},
    text(when){
      const date=when instanceof Date?when:new Date(when);if(!Number.isFinite(date.getTime()))return '';
      format??=new Intl.DateTimeFormat(cycle?cycle==='h12'?'en-US':'en-GB':undefined,{hour:cycle==='h23'?'2-digit':'numeric',minute:'2-digit',...(cycle?{hourCycle:cycle}:{})});
      return format.format(date);
    }
  };
});
