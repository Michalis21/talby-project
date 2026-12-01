// These functions run in Chrome's isolated extension world. No caller-supplied
// JavaScript, page messages, cookies, storage or password values are evaluated.
export function inspectPage(expectedURL){
  try{
  if(location.href!==expectedURL)throw new Error('The page changed. Share it again.');
  const visible=el=>{const rect=el.getBoundingClientRect(),style=getComputedStyle(el);return rect.width>0&&rect.height>0&&rect.bottom>0&&rect.right>0&&rect.top<innerHeight&&rect.left<innerWidth&&style.display!=='none'&&style.visibility!=='hidden'&&style.opacity!=='0';};
  const label=el=>(el.getAttribute('aria-label')||[...(el.labels||[])].map(l=>l.innerText).join(' ')||el.getAttribute('placeholder')||el.innerText||el.getAttribute('title')||el.tagName.toLowerCase()).replace(/\s+/g,' ').trim().slice(0,180);
  const sensitive=el=>el.matches('input[type="password"],input[type="file"],input[type="hidden"]')||/password|passcode|secret|token|credit|card|cvv|otp|securitycode|socialsecurity|one-time-code/i.test([el.name,el.id,el.autocomplete,el.getAttribute('aria-label')].join(' '))||/\bpin\b/i.test(el.name+' '+el.id);
  const info=el=>{const role=el.matches('a[href]')?'link':el.tagName==='TEXTAREA'?'textarea':el.tagName==='INPUT'?'input':'button',editable=!sensitive(el)&&(role==='textarea'||role==='input'&&['text','search','email','tel','url','number'].includes(el.type));return {role,editable,label:label(el),tag:el.tagName,type:el.type||'',href:role==='link'?el.href:''};};
  const uuid=()=>{const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;const hex=[...bytes].map(value=>value.toString(16).padStart(2,'0')).join('');return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');};
  const refs=new Map(),elements=[];const snapshotId=uuid();
  for(const el of document.querySelectorAll('a[href],button,input,textarea,[role="button"]')){
    if(elements.length>=80)break;if(!visible(el)||el.disabled||el.getAttribute('aria-disabled')==='true'||sensitive(el))continue;
    const data=info(el);if(data.role==='input'&&!data.editable)continue;if(data.role==='link'){try{if(!['http:','https:'].includes(new URL(data.href).protocol))continue;}catch{continue;}}
    const ref=uuid();refs.set(ref,{element:el,fingerprint:JSON.stringify(data)});elements.push({ref,role:data.role,editable:data.editable,label:data.label});
  }
  globalThis.__talbyPage={snapshotId,refs,expectedURL,visible,info,sensitive};
  return {url:location.href,title:document.title.slice(0,180),text:(document.body?.innerText||'').slice(0,20000),snapshotId,elements};
  }catch(error){return {talbyError:String(error?.message||'The page could not be read.').slice(0,240)};}
}
export function actOnPage({url,snapshotId,ref,action,value}){
  let started=false;try{
  const snapshot=globalThis.__talbyPage,entry=snapshot?.refs.get(ref);
  if(!snapshot||snapshot.snapshotId!==snapshotId||snapshot.expectedURL!==url||location.href!==url||!entry?.element?.isConnected||!snapshot.visible(entry.element))throw new Error('The page target changed. Read the page again.');
  const element=entry.element,info=snapshot.info(element);if(JSON.stringify(info)!==entry.fingerprint||element.disabled||element.getAttribute('aria-disabled')==='true'||snapshot.sensitive(element))throw new Error('The page target changed or is protected.');
  globalThis.__talbyPage=null;
  if(action==='click'){
    if(!['link','button'].includes(info.role))throw new Error('Choose a visible link or button.');
    started=true;HTMLElement.prototype.click.call(element);return {completed:true,url};
  }
  if(action==='type'){
    if(!info.editable||typeof value!=='string'||!value||value.length>2000||value.includes('\0'))throw new Error('Choose an ordinary text field. Protected fields cannot be filled.');
    started=true;const prototype=element.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(prototype,'value').set.call(element,value);
    element.dispatchEvent(new Event('input',{bubbles:true}));element.dispatchEvent(new Event('change',{bubbles:true}));
    if(element.value!==value)throw new Error('The page did not retain the entered text. Check it before retrying.');return {completed:true,url};
  }
  throw new Error('Unsupported browser interaction.');
  }catch(error){return {talbyError:String(error?.message||'The page target changed.').slice(0,240),mayHaveRun:started};}
}
export function scrollPage({url,direction}){
  try{
  if(location.href!==url||!['up','down'].includes(direction))throw new Error('The page changed or the direction is invalid.');
  const before=window.scrollY;window.scrollBy({top:(direction==='up'?-1:1)*Math.max(200,innerHeight*.75),behavior:'instant'});globalThis.__talbyPage=null;return {completed:true,url,moved:window.scrollY!==before};
  }catch(error){return {talbyError:String(error?.message||'The page could not be scrolled.').slice(0,240)};}
}
