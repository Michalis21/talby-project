// The beginner's guide: six short pages drawn like a field notebook. Every "Try it" runs the real request,
// a tick is inked only when Talby answers that it worked, and "Show me" circles the real control.
(function(){
  'use strict';
  const KEY='talby-guide-v1';
  // say: what runs. `net` marks a request that needs the internet. `undo`: offers “Undo that” afterwards.
  const PAGES=[
    {id:'meet',stop:'Meet',title:'Say it, or type it',line:'Talby does things on your PC. Ask the way you would ask a friend.',
      tries:[{say:'What time is it?'},{say:'What is 18 percent of 240'}],
      points:[{label:'Where you type',target:'#command',note:'Type here'},{label:'Where you talk',target:'#mic',note:'Tap and talk'},{label:'Everything else',target:'#search',note:'One menu'}]},
    {id:'everyday',stop:'Everyday',title:'The small jobs',line:'Apps, timers and sound, without leaving what you are doing.',
      tries:[{say:'Set a timer for 2 minutes'},{say:'Open Calculator'},{say:'Turn the volume down'}]},
    {id:'words',stop:'Words',title:'Speak instead of typing',line:'Hold Ctrl+Shift+D in any app and your words appear there. Ctrl+Shift+E writes them out properly.',
      pad:'Click here, hold Ctrl+Shift+D and say a sentence.',tries:[]},
    {id:'yours',stop:'Yours',title:'Lists, reminders, memory',line:'Kept on this PC. Say “Undo that” if you change your mind.',
      tries:[{say:'Add water the plants to my tasks',undo:true},{say:'Remind me tomorrow at 9 to call mom',undo:true},{say:'What are my tasks?'}]},
    {id:'screen',stop:'Screen',title:'Help with what is in front of you',line:'Name the job in any app. Talby shows each step and asks before anything that matters.',
      tries:[{say:'Take a screenshot'}],aside:'For longer tasks, a free AI account you connect does the thinking. Talby asks the first time, and a task that worked repeats on your PC.'},
    {id:'control',stop:'Control',title:'You are in charge',line:'“Stop” ends what is running. Nothing leaves this PC without you knowing.',
      tries:[{say:'What left my PC today?'},{say:'What can you do?'}],points:[{label:'Start fresh',target:'#new-chat',note:'New conversation'}]}
  ];
  const esc=value=>String(value).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  let saved={page:0,tried:[]};
  try{const v=JSON.parse(localStorage.getItem(KEY));if(v&&Array.isArray(v.tried))saved={page:Number(v.page)||0,tried:v.tried.filter(x=>typeof x==='string').slice(0,40),done:v.done===true};}catch{}
  const keep=()=>{try{localStorage.setItem(KEY,JSON.stringify(saved));}catch{}};
  let dialog=null,results={},busy='',seen=0,walked=0,lenses=[];
  // Real refraction where the PC can draw it; the helper falls back to frosted glass, or plain, on its own.
  const lens=(el,options)=>{if(el&&window.TalbyLens)lenses.push(window.TalbyLens.apply(el,options));};
  const unlens=()=>{lenses.forEach(l=>l.destroy());lenses=[];};
  const at=i=>({x:40+i*104,y:i%2?20:40});

  // A hand-drawn stroke: the same wobble every time, so the page looks drawn once and not jittery.
  const arrow='<svg class="ink-arrow" viewBox="0 0 90 46" aria-hidden="true"><path class="draw" pathLength="1" d="M4 8C24 2 58 6 72 30"/><path class="draw late" pathLength="1" d="M60 27C66 29 70 31 73 33C74 28 76 24 80 20"/></svg>';
  const tick='<svg class="ink-tick" viewBox="0 0 28 24" aria-hidden="true"><path class="draw" pathLength="1" d="M3 13C7 15 9 18 11 21C15 13 20 7 26 3"/></svg>';
  const covered=page=>page.pad?saved.tried.includes('dictate'):page.tries.some(t=>saved.tried.includes(t.say));

  // The turtle walks the route with the reader.
  function turtle(){const art=document.querySelector('.hero-mascot svg,.mascot svg')?.outerHTML||'';return art.replace('<svg','<svg x="-21" y="-36" width="42" height="32"');}
  function walk(index){
    const walker=dialog.querySelector('.walker');if(!walker)return;
    const place=i=>{const s=at(Math.min(PAGES.length-1,i));walker.style.transform=`translate(${s.x}px,${s.y}px)`;};
    place(walked);walker.getBoundingClientRect();walker.classList.add('walking');place(index);walked=Math.min(PAGES.length-1,index);
  }
  // The route doubles as the reader's map of Talby: a stop fills once something on it has really worked.
  function route(index){
    const stops=PAGES.map((p,i)=>{return {p,i,...at(i)};});
    const line=stops.map((s,i)=>i?`S${s.x-52} ${s.y} ${s.x} ${s.y}`:`M${s.x} ${s.y}`).join('');
    return `<nav class="guide-map" aria-label="Your Talby map"><svg viewBox="0 -20 600 102"><path class="trail" d="${line}"/>${stops.map(s=>`<g class="stop${covered(s.p)?' filled':''}${s.i===index?' here':''}" data-page="${s.i}" role="button" tabindex="0" aria-label="${s.p.stop}${covered(s.p)?', tried':''}" ${s.i===index?'aria-current="step"':''}><circle cx="${s.x}" cy="${s.y}" r="11"/><text x="${s.x}" y="${s.y+28}" text-anchor="middle">${s.p.stop}</text></g>`).join('')}<g class="walker" aria-hidden="true">${turtle()}</g></svg></nav>`;
  }
  function tryRow(t,i){
    const got=results[t.say],done=saved.tried.includes(t.say);
    return `<li class="${done?'done':''}"><button type="button" class="guide-try" data-say="${esc(t.say)}" ${busy?'disabled':''}><span>“${esc(t.say)}”</span></button>${done?tick:i===0&&!got?`<span class="hint">${arrow}<em>press it</em></span>`:''}<p role="status">${busy===t.say?'Working on it…':got?esc(got.text):''}</p>${got&&got.ok&&t.undo?'<button type="button" class="guide-undo">Undo that</button>':''}</li>`;
  }
  function page(index){
    if(index>=PAGES.length){
      const mine=saved.tried.filter(x=>x!=='dictate');
      const lines=(mine.length?mine:['Set a timer for 2 minutes','Open Calculator','What can you do?']).slice(0,8);
      return `<article class="guide-card"><h2 id="guide-title" tabindex="-1">Your Talby card</h2><p class="guide-line">${mine.length?'Things that already worked for you.':'Three to start with.'}</p><ul>${lines.map(x=>`<li>“${esc(x)}”</li>`).join('')}</ul><p class="guide-sign">Hold Ctrl+Shift+Space, say any of them.</p><button type="button" class="guide-primary" id="guide-copy">Copy my card</button></article>`;
    }
    const p=PAGES[index];
    return `<article><h2 id="guide-title" tabindex="-1">${esc(p.title)}</h2><p class="guide-line">${esc(p.line)}</p>
      ${p.tries.length?`<ul class="guide-tries">${p.tries.map(tryRow).join('')}</ul>`:''}
      ${p.pad?`<textarea class="guide-pad${saved.tried.includes('dictate')?' done':''}" rows="3" aria-label="Practice box" placeholder="${esc(p.pad)}"></textarea>${saved.tried.includes('dictate')?tick:''}`:''}
      ${p.aside?`<p class="guide-aside">${esc(p.aside)}</p>`:''}
      ${p.points?`<div class="guide-points">${p.points.map((x,i)=>`<button type="button" data-point="${i}">Show me: ${esc(x.label.toLowerCase())}</button>`).join('')}</div>`:''}
      ${index===0?'<form class="guide-own"><label for="guide-own">Or say it your way</label><input id="guide-own" maxlength="300" autocomplete="off" placeholder="open my downloads"><p role="status">'+esc(results.own?.text||'')+'</p></form>':''}</article>`;
  }
  function render(focus){
    if(!dialog)return;
    const index=Math.max(0,Math.min(PAGES.length,saved.page)),last=index===PAGES.length;
    dialog.innerHTML=`<button type="button" class="guide-close" aria-label="Close the guide">×</button>
      <div class="guide-sheet">${page(index)}</div>
      ${route(index)}
      <footer><button type="button" id="guide-back" ${index?'':'disabled'}>Back</button><button type="button" class="guide-primary" id="guide-next">${last?'Finish':index===PAGES.length-1?'See my card':'Next'}</button></footer>`;
    walk(index);unlens();
    if(focus)dialog.querySelector('#guide-title')?.focus();
  }
  function go(index){
    if(dialog)dialog.dataset.turn=index<saved.page?'back':'on';
    if(index>PAGES.length){saved.done=true;saved.page=0;keep();close();return;}
    saved.page=Math.max(0,index);keep();render(true);
    const sheet=dialog.querySelector('.guide-sheet');sheet?.classList.add('turning');
  }
  async function run(say,key=say){
    if(busy||!say)return;
    busy=say;render();
    let reply,failed='';
    try{reply=await window.talby.command(say);}catch(error){failed=String(error?.message||'That didn’t work.').replace(/^Error invoking remote method '[^']*':\s*(?:Error:\s*)?/,'');}
    if(!reply&&!failed){const messages=(await window.talby.snapshot?.())?.messages||[];reply=messages.at(-1)&&{message:messages.at(-1).text,kind:messages.at(-1).kind};}
    const text=failed||reply?.message||reply?.text||'Done.';
    // Honest ink: no tick for an error, a question back, or something Talby says it left unchanged and needs you for.
    const ok=!failed&&!!reply&&!['error','clarify'].includes(reply.kind)&&!reply.clarification&&reply.evidence?.state!=='failed';
    busy='';results[key]={text:text.length>180?text.slice(0,177)+'…':text,ok};
    if(ok&&key===say&&!saved.tried.includes(say)){saved.tried.push(say);keep();}
    if(dialog?.open){render();dialog.querySelector('#guide-title')?.focus();}
  }
  // “Show me”: step the notebook aside, circle the real control and write beside it.
  function point(spot){
    const target=document.querySelector(spot.target);
    const box=target?.getBoundingClientRect();
    if(!box||!box.width)return;
    dialog.close();
    const layer=document.createElement('button');
    layer.type='button';layer.className='guide-spot';layer.setAttribute('aria-label',spot.note+'. Back to the guide');
    const cx=box.left+box.width/2,cy=box.top+box.height/2,rx=Math.max(26,box.width/2+14),ry=Math.max(24,box.height/2+12);
    const right=cx<innerWidth/2,above=cy>innerHeight/2;
    const tx=cx+(right?1:-1)*Math.min(150,innerWidth/3),ty=cy+(above?-1:1)*110;
    const sx=cx+(right?1:-1)*rx*.7,sy=cy+(above?-1:1)*(ry+8);
    layer.innerHTML=`<svg aria-hidden="true"><path class="draw" pathLength="1" d="M${cx-rx} ${cy}C${cx-rx} ${cy-ry*1.35} ${cx+rx} ${cy-ry*1.3} ${cx+rx} ${cy-2}C${cx+rx} ${cy+ry*1.3} ${cx-rx*.9} ${cy+ry*1.35} ${cx-rx-4} ${cy+6}"/><path class="draw late" pathLength="1" d="M${tx} ${ty}Q${tx} ${sy} ${sx} ${sy}"/><path class="draw late" pathLength="1" d="M${sx+(right?12:-12)} ${sy-9}L${sx} ${sy}L${sx+(right?12:-12)} ${sy+9}"/><text x="${tx}" y="${ty+(above?-12:30)}" text-anchor="middle">${esc(spot.note)}</text></svg><i class="guide-lens"></i><span>Back to the guide</span>`;
    const glass=layer.querySelector('.guide-lens');Object.assign(glass.style,{left:(cx-rx+4)+'px',top:(cy-ry+4)+'px',width:(rx*2-8)+'px',height:(ry*2-8)+'px'});
    const back=()=>{unlens();layer.remove();removeEventListener('keydown',key,true);dialog.showModal();render(true);};
    const key=event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();back();}};
    layer.onclick=back;addEventListener('keydown',key,true);
    document.body.append(layer);layer.focus();unlens();lens(glass,{radius:ry-4,bezel:16,refraction:18,blur:0});lens(layer.querySelector('span'),{radius:22,bezel:14,refraction:14});
  }
  function build(){
    dialog=document.createElement('dialog');dialog.id='talby-guide';dialog.setAttribute('aria-labelledby','guide-title');
    document.body.append(dialog);
    dialog.addEventListener('click',event=>{
      const el=event.target.closest('button,.stop');if(!el)return;
      if(el.classList.contains('stop'))return go(Number(el.dataset.page));
      if(el.classList.contains('guide-close'))return close();
      if(el.classList.contains('guide-try'))return run(el.dataset.say);
      if(el.classList.contains('guide-undo'))return run('Undo that','undo').then(()=>{const t=PAGES[saved.page].tries;t.forEach(x=>{if(x.undo)delete results[x.say];});render();});
      if(el.dataset.point!==undefined)return point(PAGES[saved.page].points[Number(el.dataset.point)]);
      if(el.id==='guide-back')return go(saved.page-1);
      if(el.id==='guide-next')return go(saved.page+1);
      if(el.id==='guide-copy'){const text=[...dialog.querySelectorAll('.guide-card li')].map(li=>li.textContent).join('\n');navigator.clipboard?.writeText(text).then(()=>{el.textContent='Copied';},()=>{el.textContent='Couldn’t copy';});}
    });
    dialog.addEventListener('keydown',event=>{const stop=event.target.closest?.('.stop');if(stop&&(event.key==='Enter'||event.key===' ')){event.preventDefault();go(Number(stop.dataset.page));}});
    dialog.addEventListener('submit',event=>{event.preventDefault();const input=dialog.querySelector('#guide-own');run(input.value.trim(),'own');});
    dialog.addEventListener('input',event=>{if(event.target.classList.contains('guide-pad')&&event.target.value.trim().split(/\s+/).length>2&&!saved.tried.includes('dictate')){saved.tried.push('dictate');keep();event.target.classList.add('done');event.target.insertAdjacentHTML('afterend',tick);}});
  }
  function open(){if(!dialog)build();if(!dialog.open){results={};dialog.showModal();}render(true);}
  function close(){if(dialog?.open)dialog.close();window.TalbyGuide.changed?.();}
  // Spoken page turns arrive with the app state (main.cjs sets `guide`).
  function update(state){
    const ask=state?.guide;if(!ask||ask.at===seen)return;seen=ask.at;
    if(Date.now()-ask.at>15000)return;
    if(ask.op==='open')open();
    else if(dialog?.open){if(ask.op==='next')go(saved.page+1);else if(ask.op==='back')go(saved.page-1);else close();}
  }
  window.TalbyGuide={open,close,update,pages:PAGES,get finished(){return saved.done===true;}};
})();
