const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)],on=(s,fn)=>$(s).onclick=fn;
const paths={external:'M5 19 19 5M6 5H19V18',down:'M12 3V21M5 14L12 21L19 14',back:'M21 12H3M10 5L3 12L10 19',up:'M12 21V3M5 10L12 3L19 10',play:'M6 3L21 12L6 21Z',pause:'M6 4H9V20H6ZM15 4H18V20H15Z',windows:'M2 3H10V11H2ZM14 3H22V11H14ZM2 15H10V22H2ZM14 15H22V22H14Z',plus:'M4 12H20M12 4V20',x:'M5 5L19 19M19 5L5 19',moon:'M20 15A9 9 0 0 1 9 4A9 9 0 1 0 20 15Z',sun:'M16 12A4 4 0 1 1 8 12A4 4 0 1 1 16 12M12 2V4M12 20V22M2 12H4M20 12H22M5 5L6 6M18 18L19 19M5 19L6 18M18 6L19 5',book:'M12 6Q7 3 2 5V19Q7 17 12 20Q17 17 22 19V5Q17 3 12 6V20',settings:'M3 7H7M11 7H21M3 17H13M17 17H21M11 7A2 2 0 1 1 7 7A2 2 0 1 1 11 7M17 17A2 2 0 1 1 13 17A2 2 0 1 1 17 17',mic:'M9 5A3 3 0 0 1 15 5V12A3 3 0 0 1 9 12ZM5 11Q5 18 12 18T19 11M12 18V22',timer:'M20 14A8 8 0 1 1 4 14A8 8 0 1 1 20 14M10 2H14M12 14L15 10',pen:'M4 16L17 3L21 7L8 20L3 21ZM14 6L18 10',bell:'M4 17L6 14V9A6 6 0 1 1 18 9V14L20 17ZM10 21H14',mini:'M3 5H21V19H3ZM12 10H18V16H12Z',menu:'M3 4H21V20H3ZM9 4V20',grip:'M9 6V7M15 6V7M9 12V13M15 12V13M9 18V19M15 18V19',expand:'M4 10V4H10M14 4H20V10M20 14V20H14M10 20H4V14',layers:'M2 8L12 3L22 8L12 13ZM2 12L12 17L22 12M2 16L12 21L22 16'};
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="'+(['play','pause','windows'].includes(k)?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[k]+'"/></svg>';
all('[data-icon]').forEach(i=>i.innerHTML=icon(i.dataset.icon));
all('.meter').forEach(m=>[7,14,22,12,19,10,5].forEach((h,i)=>{
 const bar=document.createElement('b');
 bar.style.height=h+'px';
 bar.style.animationDelay=-i*.24+'s';
 m.append(bar);
}));
const root=document.documentElement,reduce=matchMedia('(prefers-reduced-motion: reduce)'),quiet=()=>root.classList.contains('quiet')||reduce.matches;
function anim(el,frames,duration=210){if(!quiet())el.animate(frames,{duration,easing:'cubic-bezier(.2,.8,.25,1)'})}
let userQuiet=false;
function motion(value){
 userQuiet=value;
 root.classList.toggle('quiet',userQuiet||reduce.matches);
 if(quiet()){
   for(const a of document.getAnimations())if(a.constructor===Animation)a.cancel();
   all('.spark').forEach(dot=>dot.remove());
 }
 const toggle=$('#still');
 if(toggle){toggle.checked=quiet();toggle.disabled=reduce.matches}
}
motion(false);reduce.onchange=()=>motion(userQuiet);
 function burst(el,count=28){
 if(quiet())return;
 let r=el.getBoundingClientRect();
 for(let i=0;i<count;i++){
 let dot=document.createElement('span'),a=i*2.4,radius=45+Math.random()*58;
 dot.className='spark';dot.style.cssText='position:fixed;z-index:8;pointer-events:none;width:5px;height:5px;left:'+(r.left+r.width/2)+'px;top:'+(r.top+r.height/2)+'px;background:'+['#14806a','#ffc154','#fefff3'][i%3];
 document.body.append(dot);dot.animate([{opacity:0},{opacity:1,offset:.24},{opacity:0,transform:'translate('+Math.cos(a)*radius+'px,'+Math.sin(a)*radius+'px) rotate(90deg)'}],{duration:570+i*6,easing:'ease-out'}).onfinish=()=>dot.remove()
 }}
