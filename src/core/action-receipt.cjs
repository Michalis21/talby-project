'use strict';
// Match only a complete, single-purpose request and its corresponding action.
// Never treat the label of an available command as confirmation.
function exportFormat(goal){
  const m=/^(?:please )?(?:export|download|save) (?:this|the current) (?:design|image|file|document|presentation|spreadsheet|page|chart|photo|report) (?:as|in) (?:an? )?(png|jpe?g|pdf|svg|webp|csv|xlsx|docx|pptx)(?: file| format)?[.!]?$/i.exec(goal);
  return m&&m[1].toLowerCase();
}
function actionReceipt(goal,button,typedDraft=false){
  const sort=/^(?:please )?sort (?:this list|these files|(?:my )?downloads|this folder) by (size|date|name|type)[.!]?$/i.exec(goal);
  const wrap=/^(?:please )?(turn on|enable|disable|turn off) (?:the )?word wrap[.!]?$/i.exec(goal);
  const format=exportFormat(goal);
  if(format){
    const fmt=/^jpe?g$/.test(format)?'jpe?g':format;
    if(!new RegExp('^(?:download|export|save)(?: now| as| (?:as )?'+fmt+')?$','i').test(button))return null;
    const complete=new RegExp('^(?:'+fmt+' (?:export|download) (?:complete|completed|successful)|(?:successfully )?(?:exported|saved|downloaded) as '+fmt+'|[^\\\\/:*?"<>|\\r\\n]{1,120}\\.'+fmt+' (?:downloaded|exported|saved|[–—-] (?:complete|done)))(?: successfully)?[.!]?$','i');
    return (items,text,before)=>{
      if(items.some(i=>/^(Edit|TextBox|ComboBox)$/i.test(i.kind)||complete.test(i.name)))return null;
      const match=changed(complete,text,before);
      if(!match)return null;
      const normalized=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
      if(normalized(before).includes(normalized(match)))return null;
      // Do not store filenames in the action history.
      return format.toUpperCase()+' export confirmed';
    };
  }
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
module.exports={actionReceipt,exportFormat};
