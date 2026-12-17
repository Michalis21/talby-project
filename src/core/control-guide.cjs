'use strict';
// A guide holds only the requested labels and a window identity, never an action plan.
function labels(query){
  const steps=typeof query==='string'?query.split(/\s+to\s+/i).map(s=>s.trim()):[];
  if(steps.length<2||steps.length>5||query.length>80||steps.some(s=>!s||/[\x00-\x1f<>]/.test(s)))
    throw new Error('Try “Guide me from File to Export”. Use two to five control names.');
  return steps;
}
function sameWindow(a,b){
  return !!a&&!!b&&!b.minimized&&['handle','pid','started','className'].every(key=>a[key]===b[key]);
}
function aligned(a,b){
  return sameWindow(a,b)&&['x','y','width','height'].every(k=>a.bounds[k]===b.bounds[k]);
}
function stepFor(intent,previous){
  if(intent.op==='guide')return {steps:labels(intent.query),index:0};
  if(!previous)throw new Error('Start a guide first. Try “Guide me from File to Export”.');
  const index=previous.index+(intent.op==='advance'?1:-1);
  if(index<0)throw new Error('You’re already at the first step.');
  return index>=previous.steps.length?null:{...previous,index};
}
function escapeLabel(s){
  return String(s).replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,' ').slice(0,64)
    .replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
}
// All input rectangles have already been converted from physical pixels into screen DIPs.
function clip(area,r){
  const left=Math.max(0,Math.round(r.x-area.x)),top=Math.max(0,Math.round(r.y-area.y));
  const right=Math.min(area.width,Math.round(r.x+r.width-area.x)),bottom=Math.min(area.height,Math.round(r.y+r.height-area.y));
  return right>left&&bottom>top?{left,top,right,bottom}:null;
}
function callout(area,box,label,step){
  const cx=(box.left+box.right)/2,cy=(box.top+box.bottom)/2;
  const w=Math.min(step?254:Math.max(136,76+String(label).length*9),area.width-16),h=step?.hints?88:step?66:46;
  if(w<126)return '';
  const clamp=(n,max)=>Math.max(8,Math.min(n,max-8));
  let x=clamp(cx-w/2,area.width-w),y=clamp(cy-h/2,area.height-h);
  let start,end;
  if(area.height-box.bottom>=h+50){
    y=box.bottom+40;start=[x+w/2,y];end=[cx,box.bottom+8];
  }else if(box.top>=h+50){
    y=box.top-h-40;start=[x+w/2,y+h];end=[cx,box.top-8];
  }else if(area.width-box.right>=w+50&&area.height>=h+16){
    x=box.right+40;start=[x,y+h/2];end=[box.right+8,cy];
  }else if(box.left>=w+50&&area.height>=h+16){
    x=box.left-w-40;start=[x+w,y+h/2];end=[box.left-8,cy];
  }else return '';
  const [sx,sy]=start,[ex,ey]=end;
  const dx=ex-sx,dy=ey-sy;
  const bend=Math.min(.36,24/Math.hypot(dx,dy));
  const mx=(sx+ex)/2-dy*bend,my=(sy+ey)/2+dx*bend;
  const vertical=ex===cx;
  const tx=vertical?ex:ex-Math.sign(dx)*13,ty=vertical?ey-Math.sign(dy)*13:ey;
  const angle=(Math.atan2(ey-ty,ex-tx)*180/Math.PI+360)%360;
  const progress=step?'<small>Step '+(step.index+1)+' of '+step.steps.length+' · '+(step.index+1===step.steps.length?'Stop guide':'Next guide step')+'</small>':'';
  return `<svg width="100%" height="100%"><g stroke-linecap="round" stroke-linejoin="round" fill="none">
    <path class="ink" pathLength="1" d="M${sx} ${sy} C${mx} ${my} ${tx} ${ty} ${ex} ${ey}" />
    <path class="tip" transform="translate(${ex} ${ey}) rotate(${angle})" d="M-9 -6 L0 0 L-9 6"/></g></svg>
    <aside style="left:${x}px;top:${y}px;width:${w}px;height:${h}px">${progress||'<b>1</b>'}<strong dir="auto">${escapeLabel(label)}</strong>${step?.hints?'<small>'+escapeLabel(step.hints[step.index])+'</small>':''}</aside>`;
}
function inkLoop(x,y,w,h){
  const r=Math.min(17,w/2,h/2),right=x+w,bottom=y+h;
  const mid=x+w*.54,flex=Math.min(2,w/35,h/18);
  return [
    'M',mid,y,'Q',x+w*.74,y+flex,right-r,y,
    'Q',right,y,right,y+r,'Q',right-flex,y+h*.63,right,bottom-r,
    'Q',right,bottom,right-r,bottom,'Q',mid,bottom-flex,x+r,bottom,
    'Q',x,bottom,x,bottom-r,'Q',x+flex,y+h*.36,x,y+r,
    'Q',x,y,x+r,y,'Q',x+w*.32,y+flex,mid,y
  ].join(' ');
}
// Guide pace (CAT-A270): “Show me slower” stretches every highlight animation, “faster” shortens it; never touches reduced motion.
const SPEEDS={slow:2.2,normal:1,fast:.55};
const speedFactor=v=>SPEEDS[v]||1;
function parseGuideSpeed(text){
  const t=String(text||'').toLowerCase().replace(/[’‘]/g,"'").replace(/[.!]+$/,'').replace(/^(?:hey |ok )?(?:talby|tolby)[,!]?\s*/,'').trim();
  let m=t.match(/^(?:show|guide|point|walk)(?: me| me through| it| things)? (slower|slowly|more slowly|faster|quicker|quickly|at (?:a )?normal (?:speed|pace))$/)||t.match(/^(?:slow down|speed up) (?:the )?(?:guide|highlights?|pointer)$/);
  if(!m)return null;
  const w=m[1]||(t.startsWith('slow')?'slow':'fast');
  return {type:'help',topic:'guide-speed',speed:/slow/.test(w)?'slow':/fast|quick|speed/.test(w)?'fast':'normal'};
}
function overlayHTML(area,items,rects,{highlight=false,guide=null,settings={},redraw=false}={}){
  const ms=base=>Math.round(base*speedFactor(settings.guideSpeed));
  const boxes=rects.map(r=>clip(area,r));
  if(!boxes.some(Boolean))throw new Error('The control is outside the visible window. Scroll it into view and try again.');
  const arrow=highlight&&items.length===1?callout(area,boxes[0],items[0].name||items[0].kind,guide):'';
  const marks=boxes.map((b,i)=>{
    if(!b)return '';
    const x=Math.max(0,Math.min(area.width-26,b.left)),y=Math.max(0,Math.min(area.height-24,b.top));
    const badge=arrow||guide&&items.length===1?'':`<b style="left:${x}px;top:${y}px">${i+1}</b>`;
    if(!highlight)return badge;
    const left=Math.max(3,b.left-5),top=Math.max(3,b.top-5);
    const width=Math.max(1,Math.min(area.width-3,b.right+5)-left);
    const height=Math.max(1,Math.min(area.height-3,b.bottom+5)-top);
    const shape=items.length===1&&width>36&&height>20
      ?`path d="${inkLoop(left,top,width,height)}"`
      :`rect x="${left}" y="${top}" width="${width}" height="${height}" rx="${Math.min(16,height/2)}"`;
    return `<svg width="100%" height="100%" fill="none"><${shape} class="edge" pathLength="1"/><${shape} class="trace" pathLength="1"/></svg>${badge}`;
  }).join('');
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'">
  <style>
  *{box-sizing:border-box}body{margin:0;overflow:hidden;font:600 14px/20px "Segoe UI",sans-serif}
  b,svg,aside{position:absolute}body{pointer-events:none}
  b,aside{background:#0d342c;color:white;border:2px solid white;box-shadow:0 4px 12px #112c2733}
  @media(prefers-reduced-transparency:no-preference) and (forced-colors:none){
    ${settings.surfaces==='opaque'||settings.contrast==='strong'?'':`aside{background:radial-gradient(ellipse at 10% 110%,#0d86587a,transparent 70%),linear-gradient(155deg,#15493eee,#052b26f5 65%);box-shadow:inset 0 1px #b1ffdb45,0 6px 16px #0a362d30}`}
  }
  b{min-width:24px;padding:0 4px;border-radius:12px;text-align:center;font-size:13px}
  aside{display:grid;align-content:center;padding:0 14px;border-radius:17px}
  aside:has(b){padding-left:46px;border-radius:24px}
  aside b{left:10px;top:9px;background:#a6f7ce;color:#063b2b;border-color:transparent;box-shadow:none}
  small{color:#a7f0cd;font-size:12px}strong,small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  svg{inset:0;stroke:#007454;stroke-width:3;stroke-linecap:round}
  .edge{stroke:white;stroke-width:6}
  g{filter:drop-shadow(0 1px 1px white) drop-shadow(0 -1px 1px white)}
  @keyframes draw{from{stroke-dashoffset:1}}
  @keyframes arrive{from{opacity:.25;transform:translateY(3px)}}
  @keyframes reveal{from{opacity:0}}
  @media(prefers-reduced-motion:no-preference) and (forced-colors:none){
    ${redraw||settings.reduceMotion?'':`
    .trace,.edge,.ink{stroke-dasharray:1;animation:draw ${ms(310)}ms cubic-bezier(.22,.6,.35,1) both}
    .ink{animation-duration:${ms(190)}ms}.tip{animation:reveal ${ms(90)}ms ${ms(110)}ms both}
    .trace,.edge{animation-delay:${ms(85)}ms;animation-duration:${ms(365)}ms}
    aside{animation:arrive ${ms(210)}ms cubic-bezier(.2,.8,.2,1)}`}
  }
  @media(forced-colors:active){aside,b,aside b{border-color:CanvasText}svg{stroke:Highlight}.edge{stroke:Canvas}g{filter:none}}
  </style>${marks}${arrow}`;
}
function matches(items,label){
  const fold=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').trim().toLowerCase().replace(/&/g,'').replace(/(?:\.{3}|…)$/,'');
  const exact=items.filter(item=>fold(item.name)===fold(label));
  if(exact.length)return exact.slice(0,3);
  // Keep "as", "in", "out" and other distinguishing words together on one
  // control. A partial match is misleading when the action has an object.
  const words=s=>fold(s).match(/[\p{L}\p{N}]+/gu)||[];
  const wanted=words(label).filter(w=>!['the','a','an','this','my','please','to'].includes(w));
  if(!wanted.length)return [];
  const candidates=wanted.length===1?items:items.filter(item=>{
    const available=new Set(words(item.name));
    return wanted.every(word=>available.has(word));
  });
  return require('./key-press.cjs').rankControls(candidates,label,3);
}
// "The button next to Search": the control closest to the named one, in a direction (default: right, then left).
// Only highlights; it never clicks. dir: right|left|above|below|next.
function neighbor(items,label,dir='next'){
  const anchor=matches(items,label)[0];if(!anchor?.bounds)return null;
  const c=b=>({x:b.x+b.width/2,y:b.y+b.height/2}),a=c(anchor.bounds);
  const ok={right:(dx,dy,b)=>dx>0&&Math.abs(dy)<b.height,left:(dx,dy,b)=>dx<0&&Math.abs(dy)<b.height,
    above:(dx,dy,b)=>dy<0&&Math.abs(dx)<b.width,below:(dx,dy,b)=>dy>0&&Math.abs(dx)<b.width};
  const pick=d=>items.filter(i=>i!==anchor&&i.bounds&&ok[d](c(i.bounds).x-a.x,c(i.bounds).y-a.y,anchor.bounds))
    .sort((p,q)=>Math.hypot(c(p.bounds).x-a.x,c(p.bounds).y-a.y)-Math.hypot(c(q.bounds).x-a.x,c(q.bounds).y-a.y))[0];
  return dir==='next'?(pick('right')||pick('left')||pick('below')):pick(dir)||null;
}
// A small vocabulary avoids treating arbitrary document names or messages as UI instructions.
const landmarks=[
  ['File','Open the file menu.'],['Edit','Find editing commands.'],['View','Change how the window looks.'],
  ['Home','Go to the main view.'],['Insert','Add content.'],['Format','Change formatting.'],
  ['Search','Look for something in this app.'],['Find','Find text in this view.'],
  ['Settings','Change app preferences.'],['Preferences','Change app preferences.'],
  ['Help','Find help for this app.'],['Αρχείο','Άνοιξε το μενού αρχείων.'],
  ['Επεξεργασία','Βρες εργαλεία επεξεργασίας.'],['Προβολή','Άλλαξε την προβολή.'],
  ['Αναζήτηση','Αναζήτησε στην εφαρμογή.'],['Ρυθμίσεις','Άλλαξε τις ρυθμίσεις.'],['Βοήθεια','Βρες βοήθεια.']
];
function landmark(items,name){
  const wanted=name.toLowerCase();
  const picks=items.filter(item=>['MenuItem','Button','TabItem','SplitButton','Edit'].includes(item.kind)&&
    String(item.name).replace(/&/g,'').trim().toLowerCase()===wanted);
  return picks.length===1?picks[0]:null;
}
function tour(items){
  const found=landmarks.filter(([label])=>landmark(items,label)).slice(0,5);
  return found.length?{steps:found.map(([label])=>label),hints:found.map(([,hint])=>hint),index:0}:null;
}
module.exports={neighbor,parseGuideSpeed,speedFactor,matches,labels,sameWindow,aligned,stepFor,overlayHTML,tour,landmark};