all('.creature').forEach(c=>c.onclick=()=>{burst(c);anim(c,[{transform:'translateY(0)'},{transform:'translateY(-13px) rotate(-6deg)'},{transform:'translateY(0)'}],410)});
const app=$('#app'),float=$('#float'),feed=$('#feed'),msgs=$('#messages'),field=$('form input'),phase=$('#phase'),dialog=$('dialog');
let dark=false;
function theme(){root.classList.add('switching');root.classList.toggle('dark',dark&&!app.hidden);$('#theme').innerHTML=icon(dark?'sun':'moon');requestAnimationFrame(()=>requestAnimationFrame(()=>root.classList.remove('switching')))}
on('#theme',()=>{dark=!dark;theme()});
let timer,notice,job=0,running=false,remaining=0;
const prompts=['Set a timer for 25 minutes','Draft a reply to Alex about meeting on Friday','Remind me to take a break in 10 minutes'];
function toast(s){let t=$('#toast');t.textContent=s;t.classList.add('show');clearTimeout(notice);notice=setTimeout(()=>t.classList.remove('show'),2100)}
function cancel(){glow('idle');job++;running=false;phase.textContent='';phase.className='';$('#talk span:last-child').textContent='Try voice';$('#mic').innerHTML=icon('mic');$('#mic').ariaLabel='Simulate voice request';$('#mic').dataset.tip='Try sample voice';float.classList.remove('active');delete float.dataset.state}
function message(text,cls){
 $('.welcome').hidden=true;let el=document.createElement('div');el.className='bubble '+cls;el.textContent=text;msgs.append(el);feed.scrollTop=feed.scrollHeight;anim(el,[{opacity:.35,transform:'translateY(7px)'},{opacity:1,transform:'none'}]);return el
}
function button(parent,label,fn){let b=document.createElement('button');b.textContent=label;b.onclick=fn;parent.append(b);return b}
function answer(q){
 let el=message('','receipt'),title=document.createElement('strong');el.append(title);
 const correction=/^(?:actually|no[,]? i meant|instead)\b/i.test(q)&&$('.counting');
 if(/timer|focus/i.test(q)||correction){
 const amounts=[...q.matchAll(/([+-]?\d+(?:[.,]\d+)?)\s*(?:min(?:ute)?s?|λεπτά)(?=\s|[.,!?]|$)/gi)];
 const mins=Number(amounts.at(-1)?.[1]);
 const ambiguous=amounts.length>1&&!/actually|instead|i meant/i.test(q);
 if(ambiguous||!Number.isInteger(mins)||mins<1||mins>1440||/\b(?:hours?|seconds?|cancel|don.t|stop|delete|not)\b/i.test(q)){
   title.textContent='Enter one timer in whole minutes, from 1 to 1,440.';
   button(el,'Try 12 minutes',()=>run('Set a timer for 12 minutes'));
   return false;
 }
 clearInterval(timer);
 let old=$('.counting');if(old){old.textContent='Previous timer replaced';old.classList.remove('counting')}
 el.classList.add('counting');remaining=mins*60;let end=Date.now()+remaining*1000;
 const display=document.createElement('span');
 display.setAttribute('role','timer');display.setAttribute('aria-live','off');
 title.append('Focus timer · ',display);
 el.append('Keep this page open. This timer runs in your browser.',document.createElement('br'));
 const tick=()=>{remaining=Math.max(0,Math.ceil((end-Date.now())/1000));display.textContent=Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0');if(!remaining){clearInterval(timer);el.textContent='✓ Focus session complete';el.classList.remove('counting');toast('Time’s up') }};
 const start=()=>{tick();timer=setInterval(tick,500)};start();
 let pause=button(el,'Pause',()=>{if(pause.textContent==='Pause'){clearInterval(timer);pause.textContent='Resume'}else{end=Date.now()+remaining*1000;start();pause.textContent='Pause'}});
 button(el,'Cancel timer',()=>{clearInterval(timer);el.textContent='Timer cancelled';el.classList.remove('counting');field.focus()});return 'Timer set'
 }else if(/draft|write|reply/i.test(q)){
 title.textContent='Sample reply';let draft=document.createElement('p');draft.textContent='Hi Alex, Friday works for me. Would 10 am suit you?';el.append(draft);button(el,'Edit draft',()=>{field.value=draft.textContent;field.oninput();field.focus()})
 }else if(/remind|break/i.test(q)){
 title.textContent='Sample reminder';el.append(q+' · Preview only. No notification is scheduled.');button(el,'Undo',()=>{el.textContent='Reminder removed';toast('Undone')})
 }else{title.textContent='Try one of these sample requests';prompts.forEach(q=>button(el,q.split(' ').slice(0,3).join(' '),()=>run(q)));return false}
 feed.scrollTop=feed.scrollHeight;
}
function run(q,voice=false){
 if(running)cancel();let key=++job;running=true;phase.className='';$('#mic').innerHTML=icon('x');$('#mic').ariaLabel='Stop request';$('#mic').dataset.tip='Stop request';
 const state=s=>{glow(s.startsWith('Listen')?'listen':s.startsWith('Think')?'think':'work');phase.className='busy';phase.textContent=s;float.dataset.state=s;$('#talk span:last-child').textContent=s};
 const later=(ms,fn)=>setTimeout(()=>{if(key===job)fn()},ms);
 if(voice){state('Listening… (sample)');float.classList.add('active');anim($('.welcome .creature'),[{scale:1},{scale:1.13},{scale:1.02},{scale:1.09},{scale:1}],840)}
 later(voice?960:0,()=>{message(q,'mine');state('Thinking…')});
 later(voice?1650:310,()=>{state('Working…')});
 later(voice?2300:590,()=>{
   const result=answer(q);cancel();feed.scrollTop=feed.scrollHeight;
   glow(result===false?'error':'done');
   if(float.hidden||result!=='Timer set')return;
   $('#talk span:last-child').textContent='✓ Timer set';burst(float);
   const completed=job;
   setTimeout(()=>{if(job===completed)$('#talk span:last-child').textContent='Try voice'},1800);
 });
}
function voice(){if(running){cancel();toast('Stopped')}else run(prompts[0],true)}
on('#mic',voice);on('#talk',voice);all('[data-q]').forEach(b=>b.onclick=()=>run(prompts[b.dataset.q]));
field.oninput=()=>{$('#clear').hidden=!field.value;phase.className='';if(!running)phase.textContent=''};
on('#clear',()=>{anim(field,[{opacity:0},{opacity:1}]);field.value='';field.oninput();field.focus()});
$('form').onsubmit=e=>{e.preventDefault();let q=field.value.trim();if(!q){if(running)return;phase.textContent='Type a request or select the microphone.';phase.className='error';glow('error');anim($('form'),[0,-6,5,-3,0].map(x=>({transform:'translateX('+x+'px)'})));field.focus();return}field.value='';field.oninput();run(q)};
const narrow=matchMedia('(max-width:740px)'),menu=$('#menu'),shell=$('.shell');
function syncSide(){
 const visible=shell.classList.contains('open')===narrow.matches;
 menu.setAttribute('aria-expanded',String(visible));
 if(!visible&&$('#sidebar').contains(document.activeElement))menu.focus();
}
function closeSide(){shell.classList.remove('open');syncSide()}
narrow.addEventListener('change',closeSide);syncSide();
on('#menu',()=>{
 shell.classList.toggle('open');syncSide();
 if(narrow.matches&&shell.classList.contains('open'))$('#new').focus();
});
function reset(){float.hidden=true;cancel();clearInterval(timer);msgs.replaceChildren();$('.welcome').hidden=false;field.value='';field.oninput();closeSide();field.focus()}
on('#new',reset);
['Morning focus','Friday meeting','Take a break'].forEach((s,i)=>button($('#history'),s,()=>{reset();message(prompts[i],'mine');message(['Focus session completed.','Friday at 10 am works for me.','Break reminder dismissed.'][i],'receipt')}));
on('#companion',()=>{float.hidden=!float.hidden;if(!float.hidden){float.style.left='50%';float.style.top=innerWidth<741?'125px':'12%';$('#talk').focus();anim(float,[{opacity:0,scale:.9},{opacity:1,scale:1}])}});
on('#expand',()=>{float.hidden=true;field.focus()});
let drag=$('.drag'),point=null;
function move(x,y){let w=float.offsetWidth/2;float.style.left=Math.min(innerWidth-w,Math.max(w,x))+'px';float.style.top=Math.max(0,Math.min(innerHeight-float.offsetHeight,y))+'px'}
drag.onpointerdown=e=>{if(!e.isPrimary)return;drag.setPointerCapture(e.pointerId);point={x:e.clientX,y:e.clientY,t:e.timeStamp,v:0}};
drag.onpointermove=e=>{if(!point||!e.isPrimary)return;let dx=e.clientX-point.x;point.v=dx/Math.max(1,e.timeStamp-point.t);const y=float.offsetTop+e.clientY-point.y,w=float.offsetWidth/2,x=float.offsetLeft+dx;move(x,y);if(!quiet())float.style.translate=(Math.tanh((x-float.offsetLeft)/50)*6)+'px '+(Math.tanh((y-float.offsetTop)/50)*6)+'px';Object.assign(point,{x:e.clientX,y:e.clientY,t:e.timeStamp})};
drag.onlostpointercapture=()=>{if(!point)return;let x=float.offsetLeft,w=float.offsetWidth/2,v=performance.now()-point.t<90?Math.max(-2,Math.min(2,point.v)):0,dest=x+v*90;point=null;float.style.translate='';move(dest<innerWidth*.27?w+8:dest>innerWidth*.73?innerWidth-w-8:innerWidth/2,float.offsetTop);let dx=x-float.offsetLeft;if(!quiet()){const frames=[];for(let i=0;i<32;i++){const t=i/60;frames.push({translate:(Math.exp(-13*t)*(dx*Math.cos(13*t)+(v*1000/13+dx)*Math.sin(13*t)))+'px'})}frames.push({translate:'0px'});float.animate(frames,{duration:520})}};
drag.onkeydown=e=>{let dir=['ArrowLeft','ArrowUp','ArrowRight','ArrowDown'].indexOf(e.key);if(dir>=0){e.preventDefault();move(float.offsetLeft+[-25,0,25,0][dir],float.offsetTop+[0,-25,0,25][dir])}};
window.addEventListener('resize',()=>{if(!float.hidden)move(float.offsetLeft,float.offsetTop)});
on('.close',()=>dialog.close());
function modal(html){$('#contents').innerHTML=html;dialog.showModal()}
on('#settings',()=>{modal('<h2 id="dialogTitle">Settings</h2><p>Changes apply to this preview only.</p><label>Dark mode<input type="checkbox" id="night"></label><label>Reduce motion<input type="checkbox" id="still"></label>');$('#night').checked=dark;$('#night').onchange=()=>{dark=!dark;theme()};$('#still').checked=quiet();$('#still').disabled=reduce.matches;$('#still').onchange=e=>motion(e.target.checked)});
function tour(step=0,d=1){
 const pages=[['Try a request','Choose a sample or type “Set a timer for 5 minutes”.'],['Try voice','The microphone plays a simulated request. Press it again to interrupt.'],['Keep Talby close','Open Companion and drag it by the handle. Use the arrow keys to position it.']];
 modal('<p>'+(step+1)+' / 3</p><h2 id="dialogTitle">'+pages[step][0]+'</h2><p>'+pages[step][1]+'</p>');
 if(step)button($('#contents'),'Back',()=>tour(step-1,-1));button($('#contents'),step===2?'Done':'Next',()=>step===2?dialog.close():tour(step+1)).className='button';anim($('#contents'),[{opacity:.4,transform:'translateX('+18*d+'px)'},{opacity:1,transform:'none'}])
}
on('#guide',()=>tour());
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!dialog.open){if(narrow.matches&&shell.classList.contains('open')){closeSide();menu.focus()}else if(running)cancel();else if(!float.hidden)$('#expand').click()}});
let last=-1000,tipJob;const tip=$('#tip');
all('[data-tip]').forEach(el=>{
 function hide(){clearTimeout(tipJob);if(!tip.hidden)last=performance.now();tip.hidden=true}
 function show(){hide();tipJob=setTimeout(()=>{let r=el.getBoundingClientRect();if(!r.width||el.closest('[hidden]'))return;tip.textContent=el.dataset.tip;tip.hidden=false;tip.style.left=Math.max(6,Math.min(innerWidth-tip.offsetWidth-6,r.left+r.width/2-tip.offsetWidth/2))+'px';tip.style.top=(r.top>60?r.top-45:r.bottom+5)+'px'},performance.now()-last<400?40:550)}
 el.onpointerenter=e=>{if(e.pointerType==='mouse')show()};el.onpointerleave=el.onblur=el.onpointerdown=hide;el.onfocus=()=>{if(el.matches(':focus-visible'))show()}
});



