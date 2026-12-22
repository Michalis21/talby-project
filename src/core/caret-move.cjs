'use strict';
// "Go to the end of the line", "select the last three words", "go down two lines", "delete to the end of the line" (CAT-A605).
// Plain keyboard moves that every Windows text box understands, so they are instant and need no picture. The text cursor moves, never the mouse.
const N={a:1,an:1,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,'a couple of':2,'a few':3};
const COUNT='(?:(\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|a couple of|a few) )?';
const count=w=>w===undefined?1:N[w]||Number(w);
const press=(combo,repeat=1)=>({type:'keys',combo,repeat});
// Which key goes one unit forward or back.
const STEP={word:['ctrl+left','ctrl+right'],character:['left','right'],letter:['left','right'],line:['up','down'],paragraph:['ctrl+up','ctrl+down']};
const EDGE={line:['home','end'],document:['ctrl+home','ctrl+end'],page:['ctrl+home','ctrl+end'],text:['ctrl+home','ctrl+end'],file:['ctrl+home','ctrl+end']};
const shifted=combo=>combo.startsWith('ctrl+')?'ctrl+shift+'+combo.slice(5):'shift+'+combo;
const GO='(?:go|jump|move|skip|open|switch to|move (?:the|my) cursor|put (?:the|my) cursor|take me)';
function parseCaretMove(s){
  let m,n;
  // "Go to" may arrive here as "open".
  if((m=s.match(new RegExp(`^${GO}(?: to| at| back to)? (?:the )?(?:very )?(start|beginning|end) of (?:the|this|my) (line|document|text|file)$`))))return press(EDGE[m[2]][m[1]==='end'?1:0]);
  if((m=s.match(/^select (?:(?:everything|all|from here) )?(?:up )?to the (start|beginning|end) of (?:the|this|my) (line|document|page|text|file)$/)))return press(shifted(EDGE[m[2]][m[1]==='end'?1:0]));
  if((m=s.match(/^(?:delete|erase|remove) (?:(?:everything|all|from here) )?(?:up )?to the (start|beginning|end) of (?:the|this|my) line$/)))return {type:'plan',steps:[press(m[1]==='end'?'shift+end':'shift+home'),press('delete')]};
  if((m=s.match(new RegExp(`^${GO} (back|forward|up|down|left|right) ${COUNT}(word|character|letter|line|paragraph)s?$`)))&&(n=count(m[2]))&&n<=20){
    const line=m[3]==='line',vertical=/^(?:up|down)$/.test(m[1]);if((line&&/^(?:left|right)$/.test(m[1]))||(vertical&&/^(?:word|character|letter)$/.test(m[3])))return null;
    return press(STEP[m[3]][/^(?:back|up|left)$/.test(m[1])?0:1],n);
  }
  if((m=s.match(new RegExp(`^${GO}(?: to)? the (next|previous) (word|line|paragraph)$`)))||(m=s.match(/^(next|previous) (word|line|paragraph)$/)))return press(STEP[m[2]][m[1]==='next'?1:0]);
  if((m=s.match(new RegExp(`^select the (last|previous|next) ${COUNT}(word|character|letter|line|paragraph)s?$`)))&&(n=count(m[2]))&&n<=20)return press(shifted(STEP[m[3]][m[1]==='next'?1:0]),n);
  if((m=s.match(new RegExp(`^(?:delete|erase|remove) the (last|previous|next) ${COUNT}(word|character|letter)s$`)))&&(n=count(m[2]))&&n<=20)return press((m[3]==='word'?'ctrl+':'')+(m[1]==='next'?'delete':'backspace'),n);
  return null;
}
module.exports={parseCaretMove};
