'use strict';
const {rx}=require('./rx.cjs');
// Lost and found (authentic Talby, innovation 5): "What was the file I had open an hour ago?"
// Two real sources, both already on this PC and read only when asked:
//   1. Windows' own Recent items list (%APPDATA%\Microsoft\Windows\Recent), which Windows keeps for every
//      file opened in any app. Talby reads the shortcut names and times; it never stores the list.
//   2. What the person asked Talby to do, from their own chats.
// Nothing is guessed: an empty window says so and offers the nearest real entries instead.
const path=require('node:path');
const MIN=60000,H=60*MIN,DAY=24*H;
// Files Talby will reopen from the list: documents and media only, never programs or scripts.
const REOPEN=new Set(['.txt','.md','.rtf','.pdf','.doc','.docx','.odt','.xls','.xlsx','.csv','.ods','.ppt','.pptx','.odp','.png','.jpg','.jpeg','.gif','.webp','.heic','.bmp','.svg','.mp3','.m4a','.wav','.flac','.mp4','.mov','.mkv','.avi','.zip','.json','.xml','.html','.htm','.psd','.fig','.ai','.indd','.epub']);
const NOT_ACTIONS=new Set(['ai','ai-local','error','clarification','calculation','answer','plan','memory','clarify']);
const WORDS={first:1,second:2,third:3,fourth:4,fifth:5,'1st':1,'2nd':2,'3rd':3,'4th':4,'5th':5,one:1,two:2,three:3,four:4,five:5};

function fold(s){return String(s||'').toLowerCase().replace(/[’‘]/g,"'").replace(/[?.!]+$/,'').replace(/\s+/g,' ').trim();}

