'use strict';
// Write mode: the person says what they want written ("a polite reply saying I'll be late"),
// the AI writes it, and Talby types it into the app they were using, with the same window
// and password checks as dictation. This module builds the AI request and turns the
// answer into plain text to type. It never runs a command: the request is data only.

const MAX_REQUEST=1000;
const MAX_TYPED=4000; // TalbySystemHost types at most 4,000 characters.
const MAX_SELECTION=4000; // the rewrite is typed over the selection, so it has the same limit

// "Make this more polite", "fix the grammar", "rewrite only the highlighted paragraph":
// a request to change text the person selected, rather than to write something new.
// Only these change words count, so "write a reply to this" still writes a new reply
// (typing it over the selected message would destroy it).
const REWRITE=/^(?:please |can you |could you |now )?(?:rewrite|rephrase|reword|redo|edit|fix|correct|proofread|polish|improve|tidy|clean up|shorten|lengthen|expand|simplify|condense|summari[sz]e|translate|tone down|soften|make (?:this|it|that|them|the (?:selected|highlighted|selection))|turn (?:this|it|that)|change (?:this|it|that|the tone)|convert (?:this|it|that)|put (?:this|it|that) (?:in|into))\b/i;
const SELECTION_WORD=/\b(?:selected|selection|highlighted|this (?:text|paragraph|sentence|email|message|line|bit|part))\b/i;
function rewriteRequest(request){
  if(typeof request!=='string')return false;
  const text=request.replace(/\s+/g,' ').trim();
  if(!text||text.length>MAX_REQUEST)return false;
  return REWRITE.test(text)||/^(?:rewrite|change|edit|fix)\b/i.test(text)||(SELECTION_WORD.test(text)&&/\b(?:more|less|shorter|longer|simpler|formal|casual|friendly|polite|professional|grammar|spelling|typos?|tone)\b/i.test(text));
}

function writeIntent(request,{selection=null}={}){
  if(typeof request!=='string'||!request.trim())throw new Error('Say what you want Talby to write.');
  const description=request.replace(/\s+/g,' ').trim().slice(0,MAX_REQUEST);
  if(typeof selection==='string'&&selection.trim()){
    const original=selection.normalize('NFC').replace(/\r\n?/g,'\n').slice(0,MAX_SELECTION);
    const text='Rewrite the selected text below as the instruction asks. Your reply replaces the selection in the app the person is using, so reply with only the rewritten text: '
      +'no introduction, no explanation, no quotation marks around it and no Markdown formatting. Keep its meaning, names, numbers and line breaks unless the instruction asks otherwise. '
      +'Keep the language of the selected text unless the instruction asks for a translation. If the instruction only asks for corrections, change nothing else.'
      +'\n\nInstruction: '+description+'\n\nSelected text:\n<<<\n'+original+'\n>>>';
    return {type:'ai',fromWrite:true,rewrite:true,text};
  }
  const text='Write the text described below, ready to be typed straight into the app the person is using. '
    +'Reply with only that text: no title, no introduction, no explanation, no quotation marks around it and no Markdown formatting. '
    +'Use plain line breaks between paragraphs. Write in the language of the description unless it asks for another language. '
    +'Keep it as short as the description implies, and under 500 words.'
    +'\n\nDescription: '+description;
  return {type:'ai',fromWrite:true,text};
}

// The answer as plain text: Markdown marks removed, a wrapping pair of quotes removed,
// and cut at a sentence end if it is longer than Talby can type.
function plainWriting(answer){
  if(typeof answer!=='string')return '';
  let text=answer.normalize('NFC').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').trim();
  text=text.replace(/^```[^\n]*\n([\s\S]*?)\n?```$/,'$1').trim();
  text=text.split('\n').map(line=>line
    .replace(/^\s{0,3}#{1,6}\s+/,'')
    .replace(/^\s{0,3}>\s?/,'')
    .replace(/^(\s*)[*+]\s+/,'$1- ')
    .replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g,'$2')
    .replace(/(^|[^\w*])\*(?=\S)([^*\n]*?\S)\*(?!\w)/g,'$1$2')
    .replace(/`([^`\n]+)`/g,'$1')
  ).join('\n');
  const pair=text.match(/^(["“«])([\s\S]*)(["”»])$/);
  if(pair&&!/["“”«»]/.test(pair[2]))text=pair[2].trim();
  text=text.replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
  if(text.length>MAX_TYPED){
    const cut=text.slice(0,MAX_TYPED),end=Math.max(cut.lastIndexOf('. '),cut.lastIndexOf('.\n'),cut.lastIndexOf('! '),cut.lastIndexOf('? '),cut.lastIndexOf('\n\n'));
    text=(end>MAX_TYPED/2?cut.slice(0,end+1):cut).trim();
  }
  return text;
}

// Shown in the pill when the rewrite is typed in. Ctrl+Z in that app undoes it, and
// "Copy original" in the pill keeps the person's own words one click away.
function describeRewrite({original,text,target}){
  const where=target?.app?require('./window-control.cjs').labelFor(target.app):target?.title||'the active app';
  const count=s=>String(s||'').split(/\s+/).filter(Boolean).length;
  const before=count(original),after=count(text);
  const change=before===after?`${after} ${after===1?'word':'words'}`:`${before} → ${after} words`;
  return `Rewrote your selection in ${where} (${change}). Ctrl+Z there undoes it.`;
}

module.exports={writeIntent,plainWriting,rewriteRequest,describeRewrite,MAX_TYPED,MAX_SELECTION};
