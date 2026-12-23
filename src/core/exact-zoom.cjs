// "Zoom to 150 percent" and "duplicate this tab": no single shortcut does either, so Talby says
// the two or three keys in order. Browsers zoom in fixed steps from 100 %, so reset then step
// lands on exactly the level asked for.
const UP=[110,125,150,175,200,250,300],DOWN=[90,80,75,67,50];
const ZOOM=/^(?:zoom(?: (?:the |this )?(?:page|window|screen|it))? (?:to|at)|set (?:the )?zoom(?: level)? (?:to|at)|make (?:the |this )page) (\d{2,3}) ?(?:%|per ?cent)$/;
const DUPLICATE=/^(?:duplicate|clone|copy) (?:this |the |my |current )?(?:browser )?tab$/;
function exactZoom(input){
  if(typeof input!=='string')return null;
  const s=input.trim().toLowerCase().replace(/[.!?]+$/,'').replace(/^(?:please |can you |could you )+/,'').replace(/ please$/,'').replace(/\s+/g,' ');
  if(DUPLICATE.test(s))return {text:'press alt d then press alt enter'};
  const m=ZOOM.exec(s);if(!m)return null;
  const level=Number(m[1]);
  if(level===100)return {text:'reset zoom'};
  const steps=level>100?UP:DOWN,at=steps.indexOf(level);
  if(at<0){
    const all=[...DOWN].reverse().concat(100,UP),above=all.find(v=>v>level),below=[...all].reverse().find(v=>v<level);
    return {message:`Browsers zoom in fixed steps. Say “zoom to ${[below,above].filter(Boolean).join(' percent” or “zoom to ')} percent”.`};
  }
  return {text:`reset zoom then zoom ${level>100?'in':'out'} ${at+1} times`};
}
module.exports={exactZoom};
