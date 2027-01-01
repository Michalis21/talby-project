'use strict';
// Localized application labels can appear in action reports and native errors.
const greek=/\p{Script=Greek}/u;
function englishReply(text){
  if(typeof text!=='string'||!greek.test(text))return text;
  const lines=text.split('\n').map(line=>{
    const clean=line.replace(/[“"][^“”"\n]*\p{Script=Greek}[^“”"\n]*[”"]/gu,'the selected item');
    return greek.test(clean)?'':clean;
  });
  const result=lines.join('\n').trim();
  return /[a-z]{3}/i.test(result)?result:'I couldn’t display this response in English. Please try again.';
}
function displayMessages(messages=[]){
  return messages.map(message=>{
    if(message.role!=='assistant'||!greek.test(message.text))return message;
    return {...message,text:englishReply(message.text)};
  });
}
module.exports={englishReply,displayMessages};
