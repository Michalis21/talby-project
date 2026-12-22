'use strict';
// Speech recognition does not know the word "Talby" and writes Talbi, Talbie or Tallby. Typed into someone's
// document that looks careless, so the app's own name is always spelled right. "Tolby" is a different name and
// stays. A spelling the person added to their own dictionary (Talbi is also a surname) is never touched.
const MISHEARD=/\b(?:talbi|talbie|talbee|talbey|tallby|tallbie)\b/gi;
function ownName(text,dictionary=[]){
  if(typeof text!=='string')return text;
  const kept=new Set((dictionary||[]).flatMap(word=>String(word).toLowerCase().split(/\s+/)));
  return text.replace(MISHEARD,word=>kept.has(word.toLowerCase())?word:'Talby');
}
module.exports={ownName};
