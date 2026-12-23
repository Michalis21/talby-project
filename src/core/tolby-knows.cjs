'use strict';
// “Tolby, what do you know about me?”: one plain list of everything Tolby keeps on this PC, each line with the exact words that remove it.
// Counts and names only; nothing here is read from the inside of a file, page, mail or window.
const {appNames}=require('./intent.cjs');
function parseKnows(text){
  const s=String(text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z ]+/g,' ').replace(/\s+/g,' ').trim();
  const t=s.replace(/^(?:hey )?(?:talby|tolby) /,'');
  return s!==t&&/^(?:what do you (?:know|remember|keep) (?:about|on) me|what (?:do you|does tolby) (?:know|remember|keep)|what have you learned about me|show me what you know)$/.test(t)?{type:'help',topic:'tolby-knows'}:null;
}
function describeKnows({name='Tolby',settings={},screenMoments=0,topics=[],now=Date.now()}={}){
  const lines=[];
  const habits=Object.entries(settings.tolbyHabits||{}).map(([app,days])=>[appNames[app]||app,Object.keys(days).length]).filter(([,n])=>n>0).sort((a,b)=>b[1]-a[1]).slice(0,5);
  lines.push(settings.tolbyHabitsOff?'• App habits: off. Nothing is counted.':habits.length?`• App habits: ${habits.map(([n,d])=>`${n} (${d} day${d===1?'':'s'})`).join(', ')}. Only which app and which hour. Say “${name}, forget my habits” to wipe them.`:'• App habits: nothing counted yet.');
  const told=(settings.told||[]).length;
  if(told)lines.push(`• ${told} thing${told===1?'':'s'} you told me yourself. Say “What did I tell you?” to see ${told===1?'it':'them'}.`);
  const muted=(settings.tolbyMuted||[]).length;
  lines.push(muted?`• ${muted} kind${muted===1?'':'s'} of nudge you muted by saying “not useful” or “stop telling me about …”. Say “Show ${name}’s rules” to see and change them.`:'• Nudges you muted: none.');
  const skip=(settings.tolbyBriefSkip||[]).length;
  lines.push(skip?`• ${skip} part${skip===1?'':'s'} left out of your brief: ${settings.tolbyBriefSkip.join(', ')}.`:'• Your brief: nothing left out.');
  lines.push(topics.length?`• Topics you follow: ${topics.join(', ')}. Only these words go to a news service. Say “Stop following ${topics[0]}” to end one.`:'• Topics you follow: none.');
  lines.push(settings.tolbyQuietUntil>now?`• Quiet time is on until ${new Date(settings.tolbyQuietUntil).toTimeString().slice(0,5)}.`:'• Quiet time: not set.');
  lines.push(screenMoments>0?`• Screen memory: ${screenMoments} moment${screenMoments===1?'':'s'}, in memory only. Say “Turn off screen memory” to clear it.`:'• Screen memory: nothing kept.');
  return `What ${name} keeps about you, all on this PC:\n${lines.join('\n')}\n${name} never reads inside your files, pages, mail or windows to build this, ${topics.length?'and sends nothing but those topic words.':'and sends none of it anywhere.'}`;
}
module.exports={parseKnows,describeKnows};
