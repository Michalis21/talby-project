'use strict';
const {fold}=require('./screen-memory.cjs');
// Talking to the shared library (CAT-A522). On unless the person says "stop sharing". It sends only locked recipe
// pieces and asks only for what became readable since last time; every recipe is opened and checked on this PC.
const crypto=require('node:crypto');
const shared=require('./shared-moves.cjs');
const moves=require('./learned-moves.cjs');
const URL_BASE='https://kedvdklcsrriblisrmjx.supabase.co/rest/v1/rpc/';
// A publishable key: meant to be in apps. It can only call the two functions above.
const KEY='sb_publishable_jE-IOPN-8MMIYzzAnkT_UQ_SlXRUSZ0';
const DAY=86400000,PAGES=5,KEPT=400;
const newDevice=()=>crypto.randomBytes(24).toString('base64url');

async function call(fetcher,name,body){
  const response=await fetcher(URL_BASE+name,{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{'Content-Type':'application/json',apikey:KEY},body:JSON.stringify(body)});
  if(!response.ok)throw new Error('The shared library did not answer.');
  return response.json();
}
// Sends one learned task once. Returns the tags sent so far, unchanged when nothing may be shared.
async function contribute({entry,edge,device,sent=[],own=[],fetcher=fetch}){
  let recipe=edge?shared.place(edge,{own}):shared.shareable(entry,{own});
  // Normalize only after privacy filtering. Leave signed history and typed slots intact.
  if(recipe&&!edge&&!recipe.moves.some(m=>m.do==='type')){
    const {line}=require('./same-request.cjs'),goal=line(recipe.goal,recipe.app);
    if(goal.split(' ').length>=2&&line(goal,recipe.app)===goal){
      const candidate={...recipe,goal},checked=shared.accept(candidate);
      if(checked&&shared.shareable(checked.entry,{own}))recipe=candidate;
    }
  }
  const piece=recipe&&shared.seal(recipe,device);
  if(!piece||sent.includes(piece.tag))return sent;
  return await call(fetcher,'contribute',piece)===true?[...sent,piece.tag].slice(-KEPT):sent;
}
// What became readable since `after`: {after, recipes}. Recipes are stored as data and checked again when used.
async function sync({after=0,recipes=[],fetcher=fetch}){
  let cursor=after;const found=[...recipes];
  for(let page=0;page<PAGES;page++){
    const rows=await call(fetcher,'library',{after:cursor});if(!Array.isArray(rows))break;
    for(const row of rows){if(!Number.isSafeInteger(row?.seq)||row.seq<=cursor)continue;cursor=row.seq;found.push(...shared.openAll(row.pieces));}
    if(rows.length<100)break;
  }
  return {after:cursor,recipes:clean(found)};
}
const clean=list=>(Array.isArray(list)?list:[]).filter(r=>shared.accept(r)).slice(-KEPT);
// The places other PCs found, shaped like this PC's own map. Put first, a place learned here still wins.
const places=recipes=>clean(recipes).filter(r=>r.map).map(r=>shared.accept(r).place);
// A shared recipe for this request, in the shape of a task learned here.
function recall(recipes,goal,app){
  for(const r of [...clean(recipes)].reverse()){if(r.map)continue;const found=moves.recall([shared.accept(r).entry],goal,app);if(found)return found;}
  return null;
}
// Shared tasks for this app, as the AI may be asked about them (CAT-A564).
function choices(recipes,app){
  return clean(recipes).filter(r=>!r.map&&r.app===fold(app)).slice(-20).map(r=>{const {entry}=shared.accept(r);return {entry,app:r.app,typed:Boolean(entry.slot),say:r.goal.replace('namehere','<value>')};});
}
module.exports={choices,newDevice,contribute,sync,recall,places,clean,DAY};
