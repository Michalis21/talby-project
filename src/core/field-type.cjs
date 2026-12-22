'use strict';
// "Type hello in the search box", "pick Greece from the country dropdown" (CAT-A329): the box is found by its name first, and the
// words are typed only once the cursor is really in it. A box with no name is never guessed.
const BOX='(?:field|box|text ?box|input|search bar|bar)',LIST='(?:drop-?down(?: (?:menu|list))?|drop down(?: (?:menu|list))?|combo ?box|list|menu)';
const VAGUE=/^(?:first|second|third|next|last|same|other|this|that|it|text|check|tick|empty|address|url|chat)$/i;
const trim=t=>String(t||'').trim().replace(/^(?:hey |ok |okay )?(?:talby|tolby)[,!]?\s*/i,'').replace(/^(?:(?:please|can you|could you|would you) )+/i,'').replace(new RegExp(`((?:${BOX}|${LIST}))(?:[\\s,]+(?:please|for me|thanks|thank you))+[.!?]*$`,'i'),'$1');
function parseFieldType(raw){
  const s=trim(raw).replace(/[.!?]+$/,'');let m;
  if((m=new RegExp(`^(?:type|write|enter|put) (.{1,300}?) (?:in|into|in to) (?:the |my )?(.{2,40}?) ${BOX}(?:(?:,? and(?: then)?|,? then) (?:press|hit) (enter|return))?$`,'i').exec(s))&&!VAGUE.test(m[2])&&!/^(?:my|the|a|an|it|this|that)$/i.test(m[1])){
    const text=m[1].replace(/^["“](.+)["”]$/,'$1'),name=/search bar$/i.test(s)&&!/search/i.test(m[2])?m[2]+' search':m[2];
    return {type:'plan',steps:[{type:'click',name,part:'field'},{type:'keys',text,repeat:1},...(m[3]?[{type:'keys',combo:'enter',repeat:1}]:[])]};
  }
  if((m=new RegExp(`^(?:pick|choose|select|set) (.{1,60}?) (?:from|in|on) (?:the |my )?(.{2,40}?) ${LIST}$`,'i').exec(s))&&!VAGUE.test(m[2])&&!/^(?:start|to ?do|shopping|task|play|watch|reading|file|edit|view)$/i.test(m[2]))
    return {type:'plan',steps:[{type:'click',name:m[2],part:'dropdown'},{type:'click',name:m[1]}]};
  return null;
}
module.exports={parseFieldType};