function parseLostFound(text){
  const t=fold(text).replace(/^(?:hey |ok |okay )?talby[,!]?\s*/,'');
  if(!t||t.length>90)return null;
  const WHEN="(an hour ago|a few hours ago|(?:\\d{1,2}|two|three|four|five) hours ago|half an hour ago|\\d{1,2} minutes ago|this morning|this afternoon|this evening|tonight|earlier(?: today)?|today|yesterday|last night|recently|before)";
  let m;
  const pick=w=>w?w.replace(/^earlier today$/,'today').replace(/^earlier$/,'today').replace(/^tonight$/,'this evening').replace(/^before$/,'recently'):'recently';
  if(/^(?:lost and found|show (?:me )?(?:my )?lost and found)$/.test(t))return {type:'help',topic:'lost-found',when:'today',what:'any'};
  if((m=t.match(rx(`^(?:what|which) (?:was |were )?(?:the |that )?(file|files|document|documents|doc|docs|spreadsheet|picture|photo|pdf)s? (?:did |that )?i (?:had open|have open|was working on|worked on|opened|open|closed|close|used|was using|was looking at|looked at|edited|edit|worked with)(?: it| them)?(?: ${WHEN})?$`))))
    return {type:'help',topic:'lost-found',when:pick(m[2]),what:'file'};
  if((m=t.match(rx(`^(?:what|which) (?:did i|have i) (open|opened|close|closed|do|work on|ask you(?: to do)?|ask talby(?: to do)?) ${WHEN}$`))))
    return {type:'help',topic:'lost-found',when:pick(m[2]),what:/clos/.test(m[1])?'file':/open/.test(m[1])?'open':'any'};
  if((m=t.match(rx(`^(?:what|which) (?:file|document|doc|spreadsheet) (?:was i|did i have) (?:working on|using|looking at|editing|open)(?: ${WHEN})?$`))))
    return {type:'help',topic:'lost-found',when:pick(m[1]),what:'file'};
  if((m=t.match(rx(`^(?:what|which) (?:apps|programs|websites|sites|things) did i (?:open|use|start)(?: ${WHEN})?$`))))
    return {type:'help',topic:'lost-found',when:pick(m[1]),what:'open'};
  // “Open what I was working on” opens it instead of listing it (CAT-A395).
  if((m=t.match(rx(`^(?:re-?open|open|bring (?:back|up)|go back to|get back to|take me back to|show me) (?:what|whatever|(?:the )?(?:last )?(?:thing|work)(?: that)?|(?:the )?(?:file|document|doc)(?: that)?) i (?:was (?:just |last )?(?:working on|editing|writing)|(?:last |just )?(?:worked on|edited|wrote))(?: ${WHEN})?$`))))
    return {type:'help',topic:'work-again',when:pick(m[1])};
  if(/^(?:re-?open|open|bring back|go back to|get back to) my (?:last |latest |recent )?work(?: again)?$|^reopen (?:my |the )?last (?:file|document|doc)$|^(?:let's |let me )?get back to work$/.test(t))return {type:'help',topic:'work-again',when:'recently'};
  if(/^what was i (?:just )?(?:working on|doing)$/.test(t))return {type:'help',topic:'lost-found',when:'recently',what:'any'};
  if((m=t.match(rx(`^what was i (?:working on|doing|looking at) ${WHEN}$`))))
    return {type:'help',topic:'lost-found',when:pick(m[1]),what:'any'};
  if((m=t.match(rx(`^(?:find|show me|show) (?:the )?(?:file|document)s? i (?:had open|opened|closed|was working on) ${WHEN}$`))))
    return {type:'help',topic:'lost-found',when:pick(m[1]),what:'file'};
  return null;
}

// "Open the second one" right after a lost-and-found list.
function parsePick(text){
  const t=fold(text);
  const m=t.match(/^(?:re-?open|open)(?: up)? (?:the |number |no\.? )?(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th|one|two|three|four|five|[1-9])(?: one| file)?(?: again)?$/)||t.match(/^(?:re-?open|open) (?:it|that|that one|that file)(?: again)?$/);
  if(!m)return null;
  return m[1]?(WORDS[m[1]]||Number(m[1])):1;
}

function windowFor(when,now=Date.now()){
  const d=new Date(now),day=new Date(d.getFullYear(),d.getMonth(),d.getDate()).getTime();
  const words={two:2,three:3,four:4,five:5};
  let m;
  if(when==='an hour ago')return {from:now-2*H,to:now-20*MIN,label:'about an hour ago'};
  if(when==='half an hour ago')return {from:now-60*MIN,to:now-10*MIN,label:'about half an hour ago'};
  if(when==='a few hours ago')return {from:now-5*H,to:now-90*MIN,label:'a few hours ago'};
  if((m=/^(\d{1,2}|two|three|four|five) hours ago$/.exec(when))){const n=words[m[1]]||Number(m[1]);return {from:now-(n+1)*H,to:now-Math.max(0,n-1)*H,label:`about ${n} hours ago`};}
  if((m=/^(\d{1,2}) minutes ago$/.exec(when))){const n=Number(m[1]);return {from:now-(n+15)*MIN,to:now-Math.max(0,n-15)*MIN,label:`about ${n} minutes ago`};}
  if(when==='this morning')return {from:day+5*H,to:Math.min(now,day+12*H),label:'this morning'};
  if(when==='this afternoon')return {from:day+12*H,to:Math.min(now,day+17*H),label:'this afternoon'};
  if(when==='this evening')return {from:day+17*H,to:now,label:'this evening'};
  if(when==='today')return {from:day,to:now,label:'today'};
  if(when==='yesterday')return {from:day-DAY,to:day,label:'yesterday'};
  if(when==='last night')return {from:day-DAY+18*H,to:day+4*H,label:'last night'};
  return {from:now-DAY,to:now,label:'in the last 24 hours'};
}

// Windows' Recent folder holds one shortcut per opened item: "Budget 2027.xlsx.lnk". Folders have no extension.
async function readRecent({dir,fs=require('node:fs/promises'),limit=400,folders=false}={}){
  if(!dir)return [];
  let names=[];try{names=await fs.readdir(dir);}catch{return [];}
  // Shortcut times are read together, not one by one (600 items: 19.6 → 12.6 ms measured on Linux CI).
  const wanted=names.filter(n=>{if(!/\.lnk$/i.test(n))return false;const ext=path.extname(n.slice(0,-4)).toLowerCase();return ext?REOPEN.has(ext)||folders:folders;}).slice(0,limit*2);
  const stats=await Promise.all(wanted.map(n=>fs.stat(path.join(dir,n)).then(st=>({name:n.slice(0,-4),time:st.mtimeMs,link:path.join(dir,n),...(folders&&!REOPEN.has(path.extname(n.slice(0,-4)).toLowerCase())?{folder:true}:{})}),()=>null)));
  return stats.filter(Boolean).sort((a,b)=>b.time-a.time).slice(0,limit);
}

// Something a person writes or edits: a picture or a song they looked at last is not what they were working on.
const WORK=new Set(['.txt','.md','.rtf','.doc','.docx','.odt','.xls','.xlsx','.csv','.ods','.ppt','.pptx','.odp','.pdf']);
// The newest first. With a time (“yesterday”), only files from then; without one, however long ago it was.
function workFiles(recent,{when='recently',now=Date.now()}={}){
  const win=when==='recently'?{from:-Infinity,to:now+MIN}:windowFor(when,now);
  return recent.filter(f=>WORK.has(path.extname(f.name).toLowerCase())&&f.time>=win.from&&f.time<=win.to).slice(0,8);
}
const ago=(t,now)=>{const m=Math.max(0,Math.floor((now-t)/MIN));return m<2?'just now':m<60?`${m} minutes ago`:m<120?'an hour ago':new Date(t).toDateString()===new Date(now).toDateString()?`today at ${clock(t)}`:new Date(t).toDateString()===new Date(now-DAY).toDateString()?`yesterday at ${clock(t)}`:new Date(t).toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'});};
// Opens the newest one that is still there. deps: target(file) gives its real path or '', open(path) an error text or ''.
async function openWork(recent,{when,now=Date.now(),target,open}){
  const files=workFiles(recent,{when,now}),there=[];
  for(const f of files){const at=target(f);if(at)there.push({...f,at});}
  if(!there.length)throw Object.assign(new Error(files.length?`“${files[0].name}” isn’t there any more. It may have been moved, renamed or deleted.`:when&&when!=='recently'?`I can’t see a document you opened ${windowFor(when,now).label}. Ask “What was I working on?” to see more.`:'Windows’ recent files list has no document in it, so I can’t tell what you were working on.'),{notStarted:true});
  const first=there[0],failed=await open(first.at);if(failed)throw Object.assign(new Error(`Windows couldn’t open “${first.name}”: ${failed}`),{notStarted:true});
  const others=there.slice(1,3);
  return {message:`Opened “${first.name}”, last used ${ago(first.time,now)}.${others.length?` Before that: ${others.map(f=>`“${f.name}”`).join(' and ')}. Say “Open the second one” for ${others.length>1?'the first of those':'that one'}.`:''}`,items:there.slice(0,5)};
}

function talbyActions(chats){
  const out=[];
  for(const chat of Array.isArray(chats)?chats:[]){const list=Array.isArray(chat?.messages)?chat.messages:[];
    for(let i=0;i<list.length-1;i++){const u=list[i],a=list[i+1];
      if(u?.role!=='user'||a?.role!=='assistant'||!Number.isFinite(u.time)||NOT_ACTIONS.has(a.kind)||!a.kind)continue;
      if(typeof u.text!=='string'||!u.text.trim()||u.text.length>120)continue;
      out.push({text:u.text.trim().replace(/[.!]+$/,''),time:u.time,kind:a.kind});}}
  return out.sort((a,b)=>b.time-a.time);
}

function clock(ms){const d=new Date(ms);return `${d.getHours()}:${String(d.getMinutes()).padStart(2,'0')}`;}

function lostFound({chats=[],recent=[],now=Date.now(),when='recently',what='any',platform=process.platform}={}){
  const win=windowFor(when,now),inWin=x=>x.time>=win.from&&x.time<=win.to;
  const files=what==='open'||what==='any'||what==='file'?recent.filter(inWin).slice(0,5):[];
  const acts=what==='file'?[]:talbyActions(chats).filter(inWin).filter(a=>what!=='open'||/^(?:open|launch|start|go to|play|show)\b/i.test(a.text)).slice(0,5);
  const lines=[];
  if(files.length)lines.push(`Files you opened ${win.label}:`,...files.map((f,i)=>`${i+1}. ${f.name} · ${clock(f.time)}`));
  if(acts.length)lines.push(...(files.length?['']:[]),`You asked me ${win.label}:`,...acts.map(a=>`• ${a.text} · ${clock(a.time)}`));
  if(!lines.length){
    const nearest=recent.filter(f=>f.time<win.from).slice(0,3);
    const none=`Nothing I can see ${win.label}.`;
    if(nearest.length)return {message:`${none} The closest earlier files:\n${nearest.map((f,i)=>`${i+1}. ${f.name} · ${clock(f.time)}`).join('\n')}\n\nSay “Open the first one” to open it again.`,items:nearest};
    return {message:none+(platform==='win32'?' Windows’ recent files list is empty for that time, and you didn’t ask me to do anything then.':' I only see what you asked me to do on this PC.'),items:[]};
  }
  const tail=files.length?`\n\nSay “Open the first one” (or second, third…) to open it again. This list comes from Windows’ own recent files; I don’t keep it.`:'';
  return {message:lines.join('\n')+tail,items:files};
}

module.exports={parseLostFound,parsePick,windowFor,readRecent,talbyActions,lostFound,workFiles,openWork,REOPEN};
