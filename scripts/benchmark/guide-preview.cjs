'use strict';
// A self-contained, offline rehearsal using the shipping overlay and mic artwork.
const fs=require('node:fs'),path=require('node:path');
// Inline the same pure rendering functions so the file also works offline.
const guideSource=fs.readFileSync(require.resolve('../../src/core/control-guide.cjs'),'utf8');
const drawing=guideSource.slice(guideSource.indexOf('function escapeLabel'),guideSource.indexOf('function matches'));
if(!drawing.includes('function overlayHTML'))throw Error('Missing guide renderer');
const {position,glide}=require('../../src/core/dictation-cursor.cjs');
const mic=fs.readFileSync(path.resolve(__dirname,'../../src/ui/dictation-cursor.html'),'utf8');
const out=path.resolve(process.argv[2]||'guide-preview.html');
fs.writeFileSync(out,`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Talby · Practice note</title>
<style>
*{box-sizing:border-box}
body{margin:0;color:#153a30;background:#f6f7f4;font:16px/1.5 "Segoe UI",sans-serif}
header,nav{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
header{padding:18px 5%;border-bottom:1px solid #dfe6dd;background:white}
strong{margin-right:auto;font-size:19px}
button{color:#104633;background:#e4f3eb;border:0;border-radius:12px;padding:12px 20px;font:600 15px "Segoe UI",sans-serif;cursor:pointer}
button:hover{background:#d5ecde}button:active{scale:.97}button:focus-visible{outline:3px solid #007346;outline-offset:3px}
main{width:min(90%,720px);margin:14vh auto;min-height:110vh}
h1{font-size:clamp(34px,6vw,58px);letter-spacing:-.045em;line-height:1.1;margin:.3em 0}
p{color:#476259}small{color:#006345;font-weight:600}
iframe{position:fixed;pointer-events:none;border:0;inset:0;width:100%;height:100%}
#mic{width:74px;height:48px}
@media(prefers-reduced-motion:reduce){button:active{scale:1}}
</style>
<header><strong>Talby · Practice note</strong><button id="replay">Replay guide</button></header>
<main><small>SIMULATED DICTATION</small><h1>On the island</h1>
<p>Saturday, 9 am<br>Meet at the old harbour.</p>
<p id="status" role="status" style="min-height:4.5em">Choose Print, then Share. Move the pointer to try the microphone. No audio is recorded.</p>
<nav><button id="print">Print</button><button id="share">Share</button></nav></main>
<iframe id="guide" title="Guide" tabindex="-1" aria-hidden="true" sandbox></iframe>
<iframe id="mic" title="Microphone" tabindex="-1" aria-hidden="true"></iframe>
<script>
${drawing}
const position=${position.toString()},glide=${glide.toString()},width=74,height=48,gap=12;
const mic=document.querySelector('#mic'),guide=document.querySelector('#guide');
const calm=matchMedia('(prefers-reduced-motion:reduce)');
const targets=[document.querySelector('#print'),document.querySelector('#share')];
const note=document.querySelector('#status'),initial=note.textContent;
let index=0,handle=0;
function draw(redraw=false){
  const button=targets[index];
  if(!button){guide.hidden=true;return}
  const r=button.getBoundingClientRect();
  guide.hidden=r.top<0||r.bottom>innerHeight;
  if(!guide.hidden)guide.srcdoc=overlayHTML({x:0,y:0,width:innerWidth,height:innerHeight},[{name:button.textContent}],[r],{highlight:true,guide:{index,steps:['Print','Share']},redraw});
}
targets.forEach((button,i)=>button.onclick=()=>{
  if(i!==index)return;
  index++;note.textContent=index===1?'Next, choose Share.':'Practice complete. Nothing was printed or shared.';draw();
});
document.querySelector('#replay').onclick=()=>{index=0;note.textContent=initial;draw()};
let last,at=0,frame=0,point={x:innerWidth*.67,y:innerHeight*.47};
function move(now){
  const display={id:1,workArea:{x:0,y:0,width:innerWidth,height:innerHeight}};
  last=glide(last,point,display,now-at);at=now;
  mic.style.transform='translate('+last.x+'px,'+last.y+'px)';
  const end=position(point,display.workArea);
  frame=!calm.matches&&(end.x!==last.x||end.y!==last.y)?requestAnimationFrame(move):0;
}
mic.srcdoc=${JSON.stringify(mic)};
move(0);
onpointermove=e=>{if(!calm.matches){point={x:e.clientX,y:e.clientY};if(!frame)frame=requestAnimationFrame(move)}};
const trail=[0,0,0,0,0];
setInterval(()=>{
  if(calm.matches||document.hidden)return;
  const level=.45+.4*Math.sin(performance.now()/180);
  trail.pop();trail.unshift(level);
  mic.contentDocument.querySelectorAll('i').forEach((bar,i)=>bar.style.transform='scaleY('+(1+[2,4,5,4,2][i]*trail[i])+')');
},95);
onresize=onscroll=()=>{cancelAnimationFrame(handle);handle=requestAnimationFrame(()=>draw(true))};
draw();
</script></html>`);
