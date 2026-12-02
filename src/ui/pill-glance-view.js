'use strict';
// Draws the glance card chosen by pill-glance.js. All words go in as text, never as markup.
// Cost rules: the card is rebuilt only when the result changes; a running timer updates two
// numbers once a second (no layout work), and nothing ticks while the pill is hidden.
(()=>{
  const G=window.TalbyGlance,SVG='http://www.w3.org/2000/svg';
  function el(tag,props={},...children){
    const node=document.createElement(tag);
    for(const [key,value] of Object.entries(props)){if(value===undefined||value===null||value===false)continue;if(key==='class')node.className=value;else if(key==='text')node.textContent=value;else if(key==='style')for(const [k,v] of Object.entries(value))node.style.setProperty(k,v);else node.setAttribute(key,value===true?'':String(value));}
    for(const child of children.flat())if(child!==null&&child!==undefined&&child!==false)node.append(child);
    return node;
  }
  function svg(viewBox,cls,parts){
    const node=document.createElementNS(SVG,'svg');node.setAttribute('viewBox',viewBox);node.setAttribute('class',cls);node.setAttribute('aria-hidden','true');node.setAttribute('focusable','false');
    for(const [tag,attrs] of parts){const part=document.createElementNS(SVG,tag);for(const [k,v] of Object.entries(attrs))part.setAttribute(k,String(v));node.append(part);}
    return node;
  }
  // Weather glyphs: drawn from simple strokes so they stay sharp at any DPI.
  const sun=[['circle',{class:'g-sun',cx:12,cy:12,r:4.2}],['path',{class:'g-rays',d:'M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3l1.7 1.7M17 17l1.7 1.7M5.3 18.7 7 17M17 7l1.7-1.7'}]];
  const cloud=(x=0,y=0)=>['path',{class:'g-cloud',d:`M${7+x} ${19+y}h10.2a4 4 0 0 0 .4-8 5.6 5.6 0 0 0-10.8-1.2A4.6 4.6 0 0 0 ${7+x} ${19+y}z`}];
  const glyphs={
    sun,
    partly:[['circle',{class:'g-sun',cx:9,cy:9,r:3.4}],['path',{class:'g-rays',d:'M9 2.6v1.6M2.6 9h1.6M4.5 4.5l1.1 1.1M13.5 4.5l-1.1 1.1'}],cloud(1,1)],
    cloud:[cloud(0,-1)],
    rain:[cloud(0,-3),['path',{class:'g-drops',d:'M8.5 19l-1 2.4M12.5 19l-1 2.4M16.5 19l-1 2.4'}]],
    snow:[cloud(0,-3),['path',{class:'g-flakes',d:'M8 19.6h.01M12 21h.01M16 19.6h.01'}]],
    storm:[cloud(0,-3),['path',{class:'g-bolt',d:'M12.5 16.5 10.5 20h3l-2 3.5'}]],
    fog:[cloud(0,-3),['path',{class:'g-fog',d:'M5 19.5h14M7 22h10'}]]
  };
  const glyph=(name,cls='glance-glyph')=>svg('0 0 24 24',cls+' is-'+name,glyphs[name]||glyphs.cloud);
  function ring(size,progress,cls='glance-ring'){
    const node=svg('0 0 36 36',cls,[['circle',{class:'ring-track',cx:18,cy:18,r:15.5}],['circle',{class:'ring-arc',cx:18,cy:18,r:15.5,pathLength:100,'stroke-dasharray':100,'stroke-dashoffset':(100*(1-progress)).toFixed(2),transform:'rotate(-90 18 18)'}]]);
    node.style.setProperty('width',size+'px');node.style.setProperty('height',size+'px');return node;
  }
  const monogram=(name,cls='glance-tile')=>el('span',{class:cls,'aria-hidden':'true',style:{'--tile-hue':String(G.hue(name.toLowerCase()))},text:(Array.from(name.replace(/^[^\p{L}\p{N}]+/u,''))[0]||'•').toUpperCase()});
  const fileBadge={pdf:'PDF',sheet:'XLS',doc:'DOC',slides:'PPT',image:'IMG',archive:'ZIP',media:'AV',folder:'DIR',file:''};
  const endsAt=due=>{try{return new Date(due).toLocaleTimeString(document.documentElement.lang==='el'?'el-GR':undefined,{hour:'numeric',minute:'2-digit'});}catch{return '';}};
  const builders={
    timer(card,ticks){
      const digits=el('b',{class:'glance-digits',text:G.clock(card.paused?card.remainingMs:card.due-Date.now())});
      const arc=ring(36,card.progress);
      ticks.push(now=>{if(card.paused)return;const left=Math.max(0,card.due-now);digits.textContent=G.clock(left);arc.lastChild.setAttribute('stroke-dashoffset',(100*(1-left/(card.seconds*1000))).toFixed(2));});
      return [el('span',{class:'glance-dial'},arc,card.reminder?svg('0 0 24 24','glance-dial-icon',[['path',{d:'M7 16h10l-1.4-2V10a3.6 3.6 0 0 0-7.2 0v4zM10.6 18.4h2.8'}]]):card.alarm?svg('0 0 24 24','glance-dial-icon',[['circle',{cx:12,cy:13,r:5.2}],['path',{d:'M12 10.5V13l1.6 1.2M6.5 6.8 8.4 5M17.5 6.8 15.6 5'}]]):svg('0 0 24 24','glance-dial-icon',[['path',{d:'M12 8.5V12l2.2 1.4'}]])),
        el('span',{class:'glance-main'},digits,el('small',{text:card.paused?'Paused':(card.reminder?card.label:card.alarm?card.label:'Timer')+' · ends '+endsAt(card.due)}))];
    },
    timers(card,ticks){
      const rows=card.items.map(item=>{const digits=el('b',{text:G.clock(item.remainingMs)}),arc=ring(16,item.progress,'glance-ring is-mini');ticks.push(now=>{if(item.paused)return;const left=Math.max(0,item.due-now);digits.textContent=G.clock(left);arc.lastChild.setAttribute('stroke-dashoffset',(100*(1-left/(item.seconds*1000))).toFixed(2));});return el('li',{'data-paused':String(item.paused)},arc,el('span',{dir:'auto',text:item.label}),digits);});
      return [el('ul',{class:'glance-rows'},rows,card.more?el('li',{class:'glance-more',text:'+'+card.more+' more'}):null)];
    },
    weather(card){
      return [glyph(card.icon,'glance-glyph is-large'),el('span',{class:'glance-main'},el('b',{class:'glance-temp',text:card.low===card.high?card.high+'°':card.low+'–'+card.high+'°'}),el('small',{dir:'auto',text:card.place||'Today'})),
        card.rain!==null?el('span',{class:'glance-rain',style:{'--rain':String(card.rain/100)}},svg('0 0 12 12','glance-drop',[['path',{d:'M6 1.5C4.2 4 3 5.7 3 7.3a3 3 0 0 0 6 0C9 5.7 7.8 4 6 1.5z'}]]),el('span',{text:card.rain+'%'}),el('i',{'aria-hidden':'true'})):null];
    },
    forecast(card){
      const low=Math.min(...card.days.map(d=>d.low)),high=Math.max(...card.days.map(d=>d.high)),span=Math.max(1,high-low);
      return [el('ol',{class:'glance-days'},card.days.map((d,i)=>el('li',{style:{'--i':String(i)}},el('small',{text:d.label.split(' ')[0]}),glyph(d.icon,'glance-glyph is-small'),el('b',{text:d.high+'°'}),el('span',{class:'glance-range','aria-hidden':'true'},el('i',{style:{'--from':String((d.low-low)/span),'--to':String((d.high-low)/span)}})),el('small',{text:d.low+'°'}))))];
    },
    list(card){
      return [el('ul',{class:'glance-rows is-list'},card.items.map((item,i)=>el('li',{style:{'--i':String(i)}},card.variant==='files'?el('span',{class:'glance-badge','data-kind':item.kind,'aria-hidden':'true',text:fileBadge[item.kind]||(item.ext||'').slice(0,3).toUpperCase()||'•'}):el('span',{class:'glance-bullet','aria-hidden':'true'}),el('span',{dir:'auto',text:item.name}),item.meta?el('small',{text:item.meta}):null)),card.more?el('li',{class:'glance-more',text:'+'+card.more+' more · open in Talby'}):null)];
    },
    sources(card){
      return [el('span',{class:'glance-chips'},card.items.map(item=>el('span',{class:'glance-chip',title:item.title},monogram(item.host,'glance-tile is-tiny'),el('span',{text:item.host}),item.count>1?el('small',{class:'glance-count',text:'×'+item.count}):null)),card.more?el('span',{class:'glance-chip is-more',text:'+'+card.more}):null)];
    },
    steps(card){
      return [el('span',{class:'glance-steps',style:{'--total':String(card.total)}},Array.from({length:card.total},(_,i)=>el('i',{'data-state':i<card.done?'done':i===card.current-1?'now':'next'}))),card.label?el('small',{class:'glance-step-label',dir:'auto',text:card.label}):null];
    },
    web(card){return [monogram(card.host),el('span',{class:'glance-main'},el('b',{dir:'auto',text:card.host}),el('small',{dir:'auto',text:card.title||card.verb})),el('span',{class:'glance-verb','data-verified':String(card.verified)},card.verified?svg('0 0 12 12','glance-check',[['path',{d:'M2.5 6.3 5 8.6l4.5-5'}]]):null,el('span',{text:card.verb}))];},
    app(card){return [monogram(card.name),el('span',{class:'glance-main'},el('b',{dir:'auto',text:card.name}),el('small',{text:card.verified?'Ready on your desktop':'Starting up'})),el('span',{class:'glance-verb','data-verified':String(card.verified)},card.verified?svg('0 0 12 12','glance-check',[['path',{d:'M2.5 6.3 5 8.6l4.5-5'}]]):null,el('span',{text:card.verb}))];},
    layout(card){
      const screen=el('span',{class:'glance-screen','aria-hidden':'true'},card.regions.map(r=>el('i',{'data-pos':r.pos})));
      return [screen,el('span',{class:'glance-main is-pair'},card.regions.map(r=>el('span',{'data-pos':r.pos},el('small',{text:({left:'Left',right:'Right',center:'Center',maximize:'Full screen',top:'Top',bottom:'Bottom'})[r.pos]}),el('b',{dir:'auto',text:r.name||'Window'}))))];
    },
    writing(card){return [svg('0 0 24 24','glance-pen',[['path',{d:'M4 20l1-4L15.5 5.5a2.1 2.1 0 0 1 3 3L8 19l-4 1z'}],['path',{class:'g-ink',d:'M13 20h7'}]]),el('span',{class:'glance-main'},el('b',{text:card.words?card.words.toLocaleString()+(card.words===1?' word':' words'):card.verb}),el('small',{dir:'auto',text:(card.words?card.verb.toLowerCase()+' ':'')+(card.where?'in '+card.where:'')+(card.title?' · '+card.title:'')}))];},
    media(card){return [el('span',{class:'glance-eq','data-playing':String(card.playing),'aria-hidden':'true'},el('i'),el('i'),el('i'),el('i')),el('span',{class:'glance-main'},el('b',{dir:'auto',text:card.title}),el('small',{text:card.playing?'Now playing':'Media'}))];}
  };
  Object.assign(builders,{
    answer(card){return [el('span',{class:'glance-main is-answer'},card.question?el('small',{dir:'ltr',text:card.question+' ='}):null,el('b',{class:'glance-value',dir:'ltr',text:card.value}))];},
    define(card){return [el('span',{class:'glance-main'},el('b',{class:'glance-word',dir:'auto',text:card.word}),el('span',{class:'glance-tags'},card.parts.map(p=>el('i',{text:p})))),card.source?el('span',{class:'glance-verb',text:card.source}):null];},
    done(card){return [el('span',{class:'glance-dial is-done'},ring(36,1),svg('0 0 24 24','glance-dial-icon is-check',[['path',{d:'M7 12.5l3.2 3L17 8.5'}]])),el('span',{class:'glance-main'},el('b',{text:card.reminder?card.label:'Time’s up'}),el('small',{dir:'auto',text:(card.reminder?'Reminder':card.label)+(card.at?' · '+endsAt(card.at):'')}))];},
    agenda(card){
      const chips=el('span',{class:'glance-tags'},card.overdue?el('i',{'data-tone':'late',text:card.overdue+' overdue'}):null,card.today?el('i',{'data-tone':'today',text:card.today+' today'}):null,el('i',{text:card.open+' open'}));
      return [el('span',{class:'glance-agenda'},el('span',{class:'glance-agenda-head'},el('b',{text:card.date}),chips),card.items.length?el('ul',{class:'glance-rows is-list'},card.items.map((item,i)=>el('li',{style:{'--i':String(i)}},el('span',{class:'glance-bullet','data-late':String(item.late),'aria-hidden':'true'}),el('span',{dir:'auto',text:item.name}),item.due?el('small',{text:item.due}):null))):null)];
    },
    plan(card){return [el('ol',{class:'glance-rows is-plan'},card.items.map((item,i)=>el('li',{style:{'--i':String(i)},'data-risk':String(item.risk)},el('span',{class:'glance-step-n','aria-hidden':'true',text:String(i+1)}),el('span',{dir:'auto',text:item.label}),item.risk?el('small',{text:'changes'}):null)),card.more?el('li',{class:'glance-more',text:'+'+card.more+' more steps'}):null)];}
  });
  // Long multi-step work also shows how long it has been running.
  const stepsBuilder=builders.steps;
  builders.steps=(card,ticks)=>{
    const parts=stepsBuilder(card,ticks);if(!card.started)return parts;
    const elapsed=el('small',{class:'glance-elapsed','aria-hidden':'true',text:G.clock(Date.now()-card.started)});
    ticks.push(now=>{elapsed.textContent=G.clock(now-card.started);});
    return [el('span',{class:'glance-steps-row'},parts[0],elapsed),...parts.slice(1)];
  };
  function create({host,mini}){
    let key='',miniKey='',ticks=[],miniTick=null,timer=null,disposed=false;
    function schedule(){
      clearTimeout(timer);timer=null;
      if(disposed||document.hidden||!ticks.length&&!miniTick)return;
      timer=setTimeout(()=>{const now=Date.now();for(const fn of ticks)fn(now);miniTick?.(now);schedule();},1000-Date.now()%1000+12);
    }
    function update(card){
      const next=card?card.key+'|'+JSON.stringify(card,function(name,value){return name==='remainingMs'||name==='progress'||name==='created'||name==='due'&&this.paused?undefined:value;}):'';
      if(next===key){schedule();return false;}
      key=next;ticks=[];
      if(!card){host.hidden=true;host.replaceChildren();host.removeAttribute('data-type');host.removeAttribute('aria-label');host.tabIndex=-1;schedule();return true;}
      host.replaceChildren(...builders[card.type](card,ticks));
      host.dataset.type=card.type;host.dataset.variant=card.variant||'';host.hidden=false;
      host.setAttribute('aria-label',G.describe(card)+'. Open in Talby');host.tabIndex=0;host.setAttribute('role','link');
      schedule();return true;
    }
    function updateMini(item){
      const next=item?item.id+':'+item.due:'';
      if(next===miniKey){schedule();return false;}
      miniKey=next;miniTick=null;
      if(!item){mini.hidden=true;mini.replaceChildren();mini.removeAttribute('aria-label');schedule();return true;}
      const digits=el('b',{text:G.clock(item.due-Date.now())}),arc=ring(14,Math.max(0,(item.due-Date.now())/(item.seconds*1000)),'glance-ring is-mini');
      miniTick=now=>{const left=Math.max(0,item.due-now);digits.textContent=G.clock(left);arc.lastChild.setAttribute('stroke-dashoffset',(100*(1-left/(item.seconds*1000))).toFixed(2));};
      mini.replaceChildren(arc,digits);mini.hidden=false;
      mini.setAttribute('aria-label',(item.reminder?'Reminder '+item.label:'Timer')+', ends at '+endsAt(item.due));
      schedule();return true;
    }
    return Object.freeze({update,updateMini,resume:schedule,pause(){clearTimeout(timer);timer=null;},dispose(){disposed=true;clearTimeout(timer);}});
  }
  window.TalbyGlanceView=Object.freeze({create});
})();
