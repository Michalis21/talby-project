'use strict';
// The answer while you are still typing (CAT-A421): sums, units, dates and world clocks worked out on this PC by the
// same exact code that answers a sent request. It only reads the text: nothing is saved, sent or run, and anything
// drawn by chance (a coin, a password, a greeting) is left for a real request, or the answer would change as you type.
const {calculationRequest}=require('./calculator.cjs'),{quickAnswer}=require('./quick-answers.cjs');
const CHANCE=/\b(?:password|passphrase|random|pick|choose|flip|toss|roll|dice|die|coin|uuid|shuffle)\b/i;
function peek(text,{now=new Date()}={}){
  if(typeof text!=='string')return null;
  const asked=text.trim();
  if(asked.length<3||asked.length>120||CHANCE.test(asked))return null;
  let drawn=false,found=null;
  try{found=calculationRequest(asked)||quickAnswer(asked,{now,pick:()=>{drawn=true;return 0;}});}catch{return null;}
  const result=typeof found?.result==='string'?found.result.trim():'';
  if(drawn||found?.error||!result||result.length>160||result.includes('\n')||result===asked)return null;
  return {result};
}
module.exports={peek};
