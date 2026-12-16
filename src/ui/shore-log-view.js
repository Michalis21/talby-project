'use strict';
// Shore log view: Tolby's activity log drawn as a timeline (Dots' "Activity View", but on this PC and in plain words).
// The log arrives as text from the engine; this turns it into rows without ever using innerHTML on that text.
window.TalbyShoreLog=(function(){
  const KIND={'👀':['noticed','Noticed'],'▶':['ran','Ran'],'🔎':['checked','Checked'],'📏':['rule','Rule'],'👍':['feedback','You said'],'🏷':['name','Name']};
  const HEAD=/^(.{1,40}?)’s log \(newest first\):\n/;
  const isLog=text=>HEAD.test(String(text||''));
  function parse(text){
    const t=String(text||''),h=HEAD.exec(t);if(!h)return null;
    const entries=[];let more='',footer='';
    for(const raw of t.slice(h[0].length).split('\n')){
      const m=/^(\S+(?: \S+)?)\s{2}(\S+) (.*)$/.exec(raw),w=/^\s+why: (.*)$/.exec(raw);
      if(m&&KIND[m[2]])entries.push({when:m[1],kind:KIND[m[2]][0],label:KIND[m[2]][1],text:m[3],why:''});
      else if(w&&entries.length)entries[entries.length-1].why=w[1];
      else if(/^…and \d+ older\.$/.test(raw))more=raw;
      else if(/^Say “Clear/.test(raw))footer=raw;
    }
    return {name:h[1],entries,more,footer};
  }
  // Fills `host` (emptied first) with the timeline. `tone` is Tolby's colour name.
  function render(host,text,tone){
    const d=parse(text);if(!d||!d.entries.length)return false;
    host.textContent='';
    const wrap=document.createElement('section');wrap.className='shore-log';wrap.dataset.tone=tone||'sand';wrap.setAttribute('aria-label',d.name+'’s log');
    const head=document.createElement('header');head.className='shore-log-head';
    if(window.TalbyPip){const s=document.createElement('span');s.setAttribute('aria-hidden','true');s.innerHTML=window.TalbyPip.svg('scan',tone||'sand');head.append(s);}
    const title=document.createElement('strong');title.textContent=d.name+'’s log';const sub=document.createElement('small');sub.textContent='Newest first · kept on this PC';
    const tw=document.createElement('span');tw.append(title,sub);head.append(tw);wrap.append(head);
    const list=document.createElement('ol');list.className='shore-log-list';
    for(const e of d.entries){
      const li=document.createElement('li');li.dataset.kind=e.kind;
      const when=document.createElement('time');when.textContent=e.when;
      const body=document.createElement('div');const line=document.createElement('p');const tag=document.createElement('b');tag.textContent=e.label;line.append(tag,' '+e.text);body.append(line);
      if(e.why){const why=document.createElement('small');why.textContent='Why: '+e.why;body.append(why);}
      li.append(when,body);list.append(li);
    }
    wrap.append(list);
    if(d.more||d.footer){const f=document.createElement('footer');f.textContent=[d.more,d.footer].filter(Boolean).join(' ');wrap.append(f);}
    host.append(wrap);return true;
  }
  return {isLog,parse,render};
})();
