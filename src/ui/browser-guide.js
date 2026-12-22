'use strict';
(()=>{
  let stage=1,busy=false,lastKey='',enabled=false;
  const $=id=>document.getElementById(id);
  async function request(action){return window.talby.browser({action});}
  async function run(action){if(busy)return;busy=true;const button=$('chrome-guide-next');if(button)button.disabled=true;try{await action();}catch(error){if($('browser-error'))$('browser-error').textContent=error.message;}finally{busy=false;render();if($('chrome-guide-next'))$('chrome-guide-next').disabled=false;}}
  function render(force=false){
    const host=$('browser-install');if(!host)return;
    const key=String(stage);if(!force&&key===lastKey&&host.querySelector('.chrome-guide'))return;lastKey=key;
    const connected=stage===4;
    host.innerHTML=`<section class="chrome-guide" aria-label="Chrome connection setup"><div class="chrome-guide-progress" aria-label="Setup progress">${['Prepare','Install','Share'].map((name,i)=>`<span ${Math.min(stage,3)===i+1?'aria-current="step"':''}><b>${i+1}</b>${name}</span>`).join('')}</div><h4>${connected?'Extension linked.':stage===1?'First, open Chrome’s extension settings.':stage===2?'Load the Talby extension.':'Connect Talby and share one tab.'}</h4><p>${connected?'Choose Share this tab in the extension on the page you want Talby to use.':stage===1?'We’ll copy the extension folder path and open Chrome. If needed, type chrome://extensions in the address bar. In Chrome, turn on Developer mode in the top-right corner.':stage===2?'Folder path copied. If Chrome opened a new tab, type chrome://extensions in the address bar and press Enter. Turn on Developer mode at the top right, then click Load unpacked at the top left. In the folder picker, press Alt+D, then Ctrl+V to paste the copied folder path. Press Enter, then Select Folder.':'Open the puzzle-piece menu beside Chrome’s address bar. Choose Talby, press Connect, then Share this tab. Choose Read only to start.'}</p><div class="access-row-actions"><button class="primary-button" id="chrome-guide-next">${stage===1?'Open Chrome & copy folder':stage===2?'I loaded Talby — next':'Check connection'}</button>${stage>1?'<button class="text-button" id="chrome-guide-back">Previous step</button>':''}</div><p id="chrome-guide-feedback" role="status"></p><details><summary>Need help?</summary><p>The extension is not in the Chrome Web Store yet. This one-time manual installation is required. Chrome settings pages cannot be shared; open a regular website first.</p><div class="access-row-actions"><button class="text-button" id="browser-open-extensions">Open extensions again</button><button class="text-button" id="browser-copy-path">Copy folder again</button><button class="text-button" id="browser-show-folder">Show folder</button></div></details></section>`;
    $('chrome-guide-next').onclick=()=>run(async()=>{
      if(stage===1){
        await request('copy-path');
        if(!enabled||!host.isConnected)return;
        await request('open-extensions');
        if(enabled&&host.isConnected&&stage===1)stage=2;
      }
      else if(stage===2)stage=3;
      else{const state=await request('status');if(!enabled||!host.isConnected)return;window.TalbyBrowser?.refresh(state);
        const feedback=$('chrome-guide-feedback');
        const linked=state.extensionConnected??(state.workspace?0:state.connected);
        if(feedback)feedback.textContent=linked?(state.shared?.length?'Choose a shared tab below, then read the page.':'Extension linked. Share a tab from the extension.'):'No extension connection yet. Check the Chrome profile, open Talby from the puzzle-piece menu and press Connect.';}
    });
    if($('chrome-guide-back'))$('chrome-guide-back').onclick=()=>{if(busy)return;stage=Math.max(1,stage-1);render(true);$('chrome-guide-next')?.focus();};
    $('browser-open-extensions').onclick=()=>run(()=>request('open-extensions'));
    $('browser-copy-path').onclick=()=>run(async()=>{await request('copy-path');toast('Folder path copied. Paste it into the folder picker with Ctrl+V.');});
    $('browser-show-folder').onclick=()=>run(()=>request('show-folder'));
  }
  function update(data){enabled=!!data.enabled;if(!enabled){stage=1;lastKey='';return;}if(data.connected>0&&stage<4)stage=4;else if(!data.connected&&stage===4)stage=3;render();}
  function opened(){
    if(!enabled||stage===4)return;
    stage=2;render(true);
  }
  window.TalbyChromeGuide={update,opened};
})();
