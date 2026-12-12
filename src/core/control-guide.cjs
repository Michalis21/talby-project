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
  const w=Math.min(246,area.width-16),h=step?.hints?88:step?66:46;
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
  const angle=Math.atan2(end[1]-start[1],end[0]-start[0])*180/Math.PI;
  const progress=step?'<small>Step '+(step.index+1)+' of '+step.steps.length+' · '+(step.index+1===step.steps.length?'Stop guide':'Next guide step')+'</small>':'';
  return `<svg width="100%" height="100%"><g stroke-linecap="round" stroke-linejoin="round" fill="none">
    <path d="M${start.join(' ')} L${end.join(' ')}" /><path transform="translate(${end.join(' ')}) rotate(${angle})" d="M-9 -7 L0 0 L-9 7"/></g></svg>
    <aside style="left:${x}px;top:${y}px;width:${w}px;height:${h}px">${progress}<strong dir="auto">${escapeLabel(label)}</strong>${step?.hints?'<small>'+escapeLabel(step.hints[step.index])+'</small>':''}</aside>`;
}
function overlayHTML(area,items,rects,{highlight=false,guide=null}={}){
  const boxes=rects.map(r=>clip(area,r));
  if(!boxes.some(Boolean))throw new Error('The control is outside the visible window. Scroll it into view and try again.');
  const marks=boxes.map((b,i)=>{
    if(!b)return '';
    const x=Math.max(0,Math.min(area.width-26,b.left)),y=Math.max(0,Math.min(area.height-24,b.top));
    const badge=guide&&items.length===1?'':`<b style="left:${x}px;top:${y}px">${i+1}</b>`;
    if(!highlight)return badge;
    return `<i style="left:${b.left}px;top:${b.top}px;width:${b.right-b.left}px;height:${b.bottom-b.top}px"></i>${badge}`;
  }).join('');
  const arrow=highlight&&items.length===1?callout(area,boxes[0],items[0].name||items[0].kind,guide):'';
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'">
  <style>
  *{box-sizing:border-box}body{margin:0;overflow:hidden;font:600 14px/20px "Segoe UI",sans-serif}
  b,i,svg,aside{position:absolute}i{border-radius:8px;outline:3px solid #095b47;box-shadow:0 0 0 5px white,inset 0 0 0 2px white}
  b,aside{background:#0d342c;color:white;border:2px solid white;box-shadow:0 4px 12px #112c2733}
  @media(prefers-reduced-transparency:no-preference) and (forced-colors:none){
    aside{background:linear-gradient(155deg,#204f43f7,#0d342cf5 65%);box-shadow:inset 0 1px #b1ffdb45,0 6px 16px #0a362d30}
  }
  b{min-width:24px;padding:0 4px;border-radius:12px;text-align:center;font-size:13px}
  aside{display:grid;align-content:center;padding:0 14px;border-radius:15px;animation:arrive 230ms cubic-bezier(.2,.8,.2,1)}
  small{color:#a7f0cd;font-size:12px}strong,small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  svg{inset:0;stroke:#095b47;stroke-width:4;filter:drop-shadow(0 1px 1px white)}
  @keyframes arrive{from{opacity:.5;transform:translateY(4px)}}
  @media(prefers-reduced-motion:reduce){aside{animation:none}}
  @media(forced-colors:active){i{outline-color:Highlight}aside,b{border-color:CanvasText}svg{stroke:Highlight}}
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
module.exports={matches,labels,sameWindow,aligned,stepFor,overlayHTML,tour,landmark};
