'use strict';
// "Did it work?" After Talby uses a control in a connected window, it reads the window
// again and compares the two readings, so the person hears what actually changed instead
// of "Clicked control 4. Read the window again to see what changed."
// Pure: takes two desktop-bridge readings ({title, elements:[{role,name,value,enabled}]})
// and returns {changed, summary, details}. It never claims success it did not observe.

const MAX_DETAILS=3;
const quote=s=>'“'+String(s).slice(0,60)+'”';
// Controls are matched by role and name, counted, because numbers shift between readings.
function keyOf(e){return e.role+'\u0000'+(e.name||'');}
function label(e){return e.name?quote(e.name):'a '+e.role.replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase();}
function group(elements){
  const map=new Map();
  for(const e of elements||[]){if(!e||typeof e.role!=='string')continue;const k=keyOf(e);if(!map.has(k))map.set(k,[]);map.get(k).push(e);}
  return map;
}
// Roles that usually mean a new step appeared (a dialog, a menu, a message).
const SURFACE=/^(?:Window|Dialog|Menu|MenuBar|ToolTip|StatusBar|Pane)$/;
const TEXTUAL=/^(?:Text|StatusBar|Edit|Document|Hyperlink)$/;

function describeChange(before,after,{element=null}={}){
  if(!before)return {changed:false,summary:'',details:[]};
  if(!after)return {changed:true,closed:true,summary:'The window closed or stopped answering, which usually means the step finished or a new window took over.',details:['window closed']};
  const details=[];
  if((before.title||'')!==(after.title||'')&&after.title)details.push({rank:0,text:'The window is now '+quote(after.title)+'.'});
  const a=group(before.elements),b=group(after.elements);
  const added=[],removed=[],valueChanges=[],enabledChanges=[];
  for(const [k,list] of b){
    const old=a.get(k)||[];
    list.slice(old.length).forEach(e=>added.push(e));
    list.slice(0,old.length).forEach((e,i)=>{
      const o=old[i];
      if((o.value||'')!==(e.value||'')&&!e.password)valueChanges.push({e,from:o.value||'',to:e.value||''});
      if(o.enabled!==e.enabled)enabledChanges.push(e);
    });
  }
  for(const [k,list] of a){const now=b.get(k)||[];list.slice(now.length).forEach(e=>removed.push(e));}
  // A dialog or menu that appeared matters most; then values the person can read; then the rest.
  added.filter(e=>SURFACE.test(e.role)&&e.name).forEach(e=>details.push({rank:1,text:'New '+e.role.toLowerCase()+': '+quote(e.name)+'.'}));
  valueChanges.forEach(({e,from,to})=>details.push({rank:2,text:(e.name?quote(e.name):'A '+e.role.toLowerCase())+(to?' now shows '+quote(to):' was cleared')+(from&&to?' (was '+quote(from)+')':'')+'.'}));
  added.filter(e=>TEXTUAL.test(e.role)&&e.name).forEach(e=>details.push({rank:3,text:'New text: '+quote(e.name)+'.'}));
  enabledChanges.forEach(e=>details.push({rank:4,text:label(e).replace(/^./,c=>c.toUpperCase())+(e.enabled?' is now available.':' is now turned off.')}));
  const otherAdded=added.filter(e=>!(SURFACE.test(e.role)&&e.name)&&!(TEXTUAL.test(e.role)&&e.name));
  if(otherAdded.length)details.push({rank:5,text:otherAdded.length===1?label(otherAdded[0]).replace(/^./,c=>c.toUpperCase())+' appeared.':otherAdded.length+' new controls appeared.'});
  if(removed.length)details.push({rank:6,text:removed.length===1?label(removed[0]).replace(/^./,c=>c.toUpperCase())+' went away.':removed.length+' controls went away.'});
  details.sort((x,y)=>x.rank-y.rank);
  const texts=details.map(d=>d.text);
  if(!texts.length)return {changed:false,summary:'Nothing in the window changed yet. The app may still be working, or the click had no effect.',details:[]};
  const shown=texts.slice(0,MAX_DETAILS),more=texts.length-shown.length;
  return {changed:true,summary:'What changed: '+shown.join(' ')+(more>0?' And '+more+' more change'+(more===1?'':'s')+'.':''),details:texts};
}

// How long to let the app react before each look. A quick app is reported after 60 ms; a slow one still gets 950 ms in all.
const SETTLE_MS=[60,90,150,250,400],SETTLED=300;

// Runs the before/after comparison around an act. `read` is desktopBridge.read bound to
// the window; `wait` is injectable for tests. Returns the comparison and the latest reading.
async function checkOutcome({before,read,wait=ms=>new Promise(r=>setTimeout(r,ms)),signal,element}){
  let latest=null,result={changed:false,summary:'',details:[]};
  let waited=0;
  for(const ms of SETTLE_MS){
    await wait(ms);waited+=ms;signal?.throwIfAborted?.();
    try{latest=await read();}catch(error){if(error?.cancelled||signal?.aborted)throw error;latest=null;}
    result=describeChange(before,latest,{element});
    // Something only disappearing is often the first half of a change (a menu closes, then the dialog opens): give it until 300 ms.
    if(result.changed&&(waited>=SETTLED||!result.closed&&result.details.some(d=>!/ went away\.$/.test(d))))break;
  }
  return {...result,after:latest};
}

// After a keyboard shortcut: compare the window in front before and after. Says something only when the title or the window changed.
function keysChange(before,after){
  if(!before||!after)return '';
  const t=String(after.title||'').slice(0,70);
  if(before.pid!==after.pid||(before.handle&&after.handle&&before.handle!==after.handle))return t?'What changed: the window in front is now '+quote(t)+'.':'';
  if((before.title||'')!==(after.title||'')&&t)return 'What changed: the window is now '+quote(t)+'.';
  return '';
}
// How long to look for a result after a shortcut. Moving around never changes a title, so those keys are answered at once;
// shortcuts that open a dialog or a window get several looks, everything else three quick ones.
const MOVES=/^(?:page up|page down|pageup|pagedown|up|down|left|right|home|end|ctrl\+(?:home|end|left|right|up|down|c))$/;
const OPENS=/^(?:ctrl\+(?:s|o|n|p|shift\+s|shift\+n|t)|alt\+f4|f12)$/;
function keyWaits(combo){const c=String(combo||'');return MOVES.test(c)?[]:OPENS.test(c)?[80,120,200,400,450,400,400,800,800,800]:[50,70,130];}
module.exports={keysChange,keyWaits,describeChange,checkOutcome,SETTLE_MS};
