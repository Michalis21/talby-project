'use strict';
// Glance cards for the pill: a small, live picture of the current result (timers, weather,
// files, sources, steps, sites, apps, window layouts, writing and media), in the spirit of a
// live activity. Presentation only. It reads the same snapshot the pill already gets and the
// words Talby already wrote; it never invents data: anything it cannot read exactly gives no card.
(function(root,factory){const value=factory();if(typeof module==='object'&&module.exports)module.exports=value;else root.TalbyGlance=value;})(typeof window!=='undefined'?window:globalThis,()=>{
  const finite=value=>typeof value==='number'&&Number.isFinite(value);
  const clean=(value,max=80)=>String(value??'').replace(/[\u0000-\u001f\u007f]/gu,' ').replace(/\s+/gu,' ').trim().slice(0,max);
  function clock(milliseconds){
    const seconds=Math.ceil(Math.max(0,finite(milliseconds)?milliseconds:0)/1000),hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60),rest=seconds%60;
    return (hours?hours+':'+String(minutes).padStart(2,'0'):String(minutes).padStart(2,'0'))+':'+String(rest).padStart(2,'0');
  }
  function spoken(milliseconds){
    const seconds=Math.ceil(Math.max(0,milliseconds)/1000),hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60),rest=seconds%60,parts=[];
    if(hours)parts.push(hours+(hours===1?' hour':' hours'));if(minutes)parts.push(minutes+(minutes===1?' minute':' minutes'));if(!hours&&rest&&minutes<5)parts.push(rest+(rest===1?' second':' seconds'));
    return parts.join(' ')||'less than a second';
  }
  // Timers come from the snapshot, never from the reply text, so the ring shows real time left.
  function timerList(state,now){
    if(!Array.isArray(state?.timers))return [];
    const seen=new Set(),list=[];
    for(const t of state.timers.slice(0,100)){
      if(!t||typeof t.id!=='string'||seen.has(t.id)||t.fired===true||!finite(t.seconds)||t.seconds<1||t.seconds>86400*7||!finite(t.due))continue;
      const paused=t.paused===true;if(paused&&!finite(t.remainingMs))continue;seen.add(t.id);
      const remainingMs=Math.max(0,paused?t.remainingMs:t.due-now),total=t.seconds*1000;
      list.push({id:t.id,label:t.reminder?clean(t.label,60)||'Reminder':/^(?:Alarm|Ξυπνητήρι) \(\d{1,2}:\d\d(?: [AP]M)?\)$/u.test(t.label||'')?clean(t.label,40):'Timer',reminder:t.reminder===true,alarm:/^(?:Alarm|Ξυπνητήρι) \(/u.test(t.label||''),paused,due:paused?now+remainingMs:t.due,seconds:t.seconds,created:t.due-total,remainingMs,progress:Math.max(0,Math.min(1,remainingMs/total))});
    }
    return list.sort((a,b)=>Number(a.paused)-Number(b.paused)||a.remainingMs-b.remainingMs||a.id.localeCompare(b.id));
  }
  // The live countdown that stays in the resting pill (like a minimal live activity).
  function mini(state,now=Date.now()){
    const t=timerList(state,now).find(item=>!item.paused&&item.remainingMs>0);
    return t?{id:t.id,due:t.due,seconds:t.seconds,label:t.label,reminder:t.reminder}:null;
  }
  const weatherIcons=[[/thunder|storm|καταιγ/iu,'storm'],[/snow|χιον|sleet/iu,'snow'],[/rain|drizzle|shower|βροχ|ψιλόβροχ/iu,'rain'],[/fog|mist|ομίχλ/iu,'fog'],[/partly|μερικώς|mostly clear|σχεδόν/iu,'partly'],[/overcast|cloud|συννεφ|νεφελ/iu,'cloud'],[/clear|sun|αίθρ|καθαρ/iu,'sun']];
  const condition=text=>{for(const [pattern,name] of weatherIcons)if(pattern.test(text))return name;return null;};
  function weather(text){
    const lines=text.split('\n').map(l=>l.trim()).filter(Boolean).filter(l=>!/^(?:Source|Πηγή):/u.test(l));
    const days=[];
    for(const line of lines.slice(1,9)){
      const m=/^([^:]{2,16}):\s*([^,]+),\s*(-?\d{1,3})\s*[–-]\s*(-?\d{1,3})\s*°C(?:,\s*(?:rain|βροχή)\s*(\d{1,3})%)?/u.exec(line);
      if(m)days.push({label:clean(m[1],12),icon:condition(m[2])||'cloud',text:clean(m[2],40),low:Number(m[3]),high:Number(m[4]),rain:m[5]===undefined?null:Math.min(100,Number(m[5]))});
    }
    if(days.length>=3){const place=/(?:in|,)\s*([^:]+):\s*$/u.exec(lines[0]);return {type:'forecast',place:place?clean(place[1],48):'',days:days.slice(0,7),caption:lines[0].replace(/:\s*$/u,'')};}
    const first=lines[0]||'',range=/(-?\d{1,3})\s*[–-]\s*(-?\d{1,3})\s*°C/u.exec(first),single=range?null:/(-?\d{1,3})\s*°C/u.exec(first);
    if(!range&&!single)return null;
    const rain=/(?:rain|βροχής)[^%\d]{0,24}(\d{1,3})%/u.exec(first),place=/^(?:[^,.:]*?(?:Today|Tomorrow|Σήμερα|Αύριο)[^,:]*?)(?:,| in| στην περιοχή)\s*([^:]+):/u.exec(first.replace(/^[^.]*\.\s+(?=(?:Today|Tomorrow|Σήμερα|Αύριο))/u,''));
    const verdict=/^(Yes, rain is likely|Maybe: there’s some chance of rain|Rain is unlikely|Snow is forecast|No snow is forecast)/u.exec(first);
    const low=range?Number(range[1]):Number(single[1]),high=range?Number(range[2]):Number(single[1]);
    return {type:'weather',caption:first,icon:condition(first.replace(/(?:chance of rain|πιθανότητα βροχής)[^,]*/u,''))||(rain&&Number(rain[1])>=60?'rain':'cloud'),low,high,rain:rain?Math.min(100,Number(rain[1])):null,place:place?clean(place[1],48):'',verdict:verdict?verdict[1]:''};
  }
  const extension=name=>{const m=/\.([a-z0-9]{1,5})$/iu.exec(name);return m?m[1].toLowerCase():'';};
  const family=ext=>/^(?:png|jpe?g|gif|webp|heic|bmp|svg)$/u.test(ext)?'image':/^(?:xlsx?|csv|ods)$/u.test(ext)?'sheet':/^(?:pdf)$/u.test(ext)?'pdf':/^(?:docx?|odt|rtf|txt|md)$/u.test(ext)?'doc':/^(?:pptx?|key)$/u.test(ext)?'slides':/^(?:zip|7z|rar|tar|gz)$/u.test(ext)?'archive':/^(?:mp3|wav|flac|m4a|mp4|mov|mkv|webm)$/u.test(ext)?'media':'file';
  // Long names keep their ending, so the file type stays visible: “Quarterly plan … (copy).xlsx”.
  const short=name=>{const units=Array.from(name.trim());return units.length<=64?units.join(''):units.slice(0,50).join('').trimEnd()+'…'+units.slice(-12).join('').trimStart();};
  function list(text,kind){
    const lines=text.split('\n'),items=[];let header='',count=0;
    for(const raw of lines){
      const m=/^\s*(?:(\d{1,3})[.)]|[-•·])\s+(.+)$/u.exec(raw);
      if(m){count++;if(items.length<4){const [name,...rest]=m[2].split(/\s+·\s+|\s+—\s+/u);items.push({name:short(clean(name,200)),folder:/[\\/]$/u.test(name.trim()),meta:clean(rest.join(' · '),40)});}}
      else if(!items.length&&raw.trim()&&!header)header=raw.trim();
      else if(items.length&&raw.trim())break;
    }
    if(count<2)return null;
    const files=kind==='file'||items.filter(i=>extension(i.name)).length>=Math.ceil(items.length/2);
    const total=Number(/^(\d{1,6})\b/u.exec(header)?.[1])||count;
    return {type:'list',variant:files?'files':'items',caption:header.replace(/:\s*$/u,''),items:items.slice(0,3).map(i=>({...i,kind:files?(i.folder?'folder':family(extension(i.name))):'item',ext:files?extension(i.name):''})),more:Math.max(0,total-Math.min(3,items.length))};
  }
  function host(url){try{const u=new URL(url);return ['http:','https:'].includes(u.protocol)?u.hostname.replace(/^www\./u,''):'';}catch{return '';}}
  function sources(text){
    const at=text.search(/^(?:Sources|Πηγές):\s*$/mu);if(at<0)return null;
    const items=[];for(const m of text.slice(at).matchAll(/^\[(\d{1,2})\]\s+(.+?)\s+—\s+(https?:\/\/\S+)\s*$/gmu)){const h=host(m[3]);if(h)items.push({n:Number(m[1]),title:clean(m[2],60),host:h});}
    if(!items.length)return null;
    const hosts=[];for(const item of items){const known=hosts.find(h=>h.host===item.host);if(known)known.count++;else hosts.push({...item,count:1});}
    return {type:'sources',items:hosts.slice(0,4),more:Math.max(0,hosts.length-4),total:items.length,caption:clean(text.slice(0,at).replace(/\s*\[\d{1,2}\]/gu,''),400)};
  }
  function web(text,kind){
    const url=/(https?:\/\/[^\s)]+)/u.exec(text),h=url?host(url[1]):'';
    if(!h)return null;
    const verb=/^(?:Opened|Άνοιξα)/u.test(text)?'Opened':/^Switched/u.test(text)?'Switched to':/^Closed/u.test(text)?'Closed':kind==='browser'?'Reading':'Opened';
    const title=/^Opened and verified in Talby Chrome:\s*(.+)$/mu.exec(text)?.[1];
    return {type:'web',host:h,title:clean(title||'',64),verb,verified:/verified|Windows confirmed/u.test(text)};
  }
  function app(text){
    const m=/^(?:Opened|Asked Windows to open)\s+(.+?)(?:\.\s|\.$)/u.exec(text)||/^(.+?) is already open\./u.exec(text);
    if(!m||m[1].length>48||/https?:/u.test(m[1]))return null;
    return {type:'app',name:clean(m[1],40),verified:/Windows confirmed/u.test(text),verb:/already open/u.test(text)?'Already open':/^Asked/u.test(text)?'Opening':'Opened'};
  }
  const positions={left:/on the left|left half|στα αριστερά/u,right:/on the right|right half|στα δεξιά/u,center:/in the center|centred|centered/u,maximize:/maximi[sz]ed/u,top:/on the top|top half/u,bottom:/on the bottom|bottom half/u};
  function layout(text){
    const regions=[];
    for(const [pos,pattern] of Object.entries(positions)){
      const m=pattern.exec(text);if(!m||regions.some(r=>r.pos===pos))continue;
      const before=text.slice(0,m.index),sentence=before.split(/[.;!?]\s+/u).at(-1);
      if(/not confirmed|wasn’t|was not|couldn’t/u.test(sentence+text.slice(m.index).split(/[.;:]/u)[0]))continue;
      // The name is what comes right before "on the left": after the last "and", comma or verb.
      const name=sentence.split(/\s+and\s+|,\s*/u).at(-1).replace(/^(?:Placed|Put|Moved|Snapped|Now)\s+/u,'').replace(/\s+(?:is|was|now)(?:\s+now)?\s*$/u,'').trim();
      regions.push({pos,name:clean(name,28),at:m.index});
    }
    if(!regions.length)return null;
    return {type:'layout',regions:regions.sort((a,b)=>a.at-b.at).slice(0,2).map(({pos,name})=>({pos,name}))};
  }
  function writing(text){
    const typed=/^Typed (\d{1,6}) words? into (.+?)\./u.exec(text);
    if(typed)return {type:'writing',words:Number(typed[1]),where:clean(typed[2],40),verb:'Typed'};
    const rewrite=/^Rewrote your selection in (.+?)\./u.exec(text);
    if(rewrite)return {type:'writing',words:null,where:clean(rewrite[1],40),verb:'Rewrote'};
    const saved=/^Saved your report on “(.+?)” to (.+?) \((\d{1,6}) words/u.exec(text);
    if(saved)return {type:'writing',words:Number(saved[3]),where:clean(saved[2].split('›').at(-1),40),verb:'Saved report',title:clean(saved[1],48)};
    return null;
  }
  function media(text){
    // Windows' media session read-back: "Now playing in Spotify: “Song” by Artist." or "Paused “Song” by Artist in Spotify."
    const session=/^(Now playing|Paused|Playing|Stopped|Restarted|Already playing)(?: in ([^:\n]{1,40}):)? “([^”\n]{1,200})”(?: by ([^\n]{1,80}?))?(?: in ([^\n]{1,40}?))?\.(?:\n|$)/u.exec(text);
    if(session)return {type:'media',caption:clean(session[4]||session[2]||session[5]||'',40),title:clean(session[3],64),playing:!/^(?:Paused|Stopped)$/u.test(session[1])};
    const playing=/^From the open windows:\n(.+)/u.exec(text);
    if(playing)return {type:'media',caption:'',title:clean(playing[1].replace(/^[-•·\d.)\s]+/u,''),64),playing:true};
    const key=/^(Paused|Played|Resumed|Skipped(?: to the next track)?|Went back(?: to the previous track)?|Muted|Unmuted)\b/u.exec(text);
    return key?{type:'media',title:key[1],playing:!/Paused|Muted/u.test(key[1])}:null;
  }
  function steps(state){
    const task=state?.interaction?.task,step=task?.step;
    if(!task||!['running','accepted','waiting'].includes(task.status)||!step||!Number.isSafeInteger(step.current)||!Number.isSafeInteger(step.total)||step.total<2||step.total>20||step.current<1||step.current>step.total)return null;
    return {type:'steps',current:step.current,total:step.total,done:Number.isSafeInteger(step.completed)?Math.min(step.total,Math.max(0,step.completed)):step.current-1,label:clean(task.message||'',80),kind:typeof task.kind==='string'?task.kind:'',started:finite(task.createdAt)?task.createdAt:null};
  }
  // Quick answers: a calculation shows the question and the result, a definition the word.
  function calculation(result,question){
    const value=clean(result,40);if(!/^-?[\d.,\s]+(?:e[+-]?\d+)?$/iu.test(value))return null;
    const asked=clean(question,120).replace(/^(?:what(?: is|['’]s)|how much is|calculate|evaluate|πόσο κάνει|πόσο είναι|υπολόγισε)\s+/iu,'').replace(/[?=]\s*$/u,'').replace(/\*/gu,'×').replace(/(?<=\d)\s*\/\s*(?=\d)/gu,' ÷ ').replace(/\s*([+×÷-])\s*/gu,' $1 ').trim();
    // Long whole numbers get thousands separators, as people read them (the engine already uses a decimal point).
    const grouped=/^-?\d{5,15}$/u.test(value)?Number(value).toLocaleString('en-US'):value;
    return {type:'answer',value:grouped,question:asked.length<=60?asked:'',caption:''};
  }
  function definition(text){
    const m=/^\*\*(.{1,60}?)\*\*\n([\s\S]+?)(?:\n\nSource: Wiktionary|$)/u.exec(text);if(!m)return null;
    const senses=[...m[2].matchAll(/^\*([^*\n]{1,30})\*:\s*(?:1\.\s*)?(.+?)(?:\s+2\.\s.*)?$/gmu)].map(x=>({pos:clean(x[1],20),sense:clean(x[2],240)}));
    if(!senses.length)return null;
    return {type:'define',word:clean(m[1],60),parts:[...new Set(senses.map(x=>x.pos))].slice(0,3),source:/Source: Wiktionary/u.test(text)?'Wiktionary':'',caption:senses[0].sense};
  }
  // A timer that just finished: the moment, not a list of numbers.
  function finished(text,message){
    const timer=/^Your (\d{1,6})-(second|minute|hour) timer is complete\./u.exec(text),reminder=/^Reminder: (.{1,120})$/u.exec(text);
    if(!timer&&!reminder)return null;
    const seconds=timer?Number(timer[1])*{second:1,minute:60,hour:3600}[timer[2]]:0;
    const name=timer?(seconds%3600===0?seconds/3600+'-hour':seconds%60===0?seconds/60+'-minute':seconds+'-second')+' timer':clean(reminder[1],80);
    return {type:'done',label:name,reminder:!!reminder,at:finite(message?.time)?message.time:null,caption:timer?'Your '+name+' is done.':''};
  }
  // Pause, resume or extend: the ring of the timer that changed, read back from the snapshot.
  function changed(text,timers){
    const m=/^(Paused|Resumed|Added \d+ minutes? to) (?:“(.+?)”|your timer)/u.exec(text);if(!m)return null;
    const named=m[2]?timers.filter(t=>t.label===clean(m[2],60)):timers;
    const pick=named.filter(t=>m[1]==='Paused'?t.paused:!t.paused);
    return pick.length===1?{type:'timer',...pick[0]}:null;
  }
  // "Plan my day": the date, the counts that matter and the first tasks.
  function agenda(text){
    const lines=text.split('\n').map(l=>l.trim()).filter(Boolean);
    const date=/^([^\d\n]{3,20}\d{1,2}[^.\n]{0,20})\.$/u.exec(lines[0]||'');const summary=lines.find(l=>/^(?:Tasks|Εργασίες): /u.test(l));
    if(!date||!summary)return null;
    const overdue=Number(/(\d+) (?:overdue|εκπρόθεσμες)/u.exec(summary)?.[1]||0),today=Number(/(\d+) (?:due today|για σήμερα)/u.exec(summary)?.[1]||0),open=Number(/\((\d+) /u.exec(summary)?.[1]||0);
    const items=lines.filter(l=>/^\d{1,2}\. /u.test(l)).slice(0,3).map(l=>{const [title,due]=l.replace(/^\d{1,2}\.\s+/u,'').split(/\s+·\s+(?:due|λήξη)\s+/u);return {name:short(clean(title,200)),due:clean(due||'',30),late:/ago|yesterday|overdue|χθες|πριν/u.test(due||'')};});
    const weatherLine=lines.slice(1).find(l=>/°C/u.test(l)&&!/^(?:Tasks|Εργασίες)/u.test(l));
    return {type:'agenda',date:clean(date[1],40),overdue,today,open,items,more:Math.max(0,overdue+today-items.length),caption:weatherLine?weatherLine.replace(/\.$/u,'')+'.':''};
  }
  // A plan waiting for review: the steps in order, the ones that change things marked.
  function plan(view){
    const steps=Array.isArray(view.planReview?.steps)?view.planReview.steps:[];if(!steps.length)return null;
    return {type:'plan',items:steps.slice(0,3).map(s=>({label:clean(s.label,90),risk:s.risk==='high'})),more:Math.max(0,steps.length-3),total:steps.length};
  }
  // One card at a time, picked from the current result. The order mirrors what matters now.
  function derive(state,view,now=Date.now()){
    if(!state||!view||view.compact)return null;
    if(view.mode==='working'||view.mode==='thinking'){const s=steps(state);return s?{...s,key:'steps:'+s.current+'/'+s.total}:null;}
    if(view.mode==='approval'&&view.planReview&&!view.pending&&!view.browserApproval&&!view.policyApproval){const p=plan(view);return p?{...p,key:'plan:'+view.planReview.id}:null;}
    if(view.mode!=='responding')return null;
    if(view.fromDictation){const w=writing(String(view.text||''));return w?{...w,key:'writing:'+view.id}:null;}
    const message=view.response,text=String(message?.text||'');
    if(!text||message.status==='streaming'||message.status==='interrupted'||message.contentType&&message.contentType!=='response')return null;
    const kind=String(message?.kind||'');let card=null;
    if(kind==='timer'||kind==='stopwatch'){
      const timers=timerList(state,now),created=finite(message?.time)?message.time:now;
      const fresh=timers.filter(t=>Math.abs(t.created-created)<15000).sort((a,b)=>b.created-a.created)[0];
      if(fresh&&/^(?:Timer|Reminder|Alarm|I’ll remind you|Υπενθύμιση|Θα στο θυμίσω|Χρονόμετρο|Ξυπνητήρι)/u.test(text))card={type:'timer',...fresh};
      else if(timers.length>1&&/ left|seconds left|paused/u.test(text)&&!/^(?:Paused|Resumed|Added)/u.test(text))card={type:'timers',caption:'',items:timers.slice(0,3),more:Math.max(0,timers.length-3)};
      else if(timers.length===1&&/ left|seconds left|paused/u.test(text)&&!/^(?:Paused|Resumed|Added)/u.test(text))card={type:'timer',...timers[0]};
      card=card||changed(text,timers)||finished(text,message);
    }
    else if(kind==='weather')card=weather(text);
    else if(kind==='calculation'){const asked=[...(state.messages||[])].reverse().find(m=>m?.role==='user');card=calculation(text,asked?.text||'');}
    else if(kind==='define')card=definition(text);
    else if(kind==='briefing')card=agenda(text);
    else if(kind==='research')card=sources(text)||writing(text);
    else if(kind==='website'||kind==='browser'||kind==='search-open'||kind==='open')card=web(text,kind)||app(text);
    else if(kind==='app')card=app(text);
    else if(kind==='desktop'||kind==='desktop-split'||kind==='desktop-position'||kind==='window')card=layout(text);
    else if(kind==='media'||kind==='player')card=media(text);
    if(!card&&['file','command','clip-history','app-search','briefing','snippet','note','report','analysis','system','clipboard'].includes(kind))card=list(text,kind);
    if(!card)card=writing(text);
    if(!card)return null;
    return {...card,key:card.type+':'+(message?.id||view.id)};
  }
  // Short, stable words for screen readers. Live numbers are read once, not every second.
  function describe(card,now=Date.now()){
    if(!card)return '';
    switch(card.type){
      case 'timer':return (card.reminder?'Reminder: '+card.label:card.alarm?card.label:'Timer')+(card.paused?', paused with '+spoken(card.remainingMs)+' left':', '+spoken(Math.max(0,card.due-now))+' left');
      case 'timers':return card.items.length+(card.more?'+':'')+' timers running. Next: '+card.items[0].label+', '+spoken(card.items[0].remainingMs)+' left';
      case 'weather':return (card.place?card.place+': ':'')+(card.low===card.high?card.high+' degrees':card.low+' to '+card.high+' degrees')+(card.rain!==null?', '+card.rain+' percent chance of rain':'');
      case 'forecast':return card.days.length+'-day forecast'+(card.place?' for '+card.place:'')+': '+card.days.map(d=>d.label+' '+d.low+' to '+d.high).join(', ');
      case 'list':return (card.more+card.items.length)+(card.variant==='files'?' files':' items')+': '+card.items.map(i=>i.name).join(', ')+(card.more?', and '+card.more+' more':'');
      case 'sources':return card.total+(card.total===1?' source from ':' sources from ')+card.items.map(i=>i.host).join(', ')+(card.more?' and '+card.more+' more sites':'');
      case 'steps':return 'Step '+card.current+' of '+card.total+(card.label?': '+card.label:'');
      case 'web':return card.verb+' '+card.host+(card.title?', '+card.title:'');
      case 'app':return card.verb+' '+card.name;
      case 'layout':return 'Window layout: '+card.regions.map(r=>(r.name||'a window')+' '+({left:'on the left',right:'on the right',center:'in the center',maximize:'maximized',top:'on top',bottom:'at the bottom'})[r.pos]).join(', ');
      case 'writing':return card.verb+(card.words?' '+card.words+(card.words===1?' word':' words'):'')+(card.where?' in '+card.where:'');
      case 'media':return card.title;
      case 'answer':return (card.question?card.question+' equals ':'')+card.value;
      case 'define':return card.word+(card.parts.length?', '+card.parts.join(', '):'')+(card.source?', from '+card.source:'');
      case 'done':return (card.reminder?'Reminder: ':'')+card.label+(card.reminder?'':' is done');
      case 'agenda':return card.date+': '+[card.overdue?card.overdue+' overdue':'',card.today?card.today+' due today':'',card.open+' open'].filter(Boolean).join(', ')+(card.items.length?'. '+card.items.map(i=>i.name).join(', '):'');
      case 'plan':return 'Plan with '+card.total+(card.total===1?' step':' steps')+': '+card.items.map((i,n)=>(n+1)+'. '+i.label+(i.risk?' (changes something)':'')).join(', ')+(card.more?', and '+card.more+' more':'');
      default:return '';
    }
  }
  // A stable colour for a site or app name, so the same site always looks the same.
  function hue(name){let h=0;for(const c of String(name))h=(h*31+c.codePointAt(0))>>>0;return h%360;}
  return Object.freeze({derive,mini,describe,clock,spoken,hue,timerList,_parse:{weather,list,sources,web,app,layout,writing,media,steps}});
});
