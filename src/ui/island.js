'use strict';
(()=>{
  const $=id=>document.getElementById(id),island=$('island'),talby=window.talby;
  let state=null,inside=false,proofId=null,proofUntil=0,leave=0,painted='';
  const started=Date.now();
  // One turtle, shown where the eye already is in each size.
  const face=$('turtle');
  let gaze=null,moved=Date.now(),view='rest';
  function mood(){
    const resting=Date.now()-moved>90000;
    island.dataset.mood=view==='proof'?'joy':inside?'curious':timers().some(t=>left(t)<=10)?'alert':resting?'sleep':gaze&&Math.hypot(gaze.x-innerWidth/2,gaze.y)<200?'curious':'calm';
  }
  function look(point){
    gaze=point;moved=Date.now();
    const box=face.getBoundingClientRect(),dx=point.x-(box.left+box.width/2),dy=point.y-(box.top+box.height/2),far=Math.hypot(dx,dy)||1,reach=Math.min(1,far/140);
    island.style.setProperty('--gx',`${Math.max(-90,Math.min(90,(point.x-innerWidth/2)*.25)).toFixed(0)}px`);
    face.style.setProperty('--x',`${(dx/far*reach*3).toFixed(2)}px`);face.style.setProperty('--y',`${(dy/far*reach*3.4).toFixed(2)}px`);
    mood();
  }
  talby?.subscribeGaze?.(look);
  const left=t=>Math.max(0,Math.round((t.due-Date.now())/1000));
  const mmss=s=>s>=3600?`${Math.floor(s/3600)}h ${String(Math.floor(s%3600/60)).padStart(2,'0')}`:`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
  const timers=()=>(state?.timers||[]).filter(t=>!t.paused&&t.due>Date.now()&&t.due-Date.now()<86400000).sort((a,b)=>a.due-b.due).slice(0,3);
  const share=t=>t.seconds>0?Math.min(1,left(t)/t.seconds):1;
  function widget(value,label,p){
    const box=document.createElement('div'),ring=document.createElement('div'),b=document.createElement('b'),name=document.createElement('span');
    box.className='widget';ring.className='ring';ring.style.setProperty('--p',p);b.textContent=value;name.textContent=label;ring.append(b);box.append(ring,name);return box;
  }
  function paint(){
    const now=new Date(),running=timers(),proof=proofUntil>Date.now();
    view=inside&&!proof?'glance':proof?'proof':running.length?'timer':'rest';
    island.dataset.view=view;mood();
    const next=running[0],time=window.Intl.DateTimeFormat([],{hour:'numeric',minute:'2-digit'}).format(now);
    $('rest-text').textContent=next?mmss(left(next)):'';
    $('rest-ring').hidden=!next;$('horizon').hidden=!next||view==='proof';if(next)$('horizon').style.setProperty('--p',share(next));if(next)$('rest-ring').style.setProperty('--p',share(next));
    if(view!=='glance'){painted='';return;}
    $('clock').textContent=time;$('date').textContent=window.Intl.DateTimeFormat([],{weekday:'long',day:'numeric',month:'long'}).format(now);
    const cloud=state?.freeCloud,list=running.map(t=>[mmss(left(t)),t.label||'Timer',share(t)]);
    if(cloud?.connected&&cloud.limit>0&&list.length<3)list.push([String(cloud.remaining),'Cloud left',cloud.remaining/cloud.limit]);
    if(list.length<3&&state?.doneToday>0)list.push([String(state.doneToday),'Done today',1]);
    // Rebuilt only when what it shows changes, so the pop-in plays once.
    const key=list.map(x=>x[1]).join('|');
    if(key!==painted){painted=key;$('rings').replaceChildren(...list.map(x=>widget(...x)));}
    else [...$('rings').children].forEach((el,i)=>{el.querySelector('b').textContent=list[i][0];el.querySelector('.ring').style.setProperty('--p',list[i][2]);});
  }
  // What just happened, with a way back, for a few seconds.
  function noticed(next){
    const last=(next.messages||[]).at(-1);
    if(!last||last.role!=='assistant'||!last.text||last.id===proofId)return;
    proofId=last.id;
    if((Number(last.createdAt)||Date.now())<started-1000)return;
    $('proof-text').textContent=String(last.text).split('\n')[0].replace(/[*_`#]/g,'');
    $('undo').hidden=next.canUndo!==true;
    proofUntil=Date.now()+7000;
  }
  function apply(next){
    const first=!state;state=next;
    document.documentElement.dataset.motion=next.settings?.reduceMotion?'reduce':'system';
    if(first)proofId=(next.messages||[]).at(-1)?.id??null;else noticed(next);
    paint();
  }
  function hover(value){
    if(value===inside)return;inside=value;talby?.island?.(value);paint();
  }
  // The window is see-through and ignores the mouse until the pointer is on the shape itself.
  document.addEventListener('mousemove',event=>{
    const over=Boolean(event.target.closest?.('#island'));
    clearTimeout(leave);
    if(over){if(!inside)leave=setTimeout(()=>hover(true),90);}else if(inside)leave=setTimeout(()=>hover(false),260);
  });
  document.addEventListener('mouseleave',()=>{clearTimeout(leave);leave=setTimeout(()=>hover(false),260);});
  const run=text=>talby?.command(text).catch(()=>{});
  const does={speak:()=>talby?.activate(),timer:()=>run('Set a timer for 5 minutes'),screen:()=>run('Read my screen'),open:()=>talby?.show()};
  for(const button of document.querySelectorAll('[data-do]'))button.onclick=()=>{does[button.dataset.do]();hover(false);};
  // Tap the eyes to talk: a wink says it heard you.
  face.onclick=()=>{face.classList.add('wink');setTimeout(()=>{face.classList.remove('wink');does.speak();hover(false);},330);};
  $('undo').onclick=()=>{proofUntil=0;run('Undo that');paint();};
  $('proof-text').onclick=()=>talby?.show();
  talby?.subscribe?.(apply);talby?.snapshot?.().then(apply).catch(()=>{});
  setInterval(paint,500);paint();
})();
