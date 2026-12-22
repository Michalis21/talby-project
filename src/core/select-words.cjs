'use strict';
// "Select this paragraph", "select from budget to deadline", "select the words net total" (CAT-A371): no dragging, no steady hand.
// The words are found in a picture of the window read on this PC. Talby then clicks before the first word and Shift-clicks after the
// last: unlike a drag, that can never pick something up and drop it elsewhere. Where the app tells Windows what is selected, it is read back.
const {findWords,fold}=require('./click-by-sight.cjs'),{wordsAt}=require('./point-words.cjs');
const HERE=/^(?:here|this word|the (?:mouse|pointer|cursor)|my (?:mouse|pointer|cursor)|where (?:i'm|i am|im) pointing)$/;
function parseSelectWords(s){
  let m;
  if((m=s.match(/^select (?:this|that|the) (line|sentence|paragraph)$/)))return {type:'click',name:'the pointer',at:'pointer',how:'select',unit:m[1]};
  if((m=s.match(/^select (?:(?:everything|all|the text|the words|text) )?from (?:the words? )?(.{1,60}?) (?:up to|to|until|till|through) (?:the words? )?(.{1,60})$/))){
    if(/\b(?:drop-?down|menu|list)$/.test(m[2])||HERE.test(m[1])&&HERE.test(m[2]))return null;
    if(HERE.test(m[1]))return {type:'click',name:'the pointer',at:'pointer',how:'select',until:m[2]};
    return {type:'click',name:m[1],how:'select',until:HERE.test(m[2])?'the pointer':m[2],...(HERE.test(m[2])?{at:'pointer'}:{})};
  }
  if((m=s.match(/^select the (?:words?|text|phrase) (.{1,60})$/)))return {type:'click',name:m[1],how:'select'};
  return null;
}
// "Select this sentence and make it bold", "copy from budget to total": one sentence, two steps, and "it" is the selected text.
const THEN={copy:'ctrl+c',cut:'ctrl+x',bold:'ctrl+b',italic:'ctrl+i',underline:'ctrl+u'};
function parseSelectThen(text){
  const s=String(text||'').toLowerCase().replace(/[’‘]/g,"'").replace(/[.!?]+$/,'').replace(/\s+/g,' ').trim().replace(/^(?:(?:hey |ok |okay )?talby[,!]? )?(?:please |can you |could you )?/,'').replace(/ please$/,'');
  const plan=(step,key)=>step&&step.how==='select'?{type:'plan',steps:[step,{type:'keys',combo:THEN[key],repeat:1}]}:null;
  let m=s.match(/^(select .+?),? (?:and then|and|then) (?:(copy|cut|bold|underline) (?:it|that|this|them)|(?:make|put) (?:it|that|this|them) (?:in )?(bold|italics?|underlined?))$/);
  if(m)return plan(parseSelectWords(m[1]),m[2]||m[3].replace(/^italics$/,'italic').replace(/^underlined$/,'underline'));
  if((m=s.match(/^copy (?:(?:everything|the text|the words|text) )?(from .+)$/))&&!/\b(?:downloads|documents|desktop|pictures|music|videos|folder|drive|usb)\b/.test(m[1]))return plan(parseSelectWords('select '+m[1]),'copy');
  if((m=s.match(/^make (this (?:line|sentence|paragraph)) (bold|italic|underlined)$|^(bold|underline) (this (?:line|sentence|paragraph))$/)))return plan(parseSelectWords('select '+(m[1]||m[4])),(m[2]||m[3]).replace(/^underlined$/,'underline'));
  return null;
}
const after=(b,a)=>b.y>a.y+a.height*.6||Math.abs(b.y-a.y)<=a.height*.6&&b.x>=a.x;
// Where to press: {text,first,last} (boxes in picture pixels), or {missing}.
function spanOf(lines,intent,point){
  if(intent.unit){const hit=wordsAt(lines,point,intent.unit);return hit?{text:hit.text,first:hit.first,last:hit.last}:{missing:'pointer'};}
  const mouse=intent.at?wordsAt(lines,point,'word'):null;if(intent.at&&!mouse)return {missing:'pointer'};
  const boxes=words=>findWords(lines,words).map(x=>x.box).sort((a,b)=>a.y-b.y||a.x-b.x),pointed=mouse&&[mouse.box];
  const starts=intent.name==='the pointer'?pointed:boxes(intent.name);if(!starts.length)return {missing:intent.name};
  if(!intent.until)return {text:intent.name,first:starts[0],last:starts[0],count:starts.length};
  const ends=intent.until==='the pointer'?pointed:boxes(intent.until);if(!ends.length)return {missing:intent.until};
  // The first pair that reads in order: the start nearest above its end, so "from total" means the total just before.
  for(const end of ends){const start=starts.filter(a=>after(end,a)).at(-1);if(start)return {first:start,last:end};}
  return {order:true};
}
const refuse=message=>Object.assign(new Error(message),{notStarted:true});
// deps: bridge (foregroundWindow, selectBetween), read(window)->{width,height,lines}, point (screen pixels), blocked(window)
async function selectWords(intent,{bridge,read,point,blocked,talbyPid,label=app=>app,signal}){
  const window=await bridge.foregroundWindow({signal}),b=window.bounds,app=label(window.app)||'the app in front';
  if(window.pid===talbyPid)throw refuse('Click into the text you mean first, then say it by voice.');
  if(/^explorer(?:\.exe)?$/i.test(window.app||''))throw refuse('That’s File Explorer, where this would pick files, not text. Open the document first.');
  if(blocked(window))throw refuse('That window looks private (a password manager, bank or private window), so I did not look at it.');
  if(intent.at&&(point.x<b.x||point.y<b.y||point.x>=b.x+b.width||point.y>=b.y+b.height))throw refuse(`The mouse isn’t over ${app}, the window in front. Point at the words, then say it again.`);
  const view=await read(window);signal?.throwIfAborted();
  const sx=b.width/view.width,sy=b.height/view.height,span=spanOf(view.lines,intent,{x:(point.x-b.x)/sx,y:(point.y-b.y)/sy});
  if(span.missing==='pointer')throw refuse('I don’t see any words under the mouse. Point at the text, then say it again.');
  if(span.missing)throw refuse(`I don’t see “${span.missing}” in ${app}. Both ends need to be on the screen.`);
  if(span.order)throw refuse(`“${intent.until}” comes before “${intent.name}” here. Say them the other way round.`);
  const {first,last}=span,at=(x,y)=>({x:Math.round(b.x+x*sx),y:Math.round(b.y+y*sy)});
  const from=at(first.x+1,first.y+first.height/2),to=at(last.x+last.width-1,last.y+last.height/2);
  const done=await bridge.selectBetween({...from,toX:to.x,toY:to.y,handle:window.handle},{talbyPid,signal});
  if(done.selected==='')throw new Error(`I clicked in ${app}, but it didn’t select the text. Some apps don’t allow it.`);
  const got=typeof done.selected==='string'?done.selected.replace(/\s+/g,' ').trim():null,words=got??span.text??'';
  // The app's own answer counts only if it is the text that was meant: the same first and last words.
  const ends=t=>fold(t).split(' ').filter(Boolean),g=ends(got||''),want=span.text?ends(span.text):[...ends(intent.name==='the pointer'?g[0]||'':intent.name),...ends(intent.until==='the pointer'?g.at(-1)||'':intent.until)];
  const verified=!!g.length&&g[0]===want[0]&&g.at(-1)===want.at(-1),short=words.length>120?words.slice(0,70).trim()+' … '+words.slice(-40).trim():words;
  const what=intent.unit?`the ${intent.unit}`:intent.until?'the text':'the words';
  const more=span.count>1?` It appears ${span.count} times; this is the first.`:'';
  return {message:`Selected ${what}${short?`: “${short}”`:` in ${app}`}.${more} Say “copy it” or “make it bold”.`,kind:'window',evidence:verified?{state:'verified',method:'uia-read-back'}:{state:'handoff',method:'send-input'}};
}
module.exports={parseSelectWords,parseSelectThen,spanOf,selectWords};
