'use strict';
// The profile corner people know from other chat apps: your initial, and behind it the few things that are about you.
window.TalbyProfile=(()=>{
  const button=document.getElementById('profile-button'),initial=document.getElementById('profile-initial'),menu=document.getElementById('profile-menu');
  if(!button||!menu)return null;
  const PERSON='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5c1.4-3.3 4-4.5 7-4.5s5.6 1.2 7 4.5"/></svg>';
  let who=null,actions={};
  function name(value){
    const next=String(value||'').trim();if(next===who)return;who=next;
    if(next)initial.textContent=Array.from(next)[0].toUpperCase();else initial.innerHTML=PERSON;
  }
  function el(tag,className,text){const node=document.createElement(tag);node.className=className;if(text!==undefined)node.textContent=text;return node;}
  function close(refocus){
    if(menu.hidden)return;menu.hidden=true;button.setAttribute('aria-expanded','false');
    if(refocus)button.focus();
  }
  function open(){
    menu.textContent='';
    const head=el('div','profile-head');head.append(el('strong','',who||'You'),el('span','','Free. Your actions stay on this PC.'));menu.append(head);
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
    if(event.key==='Tab'){close(false);return;}
    const rows=[...menu.querySelectorAll('.profile-item')],at=rows.indexOf(document.activeElement);
    const next={ArrowDown:rows[(at+1)%rows.length],ArrowUp:rows[(at-1+rows.length)%rows.length],Home:rows[0],End:rows[rows.length-1]}[event.key];
    if(next){event.preventDefault();next.focus();}
  });
  name('');
  return {name,close,use:value=>{actions=value;}};
})();
