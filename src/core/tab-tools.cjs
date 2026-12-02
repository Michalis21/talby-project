'use strict';
// Tab tools for Talby Chrome: "close the duplicate tabs", "close the tabs I no longer need",
// "close the YouTube tabs", "close all other tabs", "switch to the Gmail tab". The exact tabs
// are chosen before the review, shown by name, pinned, and closed or brought forward only if
// they are still the same pages. Talby always leaves at least one tab open.
const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const OPS=['duplicates','tidy','close','others','switch'];
const NOT_A_NAME=/^(?:duplicate|duplicated|other|all|these|those|open|my|the|old|unused|unneeded|extra)$/;

function parseTabCommand(text){
  const f=fold(text).replace(/[.!?]+$/,'').replace(/\s+/g,' ').trim();
  if(!f||f.length>120)return null;
  if(/^(?:please )?(?:close|remove|get rid of) (?:all )?(?:the |my )?(?:duplicate|duplicated) tabs$|^(?:please )?close (?:the |my )?duplicates$/.test(f))return {type:'browser-manage',op:'duplicates'};
  if(/^κλεισε (?:τις |ολες τις )?(?:διπλες|διπλοτυπες|ιδιες) καρτελες$/.test(f))return {type:'browser-manage',op:'duplicates'};
  if(/^κλεισε (?:τις |ολες τις )?αλλες καρτελες$/.test(f))return {type:'browser-manage',op:'others'};
  if(/^(?:please )?(?:close (?:the |my |all )?(?:the )?tabs? (?:that )?i (?:no longer|don't|do not|dont) need(?: anymore)?|(?:clean|tidy) up (?:my |the )?tabs|tidy (?:my |the )?tabs)$/.test(f))return {type:'browser-manage',op:'tidy'};
  if(/^(?:please )?close (?:all )?(?:the |my )?other tabs$|^(?:please )?close (?:all )?(?:tabs )?(?:except|but) (?:this|the current) (?:one|tab)$/.test(f))return {type:'browser-manage',op:'others'};
  let m=f.match(/^(?:please )?close (?:all )?(?:of )?(?:the |my )?(.+?) tabs?$/);
  if(m&&!NOT_A_NAME.test(m[1])&&!/^(?:this|that|current)$/.test(m[1]))return {type:'browser-manage',op:'close',match:m[1].slice(0,60)};
  m=f.match(/^(?:please )?(?:switch|go|jump|take me) (?:back )?to (?:the |my )?(.+?) tab$/);
  if(m&&!NOT_A_NAME.test(m[1]))return {type:'browser-manage',op:'switch',match:m[1].slice(0,60)};
  return null;
}
function validateTabStep(step){
  if(!step||step.type!=='browser-manage')return null;
  const needsMatch=['close','switch'].includes(step.op);
  if(!OPS.includes(step.op)||(needsMatch?typeof step.match!=='string'||!step.match.trim()||step.match.length>60||/[\x00-\x1f]/.test(step.match):step.match!==undefined)||Object.keys(step).some(k=>!['type','op','match'].includes(k)))
    throw new Error('Say which tabs, for example “close the duplicate tabs” or “switch to the Gmail tab”.');
  return {type:'browser-manage',op:step.op,...(needsMatch?{match:step.match.trim()}:{})};
}

const pageKey=url=>{try{const u=new URL(url);u.hash='';return u.href.replace(/\/$/,'');}catch{return url;}};
const hostOf=url=>{try{return new URL(url).hostname.replace(/^www\./,'');}catch{return '';}};
const words=s=>fold(s).split(/[^a-z0-9Ͱ-Ͽ]+/).filter(w=>w.length>1);
function matches(tab,match){
  const want=words(match).filter(w=>!['tab','tabs','page','pages','site'].includes(w));if(!want.length)return false;
  const have=new Set([...words(tab.title),...words(hostOf(tab.url)),...hostOf(tab.url).split('.').map(fold)]);
  return want.every(w=>have.has(w)||[...have].some(h=>h.length>3&&(h.startsWith(w)||w.startsWith(h))));
}
const SEARCH=url=>{try{const u=new URL(url);return /(?:^|\.)(?:google|bing|duckduckgo|yahoo)\.[a-z.]+$/.test(u.hostname)&&/^\/(?:search|html)?\/?$/.test(u.pathname)&&/[?&](?:q|p)=/.test(u.search);}catch{return false;}};

// Which tabs this request means, from the tabs open now. `selected` is the tab Talby is using.
function planTabs(action,tabs,selected){
  const a=validateTabStep(action);
  if(!tabs.length)return {error:'No tabs are open in Talby Chrome.'};
  if(a.op==='switch'){
    const hits=tabs.filter(t=>matches(t,a.match));
    if(!hits.length)return {error:`No open tab matches “${a.match}”.`};
    if(hits.length>1&&new Set(hits.map(t=>pageKey(t.url))).size>1)return {error:`${hits.length} tabs match “${a.match}”: ${hits.slice(0,4).map(t=>t.title||hostOf(t.url)).join(' · ')}. Say a word from the one you want.`};
    return {tabs:[hits[0]]};
  }
  let close=[];
  if(a.op==='duplicates'||a.op==='tidy'){
    const seen=new Map();
    // Keep the tab Talby is using, otherwise the first copy.
    for(const t of [...tabs].sort((x,y)=>(y.id===selected)-(x.id===selected))){const key=pageKey(t.url);if(seen.has(key))close.push(t);else seen.set(key,t);}
    if(a.op==='tidy'){
      // Search result pages you've already opened a result from are done with.
      const searches=tabs.filter(t=>SEARCH(t.url)&&t.id!==selected&&!close.includes(t));
      if(searches.length&&tabs.length-close.length-searches.length>=1)close.push(...searches);
    }
  }else if(a.op==='others')close=tabs.filter(t=>t.id!==(selected||tabs[0].id));
  else close=tabs.filter(t=>matches(t,a.match));
  if(!close.length)return {error:a.op==='duplicates'?'No duplicate tabs are open in Talby Chrome.':a.op==='tidy'?'Nothing to tidy: no duplicate tabs or finished searches are open in Talby Chrome.':a.op==='others'?'Only one tab is open.':`No open tab matches “${a.match}”.`};
  if(close.length>=tabs.length)return {error:`That would close every tab in Talby Chrome (${tabs.length}). Talby keeps at least one open; close the last one yourself.`};
  return {tabs:close};
}

function describeTabs(list){return list.slice(0,6).map(t=>t.title||hostOf(t.url)).join(' · ')+(list.length>6?` and ${list.length-6} more`:'');}
async function runTabTools(action,{browser,resource,signal,checkPermission}){
  const a=validateTabStep(action),pins=resource?.tabs||[];
  if(!pins.length)throw Object.assign(new Error('Review the tabs again.'),{notStarted:true});
  if(a.op==='switch'){
    await browser.focusTab(pins[0],signal,checkPermission);
    return {message:`Switched to “${pins[0].title||hostOf(pins[0].url)}” in Talby Chrome.`,kind:'browser',committed:true,evidence:{state:'verified',method:'chrome-tab-read-back'}};
  }
  const result=await browser.closeTabs(pins,signal,checkPermission);
  const n=result.closed;
  if(n!==pins.length)return {message:`Closed ${n} of ${pins.length} tabs. Chrome still shows the rest; check Talby Chrome.`,kind:'browser',committed:n>0,evidence:{state:'verified',method:'chrome-tab-read-back'}};
  const what=a.op==='duplicates'?`duplicate tab${n===1?'':'s'}`:`tab${n===1?'':'s'}`;
  return {message:`Closed ${n} ${what}: ${describeTabs(pins)}. ${result.left} ${result.left===1?'tab is':'tabs are'} still open. Press Ctrl+Shift+T in Talby Chrome to reopen one.`,kind:'browser',committed:true,evidence:{state:'verified',method:'chrome-tab-read-back'}};
}
module.exports={parseTabCommand,validateTabStep,planTabs,runTabTools,describeTabs,pageKey};
