'use strict';
// The spoken reply is made while the person is still talking (CAT-A365). For a few requests the answer is certain as
// soon as the words are: a sum, a timer, an app to open. Its sound is prepared then and used only if the finished
// answer says exactly the same. Nothing is said, started or changed early, and a wrong guess is simply never heard.
const {humanDuration}=require('./everyday-commands.cjs');
function expectedReply(action,{appNames={}}={}){
  if(!action||typeof action!=='object')return null;
  if(action.type==='calculation')return typeof action.result==='string'&&action.result.length<=160?action.result:null;
  if(action.type==='timer'&&Number.isFinite(action.seconds)&&!action.label)return `Timer set for ${humanDuration(action.seconds)}.`;
  if(action.type==='app'&&appNames[action.target])return `Opened ${appNames[action.target]}. Windows confirmed its window.`;
  return null;
}
module.exports={expectedReply};
