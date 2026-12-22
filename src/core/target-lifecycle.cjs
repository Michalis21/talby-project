'use strict';
// Target highlight lifecycle (CAT-A312; engine brief A04 / scenario D).
// A highlighted or clickable target is a *reference with a lifespan*, not a coordinate. It names the window it lives in,
// records physical AND logical bounds with the scale used, and is judged against every fresh observation:
// still valid, moved (follow it), or invalidated with a reason. Nothing that is invalidated can be clicked again;
// the target has to be found again from a fresh request.
// Signature: Talby tells you in plain words why it let go of a highlight ("You switched to Notepad, so I let go of it").
// Pure: no OS calls; the caller feeds observations. Physical pixels are what the OS reports; logical = physical / scale.
const int=v=>Number.isFinite(v)?Math.round(v):0;
const rect=r=>r&&['x','y','width','height'].every(k=>Number.isFinite(r[k]))&&r.width>0&&r.height>0?{x:int(r.x),y:int(r.y),width:int(r.width),height:int(r.height)}:null;
const SCALES=new Set([1,1.25,1.5,1.75,2,2.25,2.5,3]);
const scaleOf=s=>SCALES.has(s)?s:(Number.isFinite(s)&&s>=1&&s<=4?s:1);
const toLogical=(r,scale)=>({x:r.x/scale,y:r.y/scale,width:r.width/scale,height:r.height/scale});
const toPhysical=(r,scale)=>({x:Math.round(r.x*scale),y:Math.round(r.y*scale),width:Math.round(r.width*scale),height:Math.round(r.height*scale)});
function intersect(a,b){const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y),r=Math.min(a.x+a.width,b.x+b.width),t=Math.min(a.y+a.height,b.y+b.height);return r>x&&t>y?{x,y,width:r-x,height:t-y}:null;}
const area=r=>r?r.width*r.height:0;
const winKey=w=>w&&w.handle&&w.pid&&w.started?[w.handle,w.pid,w.started].join('|'):'';
// Create a target reference. `display` = {id, bounds (physical), scale}. Negative coordinates (monitors left of / above the primary) are fine.
function createTarget({id,window,name='',role='',bounds,display,confidence=1,now=Date.now,ttlMs=60000,generation=0,origin=null,zoom=1}){
  const physical=rect(bounds),disp=display&&rect(display.bounds)?{id:String(display.id??''),bounds:rect(display.bounds),scale:scaleOf(display.scale)}:null;
  if(!id||!winKey(window)||!physical||!disp)return null;
  const visible=intersect(physical,disp.bounds);
  return {id:String(id),window:{key:winKey(window),title:String(window.title||'').slice(0,80),app:String(window.app||'').slice(0,60)},
    name:String(name).slice(0,80),role:String(role).slice(0,30),origin:origin?String(origin).slice(0,120):null,zoom,
    display:disp,physical,logical:toLogical(physical,disp.scale),
    clipped:!visible||area(visible)<area(physical),visible:visible||null,
    confidence:Math.max(0,Math.min(1,+confidence||0)),createdAt:now(),expiresAt:now()+ttlMs,generation,state:'valid',reason:null};
}
const SAY={
  'window-closed':'that window closed',
  'process-changed':'the app was restarted',
  'focus-lost':a=>`you switched to ${a||'another window'}`,
  'minimized':'the window was minimized',
  'display-changed':'your screen layout changed',
  'scale-changed':'the display scaling changed',
  'resized':'the window changed size',
  'moved':'the window moved',
  'navigated':'the page changed',
  'zoomed':'the page zoom changed',
  'scrolled':'the page scrolled',
  'permission-revoked':'window access was turned off',
  'expired':'it was a while ago',
  'superseded':'you asked for something new',
  'offscreen':'it moved off the screen',
  'lost':'I could not find it again',
};
// `what` is the thing on screen that went away: one highlight, or the set of numbers. Each has its own next step.
const AGAIN={highlight:'Ask again and I’ll find it from where you are now.',numbers:'Say “show numbers” to see them again.'};
const explain=(reason,detail,what='highlight')=>{const s=SAY[reason],again=AGAIN[what]||AGAIN.highlight;if(!s)return `I let go of the ${what}. ${again}`;return `I let go of the ${what} because ${typeof s==='function'?s(detail):s}. ${again}`;};
// Compare the window a target was found in with the window in front now. null = same window, same place.
function windowReason(target,front){
  if(!target||!front)return {reason:'lost'};
  if(target.handle!==front.handle)return {reason:'focus-lost',detail:front.app||front.title||''};
  if(target.pid!==front.pid||target.started!==front.started||target.className!==front.className)return {reason:'process-changed'};
  if(front.minimized)return {reason:'minimized'};
  const a=target.bounds,b=front.bounds;
  if(!a||!b)return {reason:'lost'};
  if(a.width!==b.width||a.height!==b.height)return {reason:'resized'};
  return a.x!==b.x||a.y!==b.y?{reason:'moved'}:null;
}
// Judge a target against one observation:
//  {window:{handle,pid,started,title,app,minimized}|null, foreground:{key,title,app}, display:{id,bounds,scale}|null, bounds (physical, of the control now)|null,
//   permission:true|false, generation, now, origin, zoom, scroll:{x,y}}
// Returns {verdict:'keep'|'follow'|'invalidate', target (updated, never mutated in place), reason?, say?}
function judge(target,obs={}){
  const t={...target};const done=(verdict,reason,detail)=>{if(verdict==='invalidate'){t.state='invalid';t.reason=reason;return {verdict,reason,target:t,say:explain(reason,detail)};}return {verdict,target:t};};
  if(target.state==='invalid')return {verdict:'invalidate',reason:target.reason,target:t,say:explain(target.reason)};
  const now=(obs.now||Date.now)();
  if(obs.permission===false)return done('invalidate','permission-revoked');
  if(obs.generation!=null&&obs.generation!==target.generation)return done('invalidate','superseded');
  if(now>target.expiresAt)return done('invalidate','expired');
  const w=obs.window;
  if(!w)return done('invalidate','window-closed');
  if(winKey(w)!==target.window.key){return done('invalidate',w.handle&&w.pid&&w.handle===target.window.key.split('|')[0]?'process-changed':'window-closed');}
  if(w.minimized)return done('invalidate','minimized');
  if(obs.foreground&&obs.foreground.key!==target.window.key)return done('invalidate','focus-lost',obs.foreground.app||obs.foreground.title);
  if(target.origin&&obs.origin!=null&&obs.origin!==target.origin)return done('invalidate','navigated');
  if(obs.zoom!=null&&obs.zoom!==target.zoom)return done('invalidate','zoomed');
  const d=obs.display;
  if(!d||!rect(d.bounds))return done('invalidate','display-changed');
  if(String(d.id)!==target.display.id)return done('invalidate','display-changed');
  const b0=target.display.bounds,b1=rect(d.bounds);
  if(['x','y','width','height'].some(k=>b0[k]!==b1[k]))return done('invalidate','display-changed');
  if(scaleOf(d.scale)!==target.display.scale)return done('invalidate','scale-changed');
  const now_=rect(obs.bounds);
  if(!now_)return done('invalidate','lost');
  if(now_.width!==target.physical.width||now_.height!==target.physical.height)return done('invalidate','resized');
  if(now_.x===target.physical.x&&now_.y===target.physical.y)return done('keep');
  // Same size, new position: the window or page moved. Follow it only if it is still visible on the same display.
  const vis=intersect(now_,b1);
  if(!vis)return done('invalidate','offscreen');
  t.physical=now_;t.logical=toLogical(now_,target.display.scale);t.visible=vis;t.clipped=area(vis)<area(now_);
  return {verdict:'follow',target:t};
}
// May this target be clicked right now? Clicking needs a valid, unclipped-enough, confident target.
function clickable(target,{minVisible=0.6,minConfidence=0.6}={}){
  if(!target||target.state!=='valid')return {ok:false,reason:'invalid'};
  if(target.confidence<minConfidence)return {ok:false,reason:'low-confidence'};
  const frac=target.visible?area(target.visible)/area(target.physical):0;
  if(frac<minVisible)return {ok:false,reason:'clipped'};
  return {ok:true};
}
// Centre of the visible part in physical pixels: the point a click or pointer would use (never an off-screen point).
function clickPoint(target){const v=target?.visible;return v?{x:Math.round(v.x+v.width/2),y:Math.round(v.y+v.height/2)}:null;}
module.exports={createTarget,judge,clickable,clickPoint,explain,windowReason,toLogical,toPhysical,winKey,SAY};
