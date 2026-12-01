const $=id=>document.getElementById(id);let current=null;
async function ask(packet){const result=await chrome.runtime.sendMessage(packet);if(!result?.ok)throw new Error(result?.error||'Talby extension did not respond.');return result.data;}
function render(data){current=data;$('status').textContent=data.message;$('status-dot').dataset.connected=data.state==='connected';$('connect').textContent=data.state==='connected'?'Connected':data.state==='connecting'?'Connecting…':'Connect to Talby';$('connect').disabled=['connecting','connected'].includes(data.state);$('disconnect').hidden=!data.enabled;$('share').disabled=data.state!=='connected';$('shared').replaceChildren();
  if(!data.grants.length){const row=document.createElement('li');row.textContent='No tabs shared.';$('shared').append(row);}
  for(const grant of data.grants){const row=document.createElement('li'),text=document.createElement('span'),button=document.createElement('button');text.textContent=grant.title+' · '+(grant.mode==='interact'?'Interactions allowed':'Read only');text.title=grant.url;button.textContent='Stop sharing';button.className='quiet';button.onclick=()=>action({action:'revoke',id:grant.id});row.append(text,button);$('shared').append(row);}
}
async function action(value){$('error').textContent='';try{render(await ask(value));}catch(error){$('error').textContent=error.message;}}
$('connect').onclick=()=>action({action:'connect'});$('disconnect').onclick=()=>action({action:'disconnect'});$('share').onclick=()=>action({action:'share',mode:$('interact').checked?'interact':'read'});$('interact').onchange=()=>{$('share').textContent=$('interact').checked?'Share this tab · Allow interactions':'Share this tab · Read only';};
chrome.runtime.onMessage.addListener((packet,sender)=>{if(sender.id===chrome.runtime.id&&packet?.type==='talby-status')render(packet.data);});
action({action:'status'});
