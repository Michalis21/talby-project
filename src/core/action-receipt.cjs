'use strict';
// Match only a complete, single-purpose request and its corresponding action.
// Never treat the label of an available command as confirmation.
function actionReceipt(goal,button,typedDraft=false){
  const sort=/^(?:please )?sort (?:this list|these files|(?:my )?downloads|this folder) by (size|date|name|type)[.!]?$/i.exec(goal);
  const wrap=/^(?:please )?(turn on|enable|disable|turn off) (?:the )?word wrap[.!]?$/i.exec(goal);
  let pattern;
  if(typedDraft&&/^save draft$/i.test(button))
    pattern=/^(?:message saved as draft|draft saved|saved to drafts)[.!]?$/i;
  else if(sort&&button.toLowerCase()===sort[1].toLowerCase())
    pattern=new RegExp('^sorted by '+sort[1]+'(?: ascending| descending)?[.!]?$','i');
  else if(wrap&&/^word wrap$/i.test(button)){
    const on=/^(turn on|enable)$/i.test(wrap[1]);
    pattern=on?/^(?:wrapped(?: to window)?|word wrap (?:on|enabled))$/i:/^word wrap (?:off|disabled)$/i;
    return (items,text,before)=>{
      const switches=items.filter(i=>/^word wrap$/i.test(i.name)&&['on','off'].includes(i.state));
      if(switches.length)return switches.length===1&&switches[0].state===(on?'on':'off')?'Word wrap '+switches[0].state:null;
      return changed(pattern,text,before);
    };
  }else return null;
  return (_,text,before)=>changed(pattern,text,before);
}
function changed(pattern,text,before){
  return String(text||'').split(/\r?\n/).map(s=>s.trim()).find(s=>pattern.test(s)&&
    !String(before||'').toLowerCase().includes(s.toLowerCase()))||null;
}
module.exports={actionReceipt};
