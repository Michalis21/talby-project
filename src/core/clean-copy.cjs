// "Clean what I copied": one phrase for whatever is on the clipboard (CAT-A634). A link loses its
// tracking tags and redirect wrappers; text from a PDF or an email gets its broken lines back together.
const TRACKING=/^(?:utm_[a-z_]+|fbclid|gclid|gbraid|wbraid|dclid|msclkid|yclid|twclid|ttclid|igshid|igsh|mc_cid|mc_eid|mkt_tok|_hsenc|_hsmi|vero_id|oly_anon_id|oly_enc_id|wickedid|ref_src|ref_url|s_cid|spm)$/i;
// "si" is a share tag on these sites only; elsewhere it can be a real setting.
const SHARE_ID=/(?:^|\.)(?:youtube\.com|youtu\.be|spotify\.com)$/i;
const WRAPPERS=[[/(?:^|\.)google\.[a-z.]+$/i,'/url',['q','url']],[/^lm?\.facebook\.com$/i,'/l.php',['u']],[/\.safelinks\.protection\.outlook\.com$/i,'/',['url']]];
function cleanLink(raw){
  let url;try{url=new URL(raw);}catch{return null;}
  if(!/^https?:$/.test(url.protocol))return null;
  let unwrapped=false;
  for(const [host,path,keys] of WRAPPERS){
    if(!host.test(url.hostname)||url.pathname!==path)continue;
    const target=keys.map(k=>url.searchParams.get(k)).find(v=>/^https?:\/\//i.test(v||''));
    if(target){try{url=new URL(target);unwrapped=true;}catch{}}
    break;
  }
  const tags=[...url.searchParams.keys()].filter(k=>TRACKING.test(k)||k.toLowerCase()==='si'&&SHARE_ID.test(url.hostname));
  if(!unwrapped&&!tags.length)return {link:raw,tags:0,unwrapped};
  // Only the removed pairs change: the rest of the address stays exactly as it was written.
  const drop=new Set(tags),kept=url.search.slice(1).split('&').filter(pair=>{if(!pair)return false;const key=pair.split('=')[0];let name=key;try{name=decodeURIComponent(key);}catch{}return !drop.has(name);});
  const link=url.origin+url.pathname+(kept.length?'?'+kept.join('&'):'')+url.hash;
  return {link,tags:tags.length,unwrapped};
}
const LIST=/^\s*(?:[-•*·▪]|\d{1,3}[.)]|[a-zA-Z][.)])\s/;
function cleanCopy(input){
  let tags=0,unwrapped=0,joined=0;
  const newline=/\r\n/.test(input)?'\r\n':'\n';
  let text=String(input).replace(/[\u200B\u200C\u200D\u2060\uFEFF\u00AD]/g,'').replace(/\r\n/g,'\n').replace(/\u00a0/g,' ');
  text=text.replace(/https?:\/\/[^\s<>"'`]+/gi,found=>{
    const end=/[.,;:!?)\]]+$/.exec(found)?.[0]||'',body=found.slice(0,found.length-end.length),cleaned=cleanLink(body);
    if(!cleaned)return found;tags+=cleaned.tags;unwrapped+=cleaned.unwrapped?1:0;return cleaned.link+end;
  });
  const out=[];
  for(const raw of text.split('\n')){
    const line=raw.replace(/[ \t]+/g,' ').trim(),last=out.at(-1);
    // A line that stops mid-sentence and is followed by a small letter was broken by the page, not the writer.
    if(line&&last&&last.length>=40&&!LIST.test(line)&&/^\p{Ll}/u.test(line)&&!/[.!?:;]$/.test(last)&&!/https?:\/\//i.test(last)){
      out[out.length-1]=/\p{Ll}-$/u.test(last)?last.slice(0,-1)+line:last+' '+line;joined++;continue;
    }
    out.push(line);
  }
  text=out.join(newline).replace(/(\r?\n){3,}/g,newline+newline).trim();
  const many=(n,word)=>`${n} ${word}${n===1?'':'s'}`,notes=[];
  if(unwrapped)notes.push(`opened up ${many(unwrapped,'redirect link')}`);
  if(tags)notes.push(`removed ${many(tags,'tracking tag')}`);
  if(joined)notes.push(`rejoined ${many(joined,'broken line')}`);
  if(!notes.length&&text!==String(input))notes.push('tidied the spacing');
  return {text,notes};
}
module.exports={cleanCopy,cleanLink};
