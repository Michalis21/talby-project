'use strict';
// "Where's my mouse?" (CAT-A392): rings close in on the pointer and follow it for a moment. They never take a click or the
// keyboard. Signature: with more than one screen, Talby also says which one it is on.
const ASK=/^(?:please )?(?:(?:where(?:'s| is| did| has)|find|show(?: me)?(?: where)?|locate|i (?:lost|can't find|cannot find|can't see)|i've lost|highlight|circle)) (?:the |my )?(?:mouse(?: (?:pointer|cursor))?|cursor|pointer)(?: is| go| gone)?(?: (?:now|again|please))*$/i;
function parseFindMouse(text){return typeof text==='string'&&text.length<=60&&ASK.test(text.trim().replace(/[.!?]+$/,'').replace(/’/g,"'"))?{type:'help',topic:'find-mouse'}:null;}
const SIZE=260,LASTS=3200;
const HTML=`<style>html,body{margin:0;height:100%;overflow:hidden}i{position:absolute;left:50%;top:50%;width:240px;height:240px;margin:-120px;box-sizing:border-box;border-radius:50%;border:3px solid #0b7a60;box-shadow:0 0 0 2px #ffffffd9,inset 0 0 0 2px #ffffffd9;opacity:0;animation:in 1s cubic-bezier(.2,.7,.2,1) 3}i+i{animation-delay:.18s}@keyframes in{0%{transform:scale(1);opacity:0}25%{opacity:1}80%{opacity:1}100%{transform:scale(.2);opacity:0}}@media(prefers-reduced-motion:reduce){i{animation:none;opacity:1;transform:scale(.35)}i+i{display:none}}</style><i></i><i></i>`;
// displays: Electron's list, at: the pointer. "the left screen" when they stand side by side, "the top screen" when stacked.
function whichScreen(at,displays){
  if(!Array.isArray(displays)||displays.length<2)return '';
  const on=displays.find(({bounds:b})=>at.x>=b.x&&at.x<b.x+b.width&&at.y>=b.y&&at.y<b.y+b.height);if(!on)return '';
  const axis=new Set(displays.map(d=>d.bounds.x)).size===displays.length?'x':new Set(displays.map(d=>d.bounds.y)).size===displays.length?'y':null;if(!axis)return '';
  const order=[...displays].sort((a,b)=>a.bounds[axis]-b.bounds[axis]).indexOf(on),names=axis==='x'?['left','right']:['top','bottom'];
  return order===0?names[0]:order===displays.length-1?names[1]:'middle';
}
const mouseMessage=(at,displays)=>{const where=whichScreen(at,displays);return where?`It’s on your ${where} screen. Look for the rings.`:'There it is. Look for the rings.';};
module.exports={parseFindMouse,whichScreen,mouseMessage,HTML,SIZE,LASTS};
