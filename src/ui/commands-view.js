'use strict';
// Commands: what to say, sorted by what a person wants to do. The words come first because they are the feature;
// what a command touches is one quiet line that follows the selection, so ninety of them stay readable.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.TalbyCommands=api;})(typeof globalThis==='object'?globalThis:this,()=>{
  const START=['timer','app','reminder','weather','system','files','research','screenshot','briefing','undo'];
  const GROUPS=[
    ['day','Your day',['timer','stopwatch','reminder','timer-list','timer-control','timer-cancel','recurring','task','calendar','briefing','weather','news','note','notes']],
    ['apps','Apps and PC',['app','start-app','window','show-desktop','start-menu','system','power','app-search','known-folder','recycle-bin','screenshot','keys','click','numbers','undo','mic-off']],
    ['music','Music and sound',['spotify-media','spotify-find','media','now-playing','speak','repeat']],
    ['web','Web',['search','website','address','site-find','history-search','bookmark-search','define','research','workstreams']],
    ['files','Files',['files','file','analyze','report','folder-connections','folder-list','folder-find','folder-read','folder-create','folder-report','folder-brief','folder-reconcile','export']],
    ['screen','Your screen',['screen-text','screen-memory']],
    ['words','Words',['clipboard','clip-history','snippet','dictionary']],
    ['auto','On its own',['teach','schedule','tally']],
    ['linked','Chrome and windows',['browser-tabs','browser-manage','browser-capture','browser-read','browser-click','browser-type','browser-fill','browser-download','browser-scroll','desktop-windows','desktop-inspect','desktop-read','desktop-act','desktop-focus','desktop-position','desktop-split']]
  ];
  const home=new Map(GROUPS.flatMap(([id,,ids])=>ids.map(command=>[command,id])));
  // Every capability lands somewhere, new ones too, and none is listed twice.
  function sort(capabilities=[],skills=[]){
    // “Learned” is not a command: its rows are the person's own tasks, so it sits outside GROUPS.
    const label=new Map([['learned','Learned'],...GROUPS.map(([id,name])=>[id,name])]);
    const rows=[...capabilities.map(c=>({...c,group:c.id==='learned'?'learned':home.get(c.id)||'apps'})),...skills.map(c=>({...c,group:'screen'}))];
    const order=new Map(GROUPS.flatMap(([,,ids])=>ids).map((id,index)=>[id,index]));
    return rows.map((row,index)=>({...row,index,label:row.example,words:row.title+' '+(row.id||'').replace(/-/g,' ')+' '+label.get(row.group),rank:order.get(row.id)??999})).sort((a,b)=>a.rank-b.rank||a.index-b.index);
  }
  function pick(rows,group){return group==='start'?[...rows.filter(row=>row.id==='learned').slice(0,3),...START.map(id=>rows.find(row=>row.id===id)).filter(Boolean)]:rows.filter(row=>row.group===group);}
  function open({title,intro,rows,usual=[],openModal,escapeHTML,rank,run}){
    const groups=[['start','Start here'],...(rows.some(row=>row.group==='learned')?[['learned','Learned']]:[]),...GROUPS.map(([id,label])=>[id,label]).filter(([id])=>rows.some(row=>row.group===id))];
    openModal(title,`<p class="dialog-copy">${escapeHTML(intro)}</p><input id="explore-filter" class="explore-filter" type="search" placeholder="What do you want to do?" aria-label="Search commands" autocomplete="off" spellcheck="false"><div class="command-groups" id="command-groups" role="group" aria-label="Kind of command">${groups.map(([id,label])=>`<button type="button" data-group="${id}" aria-pressed="false">${escapeHTML(label)}</button>`).join('')}</div><ul class="dialog-list explore-list" id="explore-list"></ul><p class="command-touches" id="command-touches" aria-live="off"></p>`);
    const $=id=>document.getElementById(id),list=$('explore-list'),filter=$('explore-filter'),touches=$('command-touches');
    let group='start';
    const say=row=>{const text=row?.permission||'';touches.textContent=text?text.replace(/[.]?$/,'.')+(row.offline?' Works offline.':''):'';};
    function draw(){
      const query=filter.value.trim(),mine=usual.map(item=>({label:item.say,example:item.say,title:item.result,permission:'You ask for this often'}));
      const shown=query?rank(query,rows,14):group==='start'?[...mine,...pick(rows,'start').filter(row=>!mine.some(item=>item.say===row.example))]:pick(rows,group);
      for(const button of $('command-groups').children)button.setAttribute('aria-pressed',String(!query&&button.dataset.group===group));
      list.replaceChildren(...shown.map((row,index)=>{
        const item=document.createElement('li'),button=document.createElement('button');button.type='button';button.className='explore-item';button.dataset.say=row.example;
        if(row.permission)button.setAttribute('aria-description',row.permission);
        const words=document.createElement('strong'),what=document.createElement('span');words.className='explore-say';words.textContent=row.example;what.className='explore-what';what.textContent=row.title.toLowerCase()===row.example.toLowerCase()?'':row.title; // never the same words twice
        button.append(words,what);button.onclick=()=>run(row.example);button.onfocus=button.onpointerenter=()=>say(row);
        if(!index)item.className='explore-first';item.append(button);return item;
      }));
      if(!shown.length){const item=document.createElement('li'),button=document.createElement('button');item.className='explore-first';button.type='button';button.className='explore-item';button.dataset.say=query;const words=document.createElement('strong'),what=document.createElement('span');words.className='explore-say';words.textContent=query;what.className='explore-what';what.textContent='Not in this list. Ask Talby anyway';button.append(words,what);button.onclick=()=>run(query);item.append(button);list.append(item);}
      say(shown[0]);
    }
    $('command-groups').onclick=event=>{const button=event.target.closest('button');if(!button)return;group=button.dataset.group;filter.value='';draw();};
    filter.oninput=draw;
    filter.onkeydown=event=>{
      if(event.key==='Enter'){const first=list.querySelector('.explore-item');if(first){event.preventDefault();first.click();}}
      else if(event.key==='ArrowDown'){event.preventDefault();list.querySelector('.explore-item')?.focus();}
    };
    list.onkeydown=event=>{
      const step={ArrowDown:1,ArrowUp:-1}[event.key];if(!step)return;
      const buttons=[...list.querySelectorAll('.explore-item')],next=buttons.indexOf(document.activeElement)+step;event.preventDefault();
      if(next<0)filter.focus();else buttons[Math.min(next,buttons.length-1)].focus();
    };
    draw();filter.focus({preventScroll:true});
  }
  return {GROUPS,START,sort,pick,open};
});
