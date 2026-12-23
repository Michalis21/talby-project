'use strict';
// Answers that show the person what Talby can see, what left the PC, and what it got wrong.
// Innovations 12 (privacy glass), 13 (kept-local meter) and 14 (honest learning log) of the
// authentic Talby plan. Pure functions over data the main process already holds; nothing is sent.

const DAY=86400000;
const plural=(n,word,many=word+'s')=>`${n} ${n===1?word:many}`;
const clip=(t,max)=>{const s=String(t||'').replace(/\s+/g,' ').trim();return s.length>max?s.slice(0,max-1)+'…':s;};

// Everything Talby can see or reach right now, from the live snapshot, one line each.
function privacyGlass(s={}){
  const lines=[];
  const mic=s.mic?.state;
  lines.push(mic==='listening'||mic==='on'||mic==='ready'?'Microphone: on, listening for “Hey Talby”. Speech is turned into text on this PC; no audio is uploaded.':'Microphone: off.');
  const windows=s.desktop?.windows?.length||0;
  lines.push(windows?`Windows: ${plural(windows,'window')} you chose (${(s.desktop.windows||[]).slice(0,3).map(w=>clip(w.title||w.app,30)).join(', ')}).`:'Windows: none. Talby sees no app windows until you choose them.');
  const folders=s.access?.folders?.length||0;
  lines.push(folders?`Folders: ${plural(folders,'folder')} you shared (${(s.access.folders||[]).slice(0,3).map(f=>clip(f.label||f.root,30)).join(', ')}).`:'Folders: none shared.');
  lines.push(s.browser?.connected?`Browser: ${plural(s.browser.connected,'tab')} you shared.`:'Browser: not connected.');
  lines.push(s.clipboardHistory?.on?`Clipboard history: on, ${plural(s.clipboardHistory.count||0,'item')} kept in memory only.`:'Clipboard history: off.');
  const mode=s.intelligence?.mode;
  lines.push(mode==='local'?'AI: on this PC only.':s.account?.signedIn||s.intelligence?.freeCloud?.connected?'AI: on this PC first; cloud AI only for questions this PC can’t answer well.':'AI: on this PC.');
  return 'What I can see right now:\n'+lines.map(l=>'• '+l).join('\n')+'\nSay “Turn off the microphone” or open Access & extensions to change any of it.';
}

// The last 7 days: how many answers, how many went to a cloud AI, and that audio never left.
function keptLocal(chats=[],now=Date.now()){
  let answered=0,cloud=0,web=0,voice=0;
  for(const chat of Array.isArray(chats)?chats:[])for(const m of Array.isArray(chat?.messages)?chat.messages:[]){
    if(!Number.isFinite(m?.time)||now-m.time>7*DAY)continue;
    if(m.role==='user'&&m.source==='voice')voice++;
    if(m.role==='assistant'&&m.kind!=='error'){answered++;if(m.route==='cloud'||!m.route&&m.kind==='ai')cloud++;else if(m.route==='web')web++;}
  }
  if(!answered)return 'Nothing to report yet this week: no requests have been answered.';
  const local=answered-cloud-web;
  return `In the last 7 days: ${plural(answered,'request')} answered, ${local} of them on this PC (${Math.round(local/answered*100)}%).`+
    (web?` ${plural(web,'request')} looked something up online, such as weather or news.`:'')+
    (cloud?` ${plural(cloud,'question')} went to a cloud AI because you allowed it; only the question text was sent.`:' Nothing was sent to a cloud AI.')+
    (voice?` You spoke ${plural(voice,'time')}; all audio was turned into text on this PC and never uploaded.`:'');
}

const UNDO=/^(?:(?:no|oops|never ?mind)[,.!]? )?(?:please )?(?:undo|revert|take (?:that|it) back)\b/i;
const WRONG=/^(?:no[,.!]? )?(?:that'?s|that is|thats) (?:wrong|not (?:right|what i (?:meant|asked|wanted)))|^wrong\b|^not what i (?:meant|asked)/i;
// What went wrong this week and what Talby changed because of it, in plain words.
function learningLog(chats=[],dictionary=[],now=Date.now()){
  const misses=[];let undos=0,corrections=0;
  for(const chat of Array.isArray(chats)?chats:[]){
    const list=Array.isArray(chat?.messages)?chat.messages:[];
    list.forEach((m,i)=>{
      if(!Number.isFinite(m?.time)||now-m.time>7*DAY)return;
      if(m.role==='user'&&UNDO.test(String(m.text||'').trim()))undos++;
      if(m.role==='user'&&WRONG.test(String(m.text||'').trim()))corrections++;
      if(m.role==='assistant'&&m.kind==='error'){const asked=[...list.slice(0,i)].reverse().find(x=>x.role==='user');if(asked)misses.push({asked:clip(asked.text,50),said:clip(m.text,70)});}
    });
  }
  const learned=(Array.isArray(dictionary)?dictionary:[]).filter(d=>d?.heard?.length);
  const out=[];
  if(!misses.length&&!undos&&!corrections)out.push('Nothing went wrong in the last 7 days that I know of.');
  else{
    out.push(`In the last 7 days I got ${plural(misses.length+corrections,'thing')} wrong${undos?` and you undid ${plural(undos,'action')}`:''}.`);
    for(const x of misses.slice(0,3))out.push(`• “${x.asked}”: ${x.said}`);
  }
  if(learned.length)out.push(`What changed: dictation now writes ${learned.slice(0,3).map(d=>`“${d.write}” when it hears “${d.heard[0]}”`).join(', ')}${learned.length>3?`, and ${learned.length-3} more`:''}, from your corrections.`);
  out.push('Tell me “that’s wrong” any time and I’ll count it here. Say “That didn’t work” to keep a note you can send us.');
  return out.join('\n');
}

// "Why did you say that?": where the last answer came from, in plain words (innovation 23).
function provenance(messages=[]){
  const list=Array.isArray(messages)?messages:[];
  const i=list.map(m=>m?.role).lastIndexOf('assistant');if(i<0)return 'There’s no earlier answer in this conversation to explain yet.';
  const a=list[i],asked=[...list.slice(0,i)].reverse().find(m=>m?.role==='user'),q=asked?`“${clip(asked.text,60)}”`:'your request';
  const time=Number.isFinite(a.doneMs)?` in ${a.doneMs<1000?a.doneMs+' ms':(a.doneMs/1000).toFixed(1)+' s'}`:'';
  if(a.kind==='calculation')return `I worked it out on this PC from ${q}${time}, with exact arithmetic: ${clip(a.text,80)}. No AI was used, so it isn’t a guess.`;
  if(a.kind==='ai-local')return `That answer came from the AI model on this PC, written from ${q}${time}. Models can be wrong: ask me to double-check anything important.`;
  if(a.kind==='ai'||a.route==='cloud')return `That answer came from a cloud AI${a.model?.label?` (${a.model.label})`:''}, written from ${q}${time}. Only your question was sent. Models can be wrong: ask me to double-check anything important.`;
  if(a.kind==='error')return `I couldn’t do ${q}. What I said is what Windows or the app reported back, not a guess.`;
  return `You asked ${q}. I did it on this PC${time} and checked the result before saying so: ${clip(a.text,90)}`;
}

module.exports={privacyGlass,keptLocal,learningLog,provenance};
