'use strict';
// “How much did you do without AI?” The spoken way to the count the Usage panel shows (local-tally.cjs).
function parseTally(s){
  if(/^ποσα εκανες χωρις ai;?$/.test(s))return {type:'tally'};
  return /^(?:how (?:much|many(?: things| requests)?) (?:have you (?:done|handled)|did you (?:do|handle)) (?:for free|without (?:an? )?ai|on (?:this|my) (?:pc|computer))|what (?:have you done|did you do) (?:for free|without (?:an? )?ai)|how much have you (?:done|saved) (?:for )?me(?: for free| without ai)?|show (?:me )?(?:my |the )?free (?:count|actions|score))$/.test(s)?{type:'tally'}:null;
}
const things=n=>n.toLocaleString('en-US')+' '+(n===1?'thing':'things');
// summary comes from local-tally.cjs: this month and today, Talby's own work apart from what AI answered.
function report(summary){
  if(!summary)return 'I haven’t counted anything yet. Ask me for something, like “open Notepad” or “set a timer for 5 minutes”, then ask again.';
  const {month,today}=summary;
  return 'This month Talby did '+things(month.own)+' itself, with no AI and no tokens'+(today.own&&today.own!==month.own?' ('+today.own.toLocaleString('en-US')+' today)':'')+'.\n'+
    (month.ai?'AI answered '+month.ai.toLocaleString('en-US')+', on this PC or in the cloud. Those are counted apart.':'Nothing needed AI.');
}
module.exports={parseTally,report};
