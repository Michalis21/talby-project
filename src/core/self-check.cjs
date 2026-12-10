'use strict';
// "Check Talby" (OPS-002, OPS-003): one press in About runs every common-failure check on this PC
// and says, in plain words, what is wrong and the one step that fixes it. Everything is read
// locally in well under a second: no request leaves the PC, nothing is changed, and the result
// holds no conversations, names, paths or accounts, so it can go into a feedback report as is.
// The probes are gathered by main.cjs; this module only judges them, so it is fully testable.
const GB=1024**3;
const ORDER={problem:0,warning:1,ok:2,info:3};

// Each fix is a fixed key the main process maps to one safe action (a Windows Settings page or a
// Talby screen). Never a free-form command or address.
const FIXES=new Set(['mic-privacy','sound-settings','storage-settings','network-settings','setup-ai','voice-settings','restart']);

function item(id,status,title,detail,fix){return {id,status,title,detail,...(fix&&FIXES.has(fix)?{fix}:{})};}

function evaluate(p={}){
  const items=[];
  // Your data can be saved.
  if(p.profileWritable===false)items.push(item('data','problem','Talby can\'t save to its data folder','Your conversations and settings won\'t be kept until this is fixed. Free some space or move Talby\'s data folder in About, then restart Talby.','restart'));
  else items.push(item('data','ok','Your data saves normally','Conversations, memory and settings are saved on this PC.'));
  // Disk space: the on-device AI needs about 2.5 GB; saving needs a little.
  const free=Number.isFinite(p.freeBytes)?p.freeBytes:null,gb=free===null?null:Math.round(free/GB*10)/10;
  if(free!==null&&free<0.5*GB)items.push(item('space','problem',`Only ${gb} GB free on this drive`,'Windows and Talby may fail to save. Free up space with Storage Sense.','storage-settings'));
  else if(free!==null&&free<3*GB&&!p.aiInstalled)items.push(item('space','warning',`${gb} GB free: not enough for on-device AI`,'On-device AI needs about 2.5 GB. Free up space, or connect free AI instead, which needs no download.','storage-settings'));
  else if(free!==null)items.push(item('space','ok',`${gb} GB free on this drive`,'Enough room for Talby.'));
  // AI: at least one way to answer questions.
  const ai=[p.aiInstalled&&'on-device AI',p.ollamaReady&&'Ollama',p.freeCloudConnected&&'free AI',p.signedIn&&'your Talby account'].filter(Boolean);
  if(p.aiState==='error')items.push(item('ai','problem','On-device AI didn\'t finish setting up','Open AI setup and press Start again. Talby resumes the download and checks it before use.','setup-ai'));
  else if(!ai.length)items.push(item('ai','warning','No AI is set up for questions yet','Timers, files, windows and quick answers work now. For everything else, connect free AI in one click or set up on-device AI.','setup-ai'));
  else items.push(item('ai','ok',`Questions are answered by ${ai.join(' and ')}`,ai.length>1?'If one isn\'t available, Talby uses the other.':'Ready.'));
  // Internet: only matters for free AI, research and updates.
  if(p.online===false)items.push(item('internet',ai.length===1&&p.freeCloudConnected?'problem':'info','This PC is offline',p.aiInstalled?'On-device AI and everything on this PC keep working. Free AI, research and updates wait for the connection.':'Free AI, research and updates need the internet. Check your connection.','network-settings'));
  // Voice.
  if(p.voiceEnabled){
    if(p.micPermission==='denied'||p.micPermission==='restricted')items.push(item('microphone','problem','Windows is blocking the microphone','Turn on "Let desktop apps access your microphone" in Windows privacy settings, then try again.','mic-privacy'));
    else if(p.microphones===0)items.push(item('microphone','problem','No microphone found','Plug in a headset or microphone, or choose one in Windows sound settings.','sound-settings'));
    else if(p.voiceState==='error')items.push(item('microphone','problem','Voice stopped working',p.voiceError?`Talby reported: ${String(p.voiceError).slice(0,160)}. Restart Talby to start voice again.`:'Restart Talby to start voice again.','restart'));
    else items.push(item('microphone','ok','Voice is ready','Microphone access is allowed and a microphone is connected.'));
  }else items.push(item('microphone','info','Voice is off','Typing works now. Turn on voice in Settings to talk to Talby.','voice-settings'));
  // Shortcut.
  if(p.shortcut===false)items.push(item('shortcut','warning','The Talby shortcut is taken by another app','Ctrl + Shift + Space and Ctrl + Alt + Space are both in use. Use the tray icon or the microphone button, or close the other app and restart Talby.'));
  else if(p.shortcut)items.push(item('shortcut','ok',`Shortcut: ${p.shortcut}`,'Press it anywhere to talk to Talby.'));
  // Updates.
  if(p.updates?.state==='error')items.push(item('updates','warning','The last update check didn\'t work',`${String(p.updates.error||'').slice(0,160)} Talby tries again on its own.`));
  else if(p.updates?.offReason)items.push(item('updates','info','Automatic updates are off',p.updates.offReason));
  else if(p.updates?.state==='ready')items.push(item('updates','info',`Version ${p.updates.ready?.version||'new'} is ready`,'It installs when you quit Talby, or press Restart and update.'));
  else if(p.updates)items.push(item('updates','ok','Updates are automatic','Talby checks every few hours and installs when you quit.'));
  items.sort((a,b)=>ORDER[a.status]-ORDER[b.status]);
  const problems=items.filter(i=>i.status==='problem').length,warnings=items.filter(i=>i.status==='warning').length;
  const summary=problems?`${problems} problem${problems>1?'s':''} found${warnings?` and ${warnings} thing${warnings>1?'s':''} to look at`:''}`:warnings?`Talby works. ${warnings} thing${warnings>1?'s':''} to look at`:'Everything looks good';
  return {schema:1,summary,problems,warnings,items};
}

function toText(result){
  const mark={problem:'[problem]',warning:'[check]',ok:'[ok]',info:'[info]'};
  return [`Check Talby: ${result.summary}`,...result.items.map(i=>`${mark[i.status]} ${i.title}`)].join('\n');
}

// "Is Talby OK?", "Check Talby": the same check, asked out loud.
function parseSelfCheckAsk(text){
  const t=String(text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’‘]/g,"'").replace(/[?.!]+$/,'').replace(/\s+/g,' ').trim().replace(/^(?:hey |ok |okay )?talby[,!]?\s*/,'');
  if(/^(?:is talby (?:ok|okay|working(?: (?:ok|okay|properly|right))?|alright|healthy|broken)|are you (?:ok|okay|working(?: (?:ok|okay|properly|right))?|alright|broken)|check talby|run (?:a )?(?:talby (?:health|self)|self)[- ]?check|talby (?:health|self)[- ]?check|(?:run )?talby diagnostics|why (?:isn'?t|is not) talby working|what'?s wrong with talby|is (?:everything|something) wrong with talby)$/.test(t))return {type:'help',topic:'self-check'};
  return null;
}
// A spoken-length summary: the verdict, then each problem or warning with its one step.
function toSpoken(result){
  const todo=(result.items||[]).filter(i=>i.status==='problem'||i.status==='warning');
  if(!todo.length)return `${result.summary}. I checked your data, disk space, AI, internet, voice, shortcut and updates.`;
  return `${result.summary}:\n`+todo.map((i,n)=>`${n+1}. ${i.title}. ${i.detail}`).join('\n')+'\nOpen About and press Check Talby for one-click fixes.';
}

module.exports={evaluate,toText,FIXES,parseSelfCheckAsk,toSpoken};
