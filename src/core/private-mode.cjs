'use strict';
// Private mode: one sentence stops everything that looks at the screen (screen memory, watches, Ask the screen) for a while,
// so you can open anything without Talby near it. Talby still does what you tell it; it just does not look.
const fold=t=>String(t||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();
const MAX_MIN=480,DEFAULT_MIN=60;
function minutesOf(t){
  let m=t.match(/(?:for|next) (\d{1,3}) ?(minutes?|mins?|hours?|hrs?)\b/);
  if(m)return Math.min(MAX_MIN,Number(m[1])*(/^h/.test(m[2])?60:1));
  if(/(?:for|next) (?:an|one|1) hour\b/.test(t))return 60;
  if(/(?:for|next) half an hour\b/.test(t))return 30;
  return DEFAULT_MIN;
}
function parsePrivate(text){
  const t=fold(text).replace(/[?.!]+$/,'').replace(/^(?:hey |ok |okay )?(?:talby|tolby)[,!]?\s*/,'').replace(/^please /,'');
  if(/^(?:leave|end|exit|stop|turn off|disable) private mode$|^(?:you can|you may) (?:look|see|watch) (?:at my screen )?again$|^(?:resume|start) looking at my screen$/.test(t))return {type:'help',topic:'private-mode',op:'off'};
  if(/^(?:am i in|is) private mode(?: on)?$|^(?:are you|can you) (?:looking at|seeing|watching) my screen$|^are you watching me$/.test(t))return {type:'help',topic:'private-mode',op:'status'};
  if(/^(?:go private|private mode|(?:turn on|start|enter|enable) private mode)(?: (?:for|next) .{1,20})?$|^(?:stop looking at|don't look at|dont look at|do not look at|stop watching|stop reading) my screen(?: (?:for|next) .{1,20})?$|^go private (?:for|next) .{1,20}$/.test(t))
    return {type:'help',topic:'private-mode',op:'on',minutes:minutesOf(t)};
  return null;
}
function describe(op,{minutes=0,stopped=[],until=0,now=Date.now()}={}){
  if(op==='off')return 'Private mode is off. Talby can look at your screen again when you ask, and screen memory stays off until you turn it on.';
  if(op==='status'){const priv=until>now?`Private mode is on for about ${Math.max(1,Math.ceil((until-now)/60000))} more minutes, so nothing looks at your screen. Say “Leave private mode” to end it.`:'Private mode is off.';
    const eyes=(Array.isArray(arguments[1]?.eyes)?arguments[1].eyes:[]).filter(Boolean);
    return `${priv} ${eyes.length?'Right now: '+eyes.join('; ')+'.':'Right now nothing is reading your screen; Talby only looks when you ask.'}`;}
  const did=stopped.length?` I stopped ${stopped.join(' and ')}.`:'';
  return `Private mode is on for ${minutes} minutes.${did} Nothing reads your screen until then, and nothing was sent anywhere. Say “Leave private mode” to end it early.`;
}
const REFUSAL='Private mode is on, so I won’t look at your screen. Say “Leave private mode” first.';
module.exports={parsePrivate,describe,REFUSAL,MAX_MIN,DEFAULT_MIN};
