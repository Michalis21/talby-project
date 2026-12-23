'use strict';
// "Search for what I copied", "open the link I copied", "google this" (CAT-A631). The clipboard is read only
// when the words say so; only a real http(s) address is opened.
const {webAddress}=require('./open-anything.cjs');
const clean=text=>String(text||'').replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().replace(/^(?:hey |ok |okay )?talby[,:]? /i,'').replace(/(?:,? (?:please|thanks))*[.!?]*$/i,'').replace(/^(?:please|can you|could you) /i,'').toLowerCase();
const COPIED="(?:what i(?: just| have|'ve)? copied|the (?:text|thing|words?) i(?: just)? copied|(?:the |my )?copied (?:text|words?)|(?:my|the) clipboard)";
const SEARCH=new RegExp(`^(?:search(?: the web)?(?: for)?|google|look up) ${COPIED}$`);
const OPEN=/^(?:open|go to|visit) (?:the |my )?(?:(?:link|url|address|web ?site|web ?page) (?:that )?i(?: just| have|'ve)? copied|copied (?:link|url|address)|what i(?: just| have|'ve)? copied)$/;
const THIS=/^(?:copy (?:this|that) and )?(?:search(?: the web)?(?: for)?|google) (?:this|it)(?: online| on google)?$|^look (?:this|that) up(?: online)?$/;
const ask=message=>({type:'clarify',message,clarification:{kind:'command'}});
function parseCopied(text,readClipboard){
  const s=clean(text);
  // The words that are selected right now; point-words reads them on this PC.
  if(THIS.test(s)&&(!/it(?: online| on google)?$/.test(s)||/^copy /.test(s)))return {type:'help',topic:'point-words',op:'search',unit:'selection'};
  const search=SEARCH.test(s),open=!search&&OPEN.test(s);
  if(!search&&!open)return null;
  if(typeof readClipboard!=='function')return ask('Talby can’t read the clipboard here.');
  const copied=String(readClipboard()||'').replace(/\s+/g,' ').trim();
  if(!copied)return ask(`Nothing is copied. Copy ${open?'a link':'some words'} first, then ask again.`);
  if(open){const address=webAddress(copied);return address?{type:'address',host:address.host,url:address.url}:ask('What you copied isn’t a web address. Say “search for what I copied” to look it up.');}
  return copied.length<=300?{type:'search',query:copied}:ask(`The copied text is ${copied.length.toLocaleString('en-US')} characters, too long to search. Copy a shorter part.`);
}
module.exports={parseCopied};
