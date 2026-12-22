'use strict';
const {rx}=require('./rx.cjs');
// "Find the website I visited last week about AI": Talby searches the person's own Chrome,
// Edge and Brave history on this PC. The history files are copied to a private temp file
// (the browser keeps the original open), read with SQLite, and deleted straight away.
// Nothing is sent anywhere and no AI is involved. One clear match opens; otherwise Talby
// lists the closest pages as links.
const fsp=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),{randomUUID}=require('node:crypto');
const {fold,terms,stem,hostOf}=require('./site-finder.cjs');

const WHEN={today:'today','earlier today':'today','this morning':'today',yesterday:'yesterday','last night':'yesterday','this week':'week','last week':'2weeks','the other day':'2weeks','a few days ago':'2weeks','recently':'month','this month':'month','last month':'2months'};
const WHEN_RE='(?:today|earlier today|this morning|yesterday|last night|this week|last week|the other day|a few days ago|recently|this month|last month)';
const THING='(?:web ?site|site|page|web page|article|link|video|post|recipe|blog|tab)';
const SEEN='(?:visited|saw|seen|was on|looked at|read|opened|watched|found|went to|checked)';
const FILLER=/^(?:the|a|an|some|something|anything|stuff)\s+/;
const BANNED=/^(?:history|it|that|this|them|one|ones)$/;

function parseHistorySearch(s){
  if(typeof s!=='string')return null;
  const t=fold(s).replace(/[.!?]+$/,'').replace(/\s+/g,' ').trim();
  if(!t||t.length>160)return null;
  let query=null,when=null,m;
  const pick=(...parts)=>{for(const p of parts)if(p&&WHEN[p.trim()]){when=WHEN[p.trim()];}};
  if((m=t.match(rx(`^(?:please )?(?:can you )?(?:find|show|get|open|bring up|look up|what was|which was|whats|what's)(?: me)? (?:the|that) ${THING} (?:that )?i ${SEEN}(?: (${WHEN_RE}))?(?: (?:about|on|with|for|called|named) (.+?))?(?: (${WHEN_RE}))?$`)))){query=m[2];pick(m[1],m[3]);}
  else if((m=t.match(rx(`^(?:please )?(?:find|show|get|open|bring up|look up)(?: me)? (?:the|that) ${THING} (?:about|on|with|for|called|named) (.+?) (?:that )?i ${SEEN}(?: (${WHEN_RE}))?$`)))){query=m[1];pick(m[2]);}
  else if((m=t.match(/^(?:please )?(?:search|check|look through|go through) my (?:browser |browsing |chrome |edge |web )?history (?:for|about) (.+)$/))){query=m[1];}
  else if((m=t.match(/^(?:please )?(?:find|look for|search for) (.+?) in my (?:browser |browsing |chrome |edge |web )?history$/))){query=m[1];}
  else if((m=t.match(/^(?:βρες|ψαξε) (?:στο ιστορικο(?: μου)?|τη σελιδα που (?:ειδα|επισκεφτηκα|διαβασα)(?: (?:χθες|σημερα|την προηγουμενη εβδομαδα))?) (?:για )?(.+)$/))){query=m[1];if(/χθες/.test(t))when='yesterday';else if(/σημερα/.test(t))when='today';else if(/εβδομαδα/.test(t))when='2weeks';}
  if(!query)return null;
  const timeTail=rx(`\\s+${WHEN_RE}$`),found=query.match(timeTail);
  if(found){pick(found[0]);query=query.replace(timeTail,'');}
  query=query.replace(FILLER,'').replace(/\s+/g,' ').trim();
  if(!query||query.length>80||BANNED.test(query))return null;
  const out={type:'history-search',query};
  if(when)out.when=when;
  return out;
}
const WINDOWS=['today','yesterday','week','2weeks','month','2months'];
function validateHistorySearchStep(step){
  if(!step||step.type!=='history-search')return null;
  if(typeof step.query!=='string'||!step.query.trim()||step.query.length>80||/[\x00-\x1f]/.test(step.query)||(step.when!==undefined&&!WINDOWS.includes(step.when))||Object.keys(step).some(k=>!['type','query','when'].includes(k)))throw new Error('Say what the page was about, in a few words.');
  const out={type:'history-search',query:step.query.trim()};if(step.when)out.when=step.when;return out;
}

