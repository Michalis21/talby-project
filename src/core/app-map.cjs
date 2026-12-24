'use strict';
// App maps (CAT-A519): Talby remembers what a control sits inside, so “click X” also works while X is tucked away: it opens
// the menu or panel first, then clicks. Learned from presses that worked (yours by voice, a cloud task, a replay, shown once),
// kept on this PC, and no AI is asked. Only names of controls are kept, and only openers that just show more are pressed.
const {fold}=require('./screen-memory.cjs');
const {riskyName}=require('./risky-click.cjs');
const MAX=500,DEPTH=3,FRESH=20000;
// Pressing these only shows more. Menu-bar words count only where Windows says it is a menu or a tab.
const ANY=/^(?:(?:main )?menu|more(?: options| actions)?|see more|settings|settings and more|preferences|options|tools|advanced)$/;
const BAR=/^(?:file|edit|view|insert|format|help|window|design|layout|page layout|review|data|formulas|general)$/;
const word=name=>fold(name).replace(/(?:\.{3}|…)$/,'').trim();
const opens=c=>Boolean(c?.name)&&(ANY.test(word(c.name))||BAR.test(word(c.name))&&/^(?:MenuItem|TabItem)$/.test(c.kind||''))&&!riskyName(c.name);
const good=v=>typeof v==='string'&&v.trim().length>0&&v.length<=80&&!/[\x00-\x1f\x7f]/.test(v);
const clean=list=>(Array.isArray(list)?list:[]).filter(e=>e&&good(e.app)&&good(e.from)&&good(e.to)).slice(-MAX);
const same=(e,app,to)=>fold(e.app)===fold(app)&&word(e.to)===word(to);

// Presses in the order they worked, each {name,kind}; what followed an opener is inside it.
function note(list,app,presses){
  let out=clean(list);
  for(let i=1;i<presses.length;i++){
    const from=presses[i-1],to=presses[i];
    if(!good(app)||!opens(from)||!good(to?.name)||word(from.name)===word(to.name))continue;
    out=[...out.filter(e=>!same(e,app,to.name)),{app,from:from.name,to:to.name,fromKind:from.kind||'',toKind:to.kind||''}];
  }
  return out.slice(-MAX);
}
// What to open, outermost first, to reach a control; empty when nothing is known.
function route(list,app,name){
  const all=clean(list),path=[],seen=new Set([word(name)]);let want=name;
  while(path.length<DEPTH){
    const edge=all.find(e=>same(e,app,want));if(!edge||seen.has(word(edge.from)))break;
    path.unshift(edge.from);seen.add(word(edge.from));want=edge.from;
  }
  return path;
}
const knows=(list,name)=>clean(list).some(e=>word(e.to)===word(name));
const forget=(list,app,name)=>clean(list).filter(e=>!same(e,app,name));
// Presses one after another by hand or by voice are linked only while they are close in time.
function trail({now=Date.now}={}){
  let last=null;
  return {press(list,app,control){const at=now(),linked=last&&last.app===app&&at-last.at<=FRESH?note(list,app,[last.control,control]):clean(list);last={app,control,at};return linked;}};
}
// For the planner: where the things named in the request are kept, a line each.
function hints(list,app,goal){
  const said=` ${fold(goal)} `;
  return clean(list).filter(e=>fold(e.app)===fold(app)&&word(e.to).length>2&&said.includes(` ${word(e.to)} `)).slice(-3).map(e=>`“${e.to}” is inside “${e.from}”.`);
}
module.exports={opens,note,route,knows,forget,trail,hints,clean,MAX,FRESH};
