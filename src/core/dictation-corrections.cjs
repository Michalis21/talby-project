'use strict';
// Voice corrections for what Talby just typed: "scratch that", "delete the last sentence",
// "replace the last word with Thursday". Talby only touches text it typed itself, in the
// same window, and checks the characters before the cursor still match before it changes
// anything. This module parses the request and plans the edit; it never presses keys.

const MAX_AGE_MS=10*60*1000; // corrections apply to a dictation from the last ten minutes
const WORD=/[\p{L}\p{N}][\p{L}\p{N}'’-]*/u;

function clean(value){return String(value||'').replace(/\s+/g,' ').trim();}

function parseCorrection(request){
  if(typeof request!=='string')return null;
  const t=clean(request).replace(/^(?:please |now )/i,'');
  if(!t||t.length>600)return null;
  if(/^(?:scratch|delete|remove|undo|erase) (?:that|what (?:you|i) (?:just )?(?:typed|said|wrote))[.!]?$/i.test(t))return {op:'scratch'};
  let m=t.match(/^(?:delete|remove|erase) the last (sentence|word)[.!]?$/i);
  if(m)return {op:'delete',unit:m[1].toLowerCase()};
  m=t.match(/^(?:replace|change) the last (sentence|word) (?:with|to) (.+)$/i);
  if(m){const text=m[2].replace(/^["“«]|["”»]$/g,'').trim();return text?{op:'replace',unit:m[1].toLowerCase(),text}:null;}
  return null;
}

// The last sentence of the typed text, as [start, end) of the part to select. Trailing
// whitespace stays outside it, so a replacement keeps the spacing the person already has.
function lastSentence(typed){
  const body=typed.replace(/\s+$/,'');
  let start=0;
  for(const m of body.matchAll(/[.!?…]+["”’)\]]*\s+|\n+/g)){const end=m.index+m[0].length;if(end<body.length)start=end;}
  return [start,body.length];
}
function lastWord(typed){
  const body=typed.replace(/\s+$/,'');
  const m=body.match(/([\p{L}\p{N}][\p{L}\p{N}'’-]*)([^\p{L}\p{N}\s]*)$/u);
  if(!m)return null;
  return [body.length-m[0].length,body.length-m[2].length];
}

// Plans the edit on the text Talby typed. Returns the exact characters to select back
// from the cursor (remove), what to type instead (insert), and the typed text afterwards.
function planCorrection(typed,correction){
  if(typeof typed!=='string'||!typed.length)return {error:'Talby can only correct what it just typed. Dictate something first.'};
  const tail=typed.length-typed.replace(/\s+$/,'').length;
  const trailing=typed.slice(typed.length-tail);
  if(correction.op==='scratch'){
    return {remove:typed,insert:'',after:'',words:(typed.match(new RegExp(WORD.source,'gu'))||[]).length};
  }
  const span=correction.unit==='word'?lastWord(typed):lastSentence(typed);
  if(!span||span[1]<=span[0])return {error:`There is no ${correction.unit} to change in what Talby typed.`};
  const [start,end]=span;
  // Select back from the cursor: the unit plus anything typed after it (punctuation, spacing).
  const remove=typed.slice(start);
  const kept=typed.slice(end,typed.length-tail)+trailing;
  let insert='';
  if(correction.op==='replace'){
    let text=clean(correction.text);
    const old=typed.slice(start,end);
    if(correction.unit==='sentence'){
      text=text.charAt(0).toUpperCase()+text.slice(1);
      const ending=old.match(/[.!?…]+["”’)\]]*$/)?.[0]||'';
      if(ending&&!/[.!?…]["”’)\]]*$/.test(text))text+=ending;
    }else{text=text.replace(/[.!?,;:…]+$/,'');if(/^\p{Lu}/u.test(old)&&!/^\p{Lu}/u.test(text)&&start===0)text=text.charAt(0).toUpperCase()+text.slice(1);}
    if(!text)return {error:'Say the new words after “with”.'};
    insert=text+kept;
  }else{
    // Deleting a sentence also removes the space before it; deleting a word keeps the punctuation after it.
    const before=typed.slice(0,start),gap=before.length-before.replace(/[ \t]+$/,'').length;
    if(correction.unit==='sentence'){
      return {remove:typed.slice(start-gap),insert:trailing,after:before.slice(0,before.length-gap)+trailing,words:1};
    }
    const punct=typed.slice(end,typed.length-tail);
    return {remove:typed.slice(start-gap),insert:punct+trailing,after:before.slice(0,before.length-gap)+punct+trailing,words:1};
  }
  return {remove,insert,after:typed.slice(0,start)+insert,words:1};
}

function describeCorrection(correction,{target,words}={}){
  const where=target?.app?require('./window-control.cjs').labelFor(target.app):'the active app';
  if(correction.op==='scratch')return `Removed what Talby just typed in ${where} (${words} ${words===1?'word':'words'}).`;
  if(correction.op==='delete')return `Deleted the last ${correction.unit} in ${where}.`;
  return `Replaced the last ${correction.unit} in ${where}.`;
}

module.exports={parseCorrection,planCorrection,describeCorrection,lastSentence,lastWord,MAX_AGE_MS};
