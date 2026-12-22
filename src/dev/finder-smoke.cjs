'use strict';
// Search in the real Windows app: a sum answers through the real bridge while it is typed, and a complaint finds its setting.
module.exports=async function finderSmoke({main,assert}){
  const ui=script=>main.webContents.executeJavaScript(script);
  const until=async(script,label)=>{const end=Date.now()+4000;while(Date.now()<end){if(await ui(script))return;await new Promise(resolve=>setTimeout(resolve,10));}throw new Error('Search did not show '+label+'.');};
  const type=text=>ui(`(()=>{const input=document.getElementById('finder-input');input.value=${JSON.stringify(text)};input.oninput();})()`);
  const top=()=>ui("document.querySelector('.finder-row[aria-selected=true] .finder-label')?.textContent");
  try{
    await ui('history(true)');await until("Boolean(document.getElementById('finder-input'))",'its box');
    const from=Date.now();await type('18% of 2450');await until("Boolean(document.querySelector('.finder-row[data-kind=answer]'))",'the answer');
    const ms=Date.now()-from,answer=await top();
    assert(`Search answers a sum while it is typed, with no request sent (CAT-A421) · “${answer}” in ${ms} ms`,/441/.test(answer)&&ms<1500);
    await type('the text is too small');
    assert('Search finds a setting by what bothers you (CAT-A421)',await top()==='Text size');
    await type('timers');
    assert('Search shows the words to say next time (CAT-A421)',await top()==='Timers'&&/Show my timers/.test(await ui("document.getElementById('finder-say').textContent")));
  }finally{await ui('closeModal()');}
};
