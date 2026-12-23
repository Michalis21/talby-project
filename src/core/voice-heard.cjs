'use strict';
// "What did you hear?": the last things Talby heard by voice, newest first, with a one-step forget.
// Talby never saves audio: the text of your voice requests is in your conversations, and the sound
// of the last five stays in the voice engine's memory only until Talby closes ("Play back what you heard").
const fold=v=>String(v||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[’‘]/g,"'").replace(/[?.!]+$/,'').replace(/\s+/g,' ').trim();
function parseVoiceHeard(text){
  const t=fold(text).replace(/^(?:hey |ok |okay )?talby[,!]?\s*/,'');
  if(/^(?:what (?:did|have) you (?:just )?(?:hear|heard)|what have you heard|what did you just hear|what did i (?:just )?say|show (?:me )?what you (?:heard|recorded)|what have you recorded)(?: me say)?(?: today| recently)?$/.test(t))return {type:'help',topic:'voice-heard'};
  // The complaint itself, when something came out wrong: show what was heard and how to put it right.
  if(/^(?:(?:no[,.]? )?(?:that(?:'s| is| was)? not what i (?:said|meant|asked(?: for)?)|that's not it|you (?:heard|got) (?:me|that|it) wrong|you misheard(?: me| that)?|you (?:didn't|did not) (?:hear|get|understand) me|wrong,? i (?:didn't|did not) say that|i (?:didn't|did not) say that))$/.test(t))return {type:'help',topic:'voice-wrong'};
  if(/^(?:forget|delete|clear|erase) (?:what you (?:heard|recorded)|(?:my |all my |the )?voice (?:requests|history|transcripts?))$/.test(t))return {type:'help',topic:'voice-forget'};
  if(/^(?:what (?:have|did) you (?:learn|learned|learnt)(?: about)? (?:about )?(?:how i (?:say|pronounce) things|my (?:voice|accent|pronunciation))|(?:show|tell me) how i (?:say|pronounce) things|do you (?:know|understand) my accent)$/.test(t))return {type:'help',topic:'my-voice'};
  if(/^(?:forget|reset|clear|delete) (?:how i (?:say|pronounce) things|my (?:accent|pronunciations?))$/.test(t))return {type:'help',topic:'my-voice-forget'};
  if(/^(?:play(?: me)? back|replay|play) (?:what (?:you|talby) (?:just )?heard|(?:my |the )?last (?:voice )?(?:request|recording)|what i (?:just )?said)$|^(?:replay|play back) (?:that|it)$|^what did (?:that|i) sound like$|^let me hear what you heard$|^why did you mis(?:hear|understand)(?: me| that| what i said)?$|^how did i sound$/.test(t))return {type:'help',topic:'voice-replay'};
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
  if(!list.length)return 'I haven’t heard any voice requests yet. Talby never saves recordings: it keeps the text of what you ask by voice, in your conversations.';
  const when=t=>{const m=Math.floor((now-t)/60000);return m<1?'just now':m<60?`${m} min ago`:m<1440?`${Math.round(m/60)} h ago`:`${Math.round(m/1440)} d ago`;};
  return 'The last things I heard you ask, newest first:\n'+list.map((h,i)=>`${i+1}. “${h.text.length>80?h.text.slice(0,79)+'…':h.text}” · ${when(h.time)}`).join('\n')+'\nAudio is never saved: the sound of the last five stays in memory only until Talby closes. Say “Play back what you heard” to listen, or “Forget what you heard” to remove all of it.';
}
// "That's not what I said": the voice request before the complaint, word for word, and the two ways to fix it.
function wrongMessage(chats,complaint){
  const last=voiceRequests(chats,{limit:2}).find(h=>fold(h.text)!==fold(complaint));
  if(!last)return 'Sorry about that. I don’t have an earlier voice request to check. Say it once more.';
  return `Sorry about that. I heard: “${last.text.length>120?last.text.slice(0,119)+'…':last.text}”.\nSay it once more, or say “No, I meant …” and I’ll learn your way of saying it. “Play back what you heard” lets you listen.`;
}
// Removes every voice request (and nothing typed) from the conversations; returns how many.
function forgetVoice(chats){
  let n=0;
  for(const chat of Array.isArray(chats)?chats:[]){if(!Array.isArray(chat?.messages))continue;const before=chat.messages.length;chat.messages=chat.messages.filter(m=>!(m?.role==='user'&&m.source==='voice'));n+=before-chat.messages.length;if(Number.isInteger(chat.count))chat.count=chat.messages.length;}
  return n;
}
// What Talby says while it plays a recording back, with a plain diagnosis of why it may have misheard.
function replayMessage(replay){
  if(!replay)return 'I have nothing to play back. Talby keeps the sound of your last five voice requests in memory only while it is running, and none were spoken since it started.';
  const secs=replay.seconds<10?replay.seconds.toFixed(1):Math.round(replay.seconds);
  const parts=[`Playing what I heard (${secs} s).`];
  const snr=replay.snrDb,voice=replay.voice;
  if(replay.clipped)parts.push('Your voice was so loud it distorted. Move the microphone a little further away or turn its level down in Windows Sound settings.');
  else if(Number.isFinite(voice)&&voice<.01)parts.push('Your voice was very quiet. Move closer to the microphone, or say “Find my best microphone”.');
  else if(Number.isFinite(snr)&&snr<12)parts.push(`The room was loud: your voice was only ${Math.round(snr)} dB above the background. A headset helps, or say “Find my best microphone”.`);
  else if(Number.isFinite(snr))parts.push(`Your voice was ${Math.round(snr)} dB above the room, which is clear. If a word was still wrong, say “No, I meant …” and Talby learns it.`);
  parts.push('This sound is never saved; it is gone when Talby closes.');
  return parts.join(' ');
}
module.exports={wrongMessage,replayMessage,parseVoiceHeard,voiceRequests,heardMessage,forgetVoice};
