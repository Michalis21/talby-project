'use strict';
// Write mode: the person says what they want written ("a polite reply saying I'll be late"),
// the AI writes it, and Talby types it into the app they were using, with the same window
// and password checks as dictation. This module builds the AI request and turns the
// answer into plain text to type. It never runs a command: the request is data only.

const MAX_REQUEST=1000;
const MAX_TYPED=4000; // TalbySystemHost types at most 4,000 characters.

function writeIntent(request){
  if(typeof request!=='string'||!request.trim())throw new Error('Say what you want Talby to write.');
  const description=request.replace(/\s+/g,' ').trim().slice(0,MAX_REQUEST);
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

module.exports={writeIntent,plainWriting,MAX_TYPED};
