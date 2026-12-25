'use strict';
// The profile corner people know from other chat apps: your initial, and behind it the few things that are about you.
window.TalbyProfile=(()=>{
  const button=document.getElementById('profile-button'),initial=document.getElementById('profile-initial'),menu=document.getElementById('profile-menu');
  if(!button||!menu)return null;
  const PERSON='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5c1.4-3.3 4-4.5 7-4.5s5.6 1.2 7 4.5"/></svg>';
  const KEY='talby-avatar-v1',COLOURS={lagoon:'#1f8a74',ocean:'#2f6fd0',plum:'#7a4fc4',coral:'#d1603f',rose:'#c2457a',ink:'#22302b'};
  let who='',google='',done=0,free=null,actions={},choice=read();
  // The picture is kept in this window's own storage on this PC.
  function read(){
    try{const saved=JSON.parse(localStorage.getItem(KEY));
      if(saved?.kind==='photo'&&/^data:image\/(jpeg|png|webp);base64,/.test(saved.data))return saved;
      if(saved?.kind==='colour'&&COLOURS[saved.colour])return saved;
      if(saved?.kind==='initial')return saved;}catch{}
    return null;
  }
  function choose(next){choice=next;try{next?localStorage.setItem(KEY,JSON.stringify(next)):localStorage.removeItem(KEY);}catch{}paint();}
  // Your own choice wins; otherwise the Google picture when signed in; otherwise your initial.
  function fill(node){
    const src=choice?.kind==='photo'?choice.data:!choice?google:'';
    node.textContent='';node.style.background=choice?.kind==='colour'?COLOURS[choice.colour]:'';node.classList.toggle('tinted',choice?.kind==='colour');
    if(src){const img=document.createElement('img');img.alt='';img.referrerPolicy='no-referrer';img.src=src;img.onerror=()=>{img.remove();letter(node);};node.append(img);}
    else letter(node);
  }
  function letter(node){if(who)node.textContent=Array.from(who)[0].toUpperCase();else node.innerHTML=PERSON;}
  function paint(){fill(initial);const big=menu.querySelector('.profile-face');if(big)fill(big);}
  function name(value){const next=String(value||'').trim();if(next===who)return;who=next;paint();}
  function photo(url){const next=String(url||'');if(next===google)return;google=next;paint();}
  // A chosen photo is cropped to a square and shrunk before it is kept.
  async function usePhoto(file){
    try{
      const bitmap=await createImageBitmap(file),side=Math.min(bitmap.width,bitmap.height),canvas=document.createElement('canvas');canvas.width=canvas.height=128;
      canvas.getContext('2d').drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,128,128);bitmap.close?.();
      choose({kind:'photo',data:canvas.toDataURL('image/jpeg',.86)});return true;
    }catch{return false;}
  }
  function picker(){
    const panel=el('div','profile-picker');panel.hidden=true;
    const swatches=el('div','profile-swatches');
    for(const [key,value] of Object.entries(COLOURS)){
      const dot=el('button','profile-swatch');dot.type='button';dot.title=key;dot.setAttribute('aria-label',`Colour: ${key}`);dot.style.background=value;
      dot.onclick=()=>choose({kind:'colour',colour:key});swatches.append(dot);
    }
    const input=el('input','');input.type='file';input.accept='image/png,image/jpeg,image/webp';input.hidden=true;
    const note=el('span','profile-note');note.setAttribute('role','status');
    input.onchange=async()=>{if(input.files[0])note.textContent=await usePhoto(input.files[0])?'':'That picture couldn’t be opened. Try a JPG or PNG.';input.value='';};
    const option=(label,run)=>{const b=el('button','profile-option',label);b.type='button';b.onclick=run;return b;};
    panel.append(swatches,option('Upload a photo…',()=>input.click()),option(google?'Use my Google picture':'Use my initial',()=>choose(null)));
    if(google)panel.append(option('Use my initial',()=>choose({kind:'initial'})));
    panel.append(input,note);return panel;
  }
  function el(tag,className,text){const node=document.createElement(tag);node.className=className;if(text!==undefined)node.textContent=text;return node;}
  function close(refocus){
    if(menu.hidden)return;menu.hidden=true;button.setAttribute('aria-expanded','false');
    if(refocus)button.focus();
  }
  // Today's cloud allowance at a glance: the same numbers Settings shows. Actions on this PC never count.
  function usage(){
    const row=el('button','profile-usage'),known=free?.connected&&Number.isFinite(free.remaining)&&Number.isFinite(free.limit)&&free.limit>0;
    row.type='button';row.setAttribute('role','menuitem');row.classList.add('profile-item');
    const line=el('span','profile-usage-line');line.append(el('span','','Cloud requests today'),el('strong','',known?`${free.exact?'':'about '}${free.remaining} of ${free.limit} left`:'Not connected'));
    const track=el('span','profile-bar'),fill=el('i',''),share=known?Math.max(0,Math.min(1,free.remaining/free.limit)):0;
    fill.style.width=`${Math.round(share*100)}%`;track.dataset.level=share>.4?'good':share>.15?'low':'out';track.append(fill);
    const note=free?.resetsAt?`Back at ${window.TalbyClock.text(new Date(free.resetsAt))}. Actions on this PC still work.`:known?'A quick answer uses 1. A longer task uses 1 per step. Actions on this PC use none.':'Connect free cloud to use them.';
    row.append(line,track,el('span','profile-note',note));row.onclick=()=>{close(false);actions.openCloud?.();};return row;
  }
  function open(){
    menu.textContent='';
    const head=el('div','profile-head'),face=el('button','profile-face'),words=el('div','profile-words'),panel=picker();
    face.type='button';face.title='Change picture';face.setAttribute('aria-label','Change picture');face.setAttribute('aria-expanded','false');
    face.onclick=()=>{panel.hidden=!panel.hidden;face.setAttribute('aria-expanded',String(!panel.hidden));};
    // Proof rather than a promise: what was actually done here today without any AI.
    words.append(el('strong','',who||'You'),el('span','',done?`${done} ${done===1?'thing':'things'} done on this PC today, no AI.`:'Free. Your actions stay on this PC.'));head.append(face,words);const bar=usage();menu.append(head,panel,bar);
    if(free?.connected)Promise.resolve(actions.freshCloud?.()).then(next=>{if(next&&bar.isConnected){free=next;const fresh=usage();if(document.activeElement===bar)queueMicrotask(()=>fresh.focus());bar.replaceWith(fresh);}}).catch(()=>{});fill(face);
    for(const item of actions.items?.()||[]){
      const row=el('button','profile-item');row.type='button';row.setAttribute('role','menuitem');
      row.append(el('span','',item.label));if(item.keys)row.append(el('kbd','',item.keys));
      row.onclick=()=>{close(false);item.run();};menu.append(row);
    }
    menu.hidden=false;button.setAttribute('aria-expanded','true');
    menu.querySelector('.profile-item')?.focus();
  }
  button.addEventListener('click',()=>menu.hidden?open():close(true));
  document.addEventListener('pointerdown',event=>{if(!menu.hidden&&!menu.contains(event.target)&&!button.contains(event.target))close(false);});
  menu.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close(true);return;}
    if(event.key==='Tab'){if(menu.querySelector('.profile-picker').hidden)close(false);return;}
    const rows=[...menu.querySelectorAll('.profile-item')],at=rows.indexOf(document.activeElement);
    const next={ArrowDown:rows[(at+1)%rows.length],ArrowUp:rows[(at-1+rows.length)%rows.length],Home:rows[0],End:rows[rows.length-1]}[event.key];
    if(next){event.preventDefault();next.focus();}
  });
  paint();
  return {name,google:photo,today:count=>{done=Number(count)||0;},cloud:value=>{free=value||null;},close,use:value=>{actions=value;}};
})();
