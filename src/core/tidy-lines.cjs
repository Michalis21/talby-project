'use strict';
// "Sort these lines", "make this a numbered list", "remove the empty lines" (CAT-A611): the text you selected, tidied right where it stands.
// No AI: the same words come back in a new order or dress, in one step that "undo that" takes back. Your clipboard is put back as it was.
const {transformText}=require('./clipboard-tools.cjs'),{fold}=require('./click-by-sight.cjs');
const OPS=Object.freeze(['sort','sort-down','reverse','bullets','numbers','unlist','no-blank','dedupe','spaces','join','one-line','upper','lower','title','sentence','count']);
const T="(these|those|this|the|my|them|it)(?: (?:selected )?(?:lines?|list|names|items|rows|words|text|selection|sentences?|paragraphs?))?";
const ALPHA='(?: (?:alphabetically|by name|in alphabetical order|in order|a to z|from a to z|in abc order))?';
const RULES=[
  [`(?:sort|order|alphabeti[sz]e|arrange) ${T} (?:z to a|from z to a|backwards|in reverse(?: order)?|descending|in reverse alphabetical order)`,'sort-down'],
  [`(?:sort|alphabeti[sz]e) ${T}${ALPHA}|(?:order|arrange) ${T} (?:alphabetically|by name|in alphabetical order|a to z)|put ${T} in(?:to)? (?:alphabetical|abc) order`,'sort'],
  [`(?:reverse|flip) (these|those|this|the|my) (?:selected )?(?:lines|list|names|items|rows)|reverse the order of ${T}`,'reverse'],
  [`(?:make|turn|put|change|convert) ${T} (?:into |in |to )?(?:an? )?(?:bullet(?:ed)?(?:[ -]point)? list|bullet ?points?|bullets|unordered list)|add bullets(?: points)? to ${T}|bullet ${T}`,'bullets'],
  [`(?:make|turn|put|change|convert) ${T} (?:into |in |to )?(?:an? )?(?:numbered|ordered) list|(?:add numbers to|number) ${T}`,'numbers'],
  ['(?:remove|delete|take out|get rid of) (the|these|all the|all) (?:bullets?(?: points)?|numbering|list numbers)','unlist'],
  ['(?:remove|delete|take out|get rid of) (the|these|all the|all|any)?(?: )?(?:empty|blank) lines','no-blank'],
  ['(?:remove|delete|take out|get rid of) (the|these|all the|all|any)?(?: )?(?:duplicates?(?: lines| rows| names| items)?|repeated lines)','dedupe'],
  ['(?:remove|delete|fix|take out|get rid of) (the|these|all the|all|any)?(?: )?(?:extra|double) spaces|fix (the) spacing','spaces'],
  ['(?:remove|delete|take out|get rid of) (the|these|all the|all)?(?: )?line ?breaks','join'],
  [`(?:join|merge) (these|those|the) (?:selected )?lines|(?:put|make) ${T} (?:all )?(?:on|into|in) (?:one|a single) line`,'one-line'],
  ['(?:make|put|turn|change|convert) (this|it|these|the selection|the selected text|them) (?:in(?:to)? |to )?(?:all )?(?:upper ?case|caps|capitals|capital letters)','upper'],
  ['(?:make|put|turn|change|convert) (this|it|these|the selection|the selected text|them) (?:in(?:to)? |to )?(?:all )?(?:lower ?case|small letters)','lower'],
  ['(?:make|put|turn|change|convert) (this|it|these|the selection|the selected text|them) (?:in(?:to)? |to )?title case','title'],
  ['(?:make|put|turn|change|convert) (this|it|these|the selection|the selected text|them) (?:in(?:to)? |to )?sentence case','sentence'],
  ['how many (?:words|lines|characters|letters)(?: and (?:words|lines))? (?:are|did i|have i) (?:in (the) selection|selected?)|count (the) (?:words|lines|characters) (?:in (?:the )?(?:selection|selected (?:text|lines))|i(?: have|\'ve)? selected)|count (the|my) selection','count'],
].map(([source,op])=>[new RegExp('^(?:'+source+')$'),op]);
function matchTidy(s){
  const text=s.replace(/ (?:for me|please)$/,'');
  for(const [re,op] of RULES){
    const m=re.exec(text);if(!m)continue;
    // "Sort this" with nothing selected may well be about Talby's last answer; "these lines" can only be the selection.
    const target=m.slice(1).find(Boolean)||'',soft=/^(?:this|it|them|my)$/.test(target)&&!/selec/.test(text)||/^(?:the )?$/.test(target)&&/\b(?:list|text|names|items)\b/.test(text);
    return {op,soft:soft&&!['upper','lower','title','sentence'].includes(op)};
  }
  return null;
}
const parseTidy=s=>{const m=matchTidy(s);return m&&{type:'click',name:'the selection',how:'select',edit:'tidy',put:m.op};};
const mayMeanChat=text=>matchTidy(String(text).toLowerCase().replace(/[’‘]/g,"'").replace(/[.!?]+$/,'').replace(/^(?:hey talby,? )?(?:please )?/,'').trim())?.soft===true;
const NUMBER=/^(\s*)\d{1,4}[.)]\s+/,BULLET=/^(\s*)[•◦▪‣●○*–-]\s+/;
const bare=l=>l.replace(NUMBER,'$1').replace(BULLET,'$1');
// The same words, tidied. The blank ends of a selection stay where they were.
function tidied(text,op){
  const [,lead,core,tail]=/^((?:[ \t]*\n)*)([\s\S]*?)(\s*)$/.exec(String(text).replace(/\r\n?/g,'\n')),lines=core.split('\n'),full=lines.filter(l=>l.trim());
  const numbered=full.length>1&&full.every(l=>NUMBER.test(l)),again=list=>{let n=0;return numbered?list.map(l=>l.trim()?l.replace(NUMBER,(_,a)=>`${a}${++n}. `):l):list;};
  let out;
  if(op==='sort'||op==='sort-down'){const c=new Intl.Collator(undefined,{sensitivity:'base',numeric:true}),list=[...full].sort((a,b)=>c.compare(bare(a).trim(),bare(b).trim()));out=again(op==='sort'?list:list.reverse()).join('\n');}
  else if(op==='reverse')out=again([...lines].reverse()).join('\n');
  else if(op==='bullets')out=lines.map(l=>l.trim()?bare(l).replace(/^(\s*)/,'$1• '):l).join('\n');
  else if(op==='numbers'){let n=0;out=lines.map(l=>l.trim()?bare(l).replace(/^(\s*)/,(_,a)=>`${a}${++n}. `):l).join('\n');}
  else if(op==='unlist')out=lines.map(bare).join('\n');
  else if(op==='no-blank')out=full.join('\n');
  else if(op==='dedupe'){const seen=new Set();out=again(lines.filter(l=>{const k=bare(l).trim();if(!k)return true;if(seen.has(k))return false;seen.add(k);return true;})).join('\n');}
  else if(op==='spaces')out=lines.map(l=>/^(\s*)/.exec(l)[0]+l.trim().replace(/[ \t\u00a0]{2,}/g,' ')).join('\n');
  else if(op==='join')out=core.split(/\n[ \t]*\n+/).map(p=>p.replace(/(\p{Ll}-)[ \t]*\n[ \t]*(?=\p{Ll})/gu,'$1').replace(/[ \t]*\n[ \t]*/g,' ')).join('\n\n');
  else out=transformText(op==='one-line'?'single-line':op,core);
  return lead+out+tail;
}
const refuse=message=>Object.assign(new Error(message),{notStarted:true}),many=(n,w)=>`${n.toLocaleString('en-US')} ${w}${n===1?'':'s'}`;
const TERMINAL=/^(?:WindowsTerminal|OpenConsole|conhost|cmd|powershell|pwsh|wsl|bash|ubuntu|putty|kitty|mintty|alacritty|wezterm-gui|Hyper|Tabby|ConEmu(?:64)?|Cmder)(?:\.exe)?$/i;
// deps: front()->window, selection(window)->text, paste(text,window,check)->check's answer, bridge.selectText for reading the result back
async function tidySelection(op,{front,selection,paste,bridge,talbyPid,label=app=>app,signal}){
  const window=await front(),app=label(window?.app)||'the app in front';
  if(!window||window.pid===talbyPid)throw refuse('Select the lines in your app first, then say it by voice.');
  if(TERMINAL.test(window.app||''))throw refuse('That’s a terminal, where pasted lines could run as commands, so I left it alone.');
  if(/^explorer(?:\.exe)?$/i.test(window.app||''))throw refuse('That’s File Explorer. Select the lines in a document first.');
  const text=await selection(window);signal?.throwIfAborted();
  if(!text.trim())throw refuse('Nothing is selected. Select the lines first, or point at them and say “select this paragraph”.');
  if(text.length>100000)throw refuse('That’s more than I tidy in one go (100,000 characters). Select a smaller part.');
  const before=text.split('\n').filter(l=>l.trim()),words=t=>(t.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)||[]).length;
  if(op==='count')return {message:`${many(words(text),'word')} and ${many(text.trim().length,'character')} in ${many(before.length,'line')} selected.`,kind:'window',evidence:{state:'unchanged',method:'uia-read'}};
  if(before.length<2&&['sort','sort-down','reverse','join','one-line'].includes(op))throw refuse('Only one line is selected. Select the lines you mean, then say it again.');
  const fresh=tidied(text,op);
  if(fresh===text)return {message:`${{sort:'Those lines are already in order',dedupe:'No line is there twice','no-blank':'There are no empty lines',spaces:'There are no extra spaces'}[op]||'It already looks that way'}, so I changed nothing.`,kind:'window',evidence:{state:'unchanged',method:'uia-read'}};
  // The app's own text says whether it landed; the new lines stay selected, so the next wish can follow.
  const rows=fresh.split('\n').map(l=>l.trim()).filter(Boolean),flat=t=>fold(String(t||'')).replace(/\s+/g,' ').trim(),key=l=>l.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,'').slice(0,80).replace(/\s\S*$/,m=>l.length>80?'':m);
  const landed=await paste(fresh,window,async()=>{
    if(!bridge?.selectText||!rows.length)return false;
    const a=key(rows[0]),b=key(rows.at(-1).slice(-80));if(!a||!b)return false;
    const r=await bridge.selectText({query:a,...(rows.length>1?{until:b,whole:true}:{}),handle:window.handle},{talbyPid,signal}).catch(()=>null);
    return r?.state==='selected'&&flat(fresh).includes(flat(r.selected))&&flat(r.selected).length>=flat(fresh).length*.9-4;
  });
  const gone=before.length-rows.length,n=many(rows.length,'line');
  const did={sort:`Sorted ${n}`,'sort-down':`Sorted ${n} from Z to A`,reverse:`Turned ${n} around`,bullets:`Made a bulleted list of ${n}`,numbers:`Numbered ${n}`,unlist:'Took the list marks away','no-blank':'Took the empty lines out',dedupe:`Took out ${many(gone,'repeated line')}`,spaces:'Took out the extra spaces',join:'Took out the line breaks','one-line':'Put it on one line',upper:'Put it in capitals',lower:'Put it in small letters',title:'Put it in title case',sentence:'Put it in sentence case'}[op];
  const plain=/^(?:winword|outlook|olk|onenote|powerpnt|wordpad)(?:\.exe)?$/i.test(window.app||'')?' Bold and links in those lines are now plain text.':'';
  return {message:`${did} in ${app}.${plain} Say “undo that” to put it back.`,kind:'window',edits:1,evidence:landed?{state:'verified',method:'uia-read-back'}:{state:'handoff',method:'send-input'}};
}
module.exports={parseTidy,mayMeanChat,tidied,tidySelection,OPS};
