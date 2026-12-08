// These functions run in Chrome's isolated extension world. No caller-supplied
// JavaScript, page messages, cookies, storage or password values are evaluated.
export function inspectPage(expectedURL){
  try{
  if(location.href!==expectedURL)throw new Error('The page changed. Share it again.');
  const visible=el=>{const rect=el.getBoundingClientRect(),style=getComputedStyle(el);return rect.width>0&&rect.height>0&&rect.bottom>0&&rect.right>0&&rect.top<innerHeight&&rect.left<innerWidth&&style.display!=='none'&&style.visibility!=='hidden'&&style.opacity!=='0';};
  const label=el=>(el.getAttribute('aria-label')||[...(el.labels||[])].map(l=>l.innerText).join(' ')||el.getAttribute('placeholder')||el.innerText||el.getAttribute('title')||el.tagName.toLowerCase()).replace(/\s+/g,' ').trim().slice(0,180);
  const sensitive=el=>el.matches('input[type="password"],input[type="file"],input[type="hidden"]')||/^cc-|\bcc-(?:number|csc|exp)|password|passcode|secret|token|credit|card|cvv|cvc|otp|securitycode|socialsecurity|ssn|iban|one-time-code/i.test([el.name,el.id,el.autocomplete,el.getAttribute('aria-label'),...[...(el.labels||[])].map(l=>l.textContent)].join(' '))||/\bpin\b/i.test(el.name+' '+el.id)||/^(?:\d[ -]?){13,19}$/.test(String(el.value||'').trim());
  const info=el=>{const role=el.matches('a[href]')?'link':el.tagName==='TEXTAREA'?'textarea':el.tagName==='INPUT'?'input':'button',editable=!sensitive(el)&&(role==='textarea'||role==='input'&&['text','search','email','tel','url','number'].includes(el.type));return {role,editable,label:label(el),tag:el.tagName,type:el.type||'',href:role==='link'?el.href:''};};
  const uuid=()=>{const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;const hex=[...bytes].map(value=>value.toString(16).padStart(2,'0')).join('');return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');};
  const refs=new Map(),elements=[];const snapshotId=uuid();
  for(const el of document.querySelectorAll('a[href],button,input,textarea,[role="button"]')){
    if(elements.length>=80)break;if(!visible(el)||el.disabled||el.getAttribute('aria-disabled')==='true'||sensitive(el))continue;
    const data=info(el);if(data.role==='input'&&!data.editable)continue;if(data.role==='link'){try{if(!['http:','https:'].includes(new URL(data.href).protocol))continue;}catch{continue;}}
    const ref=uuid();refs.set(ref,{element:el,fingerprint:JSON.stringify(data)});elements.push({ref,role:data.role,editable:data.editable,label:data.label});
  }
  globalThis.__talbyPage={snapshotId,refs,expectedURL,visible,info,sensitive};
  // Form review: what each visible field holds now. Secret fields report only whether they are filled.
  const clip=(value,max)=>String(value||'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
  const labelText=l=>{const copy=l.cloneNode(true);copy.querySelectorAll('input,select,textarea,button').forEach(n=>n.remove());return copy.textContent;};
  const fieldLabel=el=>clip(el.getAttribute('aria-label')||[...(el.labels||[])].map(labelText).join(' ')||el.getAttribute('placeholder')||el.getAttribute('title')||el.name||el.id||el.type||el.tagName.toLowerCase(),180);
  const fields=[],radios=new Set(),focused=document.activeElement?.form;
  const scope=focused||[...document.forms].find(form=>[...form.elements].some(el=>el.matches('input,textarea,select')&&visible(el)))||document;
  for(const el of scope.querySelectorAll('input,textarea,select')){
    if(fields.length>=60)break;
    const type=el.tagName==='INPUT'?(el.type||'text'):el.tagName==='TEXTAREA'?'textarea':'select';
    if(['hidden','submit','button','reset','image','file'].includes(type)||!visible(el)||el.disabled)continue;
    const secret=sensitive(el),required=el.required===true||el.getAttribute('aria-required')==='true';
    const problem=el.willValidate&&!el.validity.valid?clip(el.validationMessage,120):'';
    if(type==='radio'){
      const group=el.name?[...(el.form||document).querySelectorAll('input[type="radio"]')].filter(r=>r.name===el.name):[el];
      if(el.name){if(radios.has(group[0]))continue;radios.add(group[0]);}
      const chosen=group.find(r=>r.checked);
      fields.push({label:clip(el.closest('fieldset')?.querySelector('legend')?.innerText||el.name||fieldLabel(el),180),kind:'choice',value:chosen?fieldLabel(chosen).slice(0,200):'',filled:!!chosen,required:group.some(r=>r.required),problem,secret:false});continue;
    }
    if(type==='checkbox'){fields.push({label:fieldLabel(el),kind:'checkbox',value:el.checked?'Checked':'Not checked',filled:el.checked,required,problem,secret:false});continue;}
    if(type==='select'){const chosen=[...el.selectedOptions].map(o=>clip(o.text,80)).filter(Boolean);fields.push({label:fieldLabel(el),kind:'select',value:clip(chosen.join(', '),200),filled:el.value!=='',required,problem,secret:false});continue;}
    fields.push({label:fieldLabel(el),kind:['textarea','email','tel','url','number','date','time','password'].includes(type)?type:'text',value:secret?'':clip(el.value,200),filled:el.value!=='',required,problem,secret});
  }
  const submitter=scope.querySelector('button[type="submit"],input[type="submit"],button:not([type])');
  const form={fields,submit:submitter&&visible(submitter)?clip(submitter.innerText||submitter.value||submitter.getAttribute('aria-label'),80):''};
  // Documents the page links to (PDF, Office, CSV, ZIP), or the page itself when Chrome shows a PDF.
  const files=[],seenFiles=new Set(),DOC=/\.(?:pdf|docx?|xlsx?|pptx?|csv|zip|epub|odt|ods|txt)$/i;
  if(document.contentType==='application/pdf')files.push({label:clip(document.title||location.pathname.split('/').pop(),180)||'PDF',url:location.href});
  for(const a of document.querySelectorAll('a[href]')){
    if(files.length>=20)break;let u;try{u=new URL(a.href);}catch{continue;}
    if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.href.length>2048||seenFiles.has(u.href))continue;
    if(!DOC.test(u.pathname)&&!/pdf/i.test(a.type||''))continue;
    seenFiles.add(u.href);files.push({label:clip(a.innerText||a.getAttribute('aria-label')||a.title||u.pathname.split('/').pop(),180)||'File',url:u.href});
  }
  return {url:location.href,title:document.title.slice(0,180),text:(document.body?.innerText||'').slice(0,20000),snapshotId,elements,form,files};
  }catch(error){return {talbyError:String(error?.message||'The page could not be read.').slice(0,240)};}
}
export function actOnPage({url,snapshotId,ref,action,value,entries}){
  let started=false;try{
  if(action==='fill'){
    // Several approved text fields at once; each value is read back from the page.
    const snapshot=globalThis.__talbyPage;
    if(!snapshot||snapshot.snapshotId!==snapshotId||snapshot.expectedURL!==url||location.href!==url||!Array.isArray(entries)||!entries.length||entries.length>30)throw new Error('The page target changed. Read the page again.');
    const targets=entries.map(({ref,value})=>{const entry=snapshot.refs.get(ref),element=entry?.element;
      if(!element?.isConnected||!snapshot.visible(element)||JSON.stringify(snapshot.info(element))!==entry.fingerprint||element.disabled||snapshot.sensitive(element)||!snapshot.info(element).editable||typeof value!=='string'||!value||value.length>2000||value.includes('\0'))throw new Error('A field changed or is protected. Read the page again.');
      return {element,value,ref};});
    globalThis.__talbyPage=null;started=true;
    const filled=targets.map(({element,value,ref})=>{const prototype=element.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(prototype,'value').set.call(element,value);
      element.dispatchEvent(new Event('input',{bubbles:true}));element.dispatchEvent(new Event('change',{bubbles:true}));return {ref,ok:element.value===value};});
    return {completed:true,url,filled};
  }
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
