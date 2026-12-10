'use strict';
// "What did you hear?": the last things Talby heard by voice, newest first, with a one-step forget.
// Talby keeps no audio; what it heard is the text of your voice requests in your conversations.
const fold=v=>String(v||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[’‘]/g,"'").replace(/[?.!]+$/,'').replace(/\s+/g,' ').trim();
function parseVoiceHeard(text){
  const t=fold(text).replace(/^(?:hey |ok |okay )?talby[,!]?\s*/,'');
  if(/^(?:what (?:did|have) you (?:just )?(?:hear|heard)|what have you heard|what did you just hear|what did i (?:just )?say|show (?:me )?what you (?:heard|recorded)|what have you recorded)(?: me say)?(?: today| recently)?$/.test(t))return {type:'help',topic:'voice-heard'};
  if(/^(?:forget|delete|clear|erase) (?:what you (?:heard|recorded)|(?:my |all my |the )?voice (?:requests|history|transcripts?))$/.test(t))return {type:'help',topic:'voice-forget'};
  return null;
}
function voiceRequests(chats,{limit=5}={}){
  const out=[];
  for(const chat of Array.isArray(chats)?chats:[])for(const m of Array.isArray(chat?.messages)?chat.messages:[])
    if(m?.role==='user'&&m.source==='voice'&&typeof m.text==='string'&&m.text.trim())out.push({chat:chat.id,id:m.id,text:m.text.trim(),time:Number(m.time)||0});
  return out.sort((a,b)=>b.time-a.time).slice(0,limit);
}
function heardMessage(chats,now=Date.now()){
  const list=voiceRequests(chats);
  if(!list.length)return 'I haven’t heard any voice requests yet. Talby keeps no recordings, only the text of what you ask by voice, in your conversations.';
  const when=t=>{const m=Math.floor((now-t)/60000);return m<1?'just now':m<60?`${m} min ago`:m<1440?`${Math.round(m/60)} h ago`:`${Math.round(m/1440)} d ago`;};
  return 'The last things I heard you ask, newest first:\n'+list.map((h,i)=>`${i+1}. “${h.text.length>80?h.text.slice(0,79)+'…':h.text}” · ${when(h.time)}`).join('\n')+'\nNo audio is kept. Say “Forget what you heard” to remove all of these.';
}
// Removes every voice request (and nothing typed) from the conversations; returns how many.
function forgetVoice(chats){
  let n=0;
  for(const chat of Array.isArray(chats)?chats:[]){if(!Array.isArray(chat?.messages))continue;const before=chat.messages.length;chat.messages=chat.messages.filter(m=>!(m?.role==='user'&&m.source==='voice'));n+=before-chat.messages.length;if(Number.isInteger(chat.count))chat.count=chat.messages.length;}
  return n;
}
module.exports={parseVoiceHeard,voiceRequests,heardMessage,forgetVoice};