function assemble(el){
 if(quiet()||!el.offsetWidth)return;
 const img=el.querySelector('img'),rect=img.getBoundingClientRect();
 const box=document.createElement('span');box.className='spark';box.style.cssText='position:absolute;inset:0;pointer-events:none';el.append(box);
 for(let i=0;i<12;i++)for(let j=0;j<9;j++){
  const part=document.createElement('span'),x=i*rect.width/12,y=j*rect.height/9;
  part.style.cssText='position:absolute;left:'+x+'px;top:'+y+'px;width:'+(rect.width/12+.3)+'px;height:'+(rect.height/9+.3)+'px;background-image:url("'+img.src+'");background-size:'+rect.width+'px '+rect.height+'px;background-position:-'+x+'px -'+y+'px';
  box.append(part);part.animate([{opacity:0,transform:'translate('+(i-6)*11+'px,'+(j-5)*10+'px) scale(.4)'},{opacity:1,transform:'none'}],{duration:480,delay:(i+j)%5*32,fill:'both',easing:'cubic-bezier(.15,.83,.3,1)'})
 }
 img.animate([{opacity:0},{opacity:0,offset:.87},{opacity:1}],{duration:660});setTimeout(()=>box.remove(),665)
}
document.querySelectorAll('.creature').forEach(el=>{
 el.addEventListener('click',()=>assemble(el));
 el.addEventListener('pointermove',ev=>{if(quiet()||ev.pointerType!=='mouse')return;let b=el.getBoundingClientRect();el.style.rotate='y '+((ev.clientX-b.left)/b.width-.5)*27+'deg'});
 el.onpointerleave=()=>el.style.rotate=''
});

let lightTimer;
function glow(state){
 clearTimeout(lightTimer);
 const lamp=$('.talby-glow');lamp.dataset.state=state;
 lamp.toggleAttribute('data-ripple',state==='done'&&!quiet());
 if(['done','error'].includes(state))lightTimer=setTimeout(()=>glow('idle'),1500)
}
glow('idle');