// [from, to) in ms for a remembered time. People misremember "last week", so it reaches
// back two weeks; with no time given, three months.
function windowFor(when,now=Date.now()){
  const day=new Date(now);day.setHours(0,0,0,0);const start=day.getTime(),D=86400000;
  switch(when){
    case 'today':return [start,now+1];
    case 'yesterday':return [start-D,start];
    case 'week':return [now-7*D,now+1];
    case '2weeks':return [now-14*D,now+1];
    case 'month':return [now-31*D,now+1];
    case '2months':return [now-62*D,now+1];
    default:return [now-92*D,now+1];
  }
}
const WIN_EPOCH_S=11644473600n;
const PROFILES=[['Chrome','Google/Chrome/User Data'],['Edge','Microsoft/Edge/User Data'],['Brave','BraveSoftware/Brave-Browser/User Data']];

async function readHistory({from,to,localAppData=process.env.LOCALAPPDATA,fs=fsp,sqlite=()=>require('node:sqlite'),tmp=os.tmpdir(),limit=20000}={}){
  if(!localAppData)return {pages:[],browsers:0};
  let DatabaseSync;try{({DatabaseSync}=sqlite());}catch{throw Object.assign(new Error('This version of Talby can’t read browser history. Update Talby, then try again.'),{notStarted:true,reason:'history-unavailable'});}
  const pages=[];let browsers=0,locked=0;
  // Chrome stores visit times in microseconds since 1601; compare in SQLite to stay exact.
  const lo=(BigInt(Math.floor(from/1000))+WIN_EPOCH_S)*1000000n,hi=(BigInt(Math.ceil(to/1000))+WIN_EPOCH_S)*1000000n;
  for(const [browser,dir] of PROFILES){
    const root=path.join(localAppData,dir);let profiles=[];
    try{profiles=(await fs.readdir(root,{withFileTypes:true})).filter(d=>d.isDirectory()&&/^(?:Default|Profile \d+)$/.test(d.name)).map(d=>d.name);}catch{continue;}
    for(const profile of profiles.slice(0,12)){
      const source=path.join(root,profile,'History');
      try{await fs.access(source);}catch{continue;}
      browsers++;
      const copy=path.join(tmp,`talby-history-${randomUUID()}.db`);
      try{
        await fs.copyFile(source,copy);
        const db=new DatabaseSync(copy,{readOnly:true});
        try{
          const rows=db.prepare(`SELECT url,title,visit_count AS visits,(last_visit_time/1000000-${WIN_EPOCH_S}) AS at FROM urls
            WHERE hidden=0 AND last_visit_time>=? AND last_visit_time<? AND (url LIKE 'https://%' OR url LIKE 'http://%') ORDER BY last_visit_time DESC LIMIT ?`).all(lo,hi,limit);
          for(const r of rows)if(typeof r.url==='string'&&r.url.length<=2048)pages.push({url:r.url,title:String(r.title||'').slice(0,200),visits:Number(r.visits)||0,at:Number(r.at)*1000,browser});
        }finally{db.close();}
      }catch{locked++;}
      finally{await fs.rm(copy,{force:true}).catch(()=>{});}
    }
  }
  return {pages,browsers,locked};
}

const NOISE=/^(?:web ?site|site|page|article|link|video|post|thing|about)$/;
function searchHistory(query,pages,now=Date.now()){
  const want=[...new Set(terms(query).map(stem).filter(w=>!NOISE.test(w)))];
  if(!want.length)return [];
  const best=new Map();
  for(const p of pages){
    const host=hostOf(p.url);if(!host)continue;
    const words=new Set(terms(`${p.title} ${host} ${decodeURIComponentSafe(new URL(p.url).pathname)}`).map(stem));
    const hits=want.filter(w=>words.has(w)||[...words].some(x=>x.length>3&&w.length>3&&(x.startsWith(w)||w.startsWith(x)))).length;
    if(!hits)continue;
    const search=/(?:^|\.)(?:google|bing|duckduckgo|yahoo)\.[a-z.]+$/.test(host)&&/[?&](?:q|p)=/.test(p.url);
    const days=Math.max(0,(now-p.at)/86400000);
    const score=hits/want.length*10+Math.min(3,Math.log2(1+p.visits))+Math.max(0,2-days/7)-(search?4:0)-(p.title?0:2);
    const key=p.url.replace(/#.*$/,'');const prev=best.get(key);
    if(!prev||prev.score<score)best.set(key,{...p,host,hits,score,complete:hits===want.length,search});
  }
  return [...best.values()].sort((a,b)=>b.score-a.score||b.at-a.at);
}
function decodeURIComponentSafe(s){try{return decodeURIComponent(s);}catch{return s;}}

function ago(at,now=Date.now()){
  const d=new Date(at),today=new Date(now);today.setHours(0,0,0,0);
  const days=Math.floor((today.getTime()-new Date(d).setHours(0,0,0,0))/86400000);
  const time=d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
  if(days<=0)return `today ${time}`;if(days===1)return `yesterday ${time}`;
  if(days<7)return d.toLocaleDateString('en-GB',{weekday:'long'});
  return d.toLocaleDateString('en-GB',{day:'numeric',month:'short'});
}
const WHEN_LABEL={today:'today',yesterday:'yesterday',week:'in the last week','2weeks':'in the last two weeks',month:'in the last month','2months':'in the last two months'};
const linkLabel=t=>t.replace(/[[\]]/g,'').replace(/\s+/g,' ').trim().slice(0,70);

async function runHistorySearch(action,{history,open,now=Date.now()}){
  const a=validateHistorySearchStep(action);
  const [from,to]=windowFor(a.when,now);
  const {pages,browsers}=await history({from,to});
  const span=WHEN_LABEL[a.when]||'in the last three months';
  if(!browsers)return {message:'Talby reads Chrome, Edge and Brave history on this PC, and found no browser history here.',kind:'clarify',evidence:{state:'unchanged',method:'history-scan'}};
  const hits=searchHistory(a.query,pages,now);
  if(!hits.length){
    const wider=a.when&&a.when!=='2months'?' Try without the time, for example “search my history for '+a.query+'”.':' Try another word from the page’s title.';
    return {message:`No page you visited ${span} matches “${a.query}”.${wider}`,kind:'clarify',evidence:{state:'unchanged',method:'history-scan'}};
  }
  const top=hits[0],second=hits[1];
  if(top.complete&&!top.search&&(!second||top.score>=second.score*1.5)&&typeof open==='function'){
    await open(top.url);
    return {message:`Opened [${linkLabel(top.title||top.host)}](${top.url}) (${top.host}), which you visited ${ago(top.at,now)}.`,kind:'website',committed:true,evidence:{state:'handoff',method:'browser-url-handoff'}};
  }
  const shown=hits.slice(0,6).map((p,i)=>`${i+1}. [${linkLabel(p.title||p.host)}](${p.url}) — ${p.host} · ${ago(p.at,now)}`).join('\n');
  return {message:`${hits.length===1?'One page':`${hits.length>6?'The closest pages':`${hits.length} pages`}`} you visited ${span} ${hits.length===1?'matches':'match'} “${a.query}”:\n${shown}\nClick one to open it.`,kind:'website',evidence:{state:'verified',method:'history-scan'}};
}

module.exports={parseHistorySearch,validateHistorySearchStep,windowFor,readHistory,searchHistory,runHistorySearch,ago};
