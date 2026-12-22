'use strict';
// "Tolby, follow news about SpaceX" (CAT-A309). Tolby checks public headlines for a topic you name and speaks up only
// when something new is worth it. Dots do "proactive research" in OpenAI's cloud; this runs on the PC, needs no account,
// and sends only the topic words.
// Signature, "It waits for a second source": Tolby groups headlines about the same event, and tells you once, when at
// least two outlets carry it. A story from a single outlet is kept waiting (and you can ask what is waiting). A quiet
// topic, where one outlet is all there ever is, still reaches you, marked "one source so far".
const {parseFeed,feedUrl}=require('./news.cjs');
const {personalReason}=require('./free-eligibility.cjs');
const HOUR=3600000,DAY=24*HOUR;
const LIMITS=Object.freeze({topics:10,topic:60,told:40,perCheck:2,perDay:3,bytes:1500000});
const FRESH=2*DAY,TOLD_FOR=7*DAY,SAME=0.3,JOIN=0.42,WORDS=40,QUIET_FEED=6;
const fold=t=>String(t??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[’‘]/g,"'");
const clip=(s,n)=>{const t=String(s??'').replace(/[\u0000-\u001f]+/g,' ').replace(/\s+/g,' ').trim();return t.length>n?t.slice(0,n-1).trimEnd()+'…':t;};

// ── What you say ────────────────────────────────────────────────────────────
const NOT_A_TOPIC=/^(?:this|that|it|these|those|them|me|you|here|there|home|news|the news|talby|tolby|everything|anything|something|up|along|the instructions|the steps|the link)$/;
const CADENCE=/,? (?:every hour|hourly|every day|daily|once a day|each day)$/;
function parseTopic(text){
  const raw=String(text||'').replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().replace(/[.!?]+$/,'');
  const named=/^(?:hey |ok |okay )?(?:tolby|toby|tolbi|tollby|tolbie),? /i.test(raw);
  const body=raw.replace(/^(?:hey |ok |okay )?(?:tolby|talby|toby|tolbi|tollby|tolbie),? /i,'').replace(/^(?:please|can you|could you) /i,'').replace(/ please$/i,'');
  const s=fold(body);if(s.length!==body.length)return null;
  if(/^(?:what|which) (?:topics?|news)(?: topics?)? (?:are you|is tolby|do you) follow(?:ing)?$|^what are you following$|^(?:show|list)(?: me)? (?:my |the )?(?:followed )?topics(?: you follow| i follow)?$/.test(s))return {type:'schedule',op:'list'};
  let m=/^(?:what(?:'s| is) waiting|what are you waiting on|any single.source stories)(?: (?:on|about) (.{2,60}))?$/.exec(s);
  if(m&&(named||m[1]))return {type:'help',topic:'tolby-topic-waiting'};
  if((m=/^(?:stop following|unfollow|stop tracking|stop watching for) (?:the )?(?:news (?:on|about|for|from) |topic )?(.{2,60}?)(?: (?:in the news|news))?$/.exec(s))){
    const topic=tidy(body,m[1]);return topic?{type:'schedule',op:'stop',match:topic}:null;}
  const cadence=/daily|every day|once a day|each day/.test((CADENCE.exec(s)||[''])[0])?'daily':'hourly';
  const t=s.replace(CADENCE,'');
  m=/^(?:follow|track|monitor|watch|keep an eye on|keep up with|stay on top of|keep me (?:posted|updated|up to date) (?:on|about|with)) (?:the |any |all )?(?:latest )?(?:news|headlines|stories|topic)(?: topic)? (?:on |about |for |from |around |of )?(.{2,60})$/.exec(t)
    ||/^(?:follow|track|monitor|watch|keep an eye on|keep up with|stay on top of) (.{2,60}?) (?:in the news|news|headlines)$/.exec(t)
    ||/^(?:tell|notify|alert|let) me (?:know )?(?:when(?:ever)?|if|as soon as) (?:there(?:'s| is| are)|you (?:see|find)) (?:any |some |big |important |new )*(?:news|headlines|stories|updates) (?:on|about|from|around) (.{2,60})$/.exec(t)
    ||/^(?:tell|notify|alert) me (?:when(?:ever)?|if) (.{2,60}?) (?:is|are) in the news$/.exec(t)
    // Without the word "news" only a request addressed to Tolby counts ("follow this link" is not a topic).
    ||(named?/^(?:follow|keep up with|stay on top of|keep me (?:posted|updated|up to date) (?:on|about|with)) (?:the )?(.{2,60})$/.exec(t):null);
  if(!m)return null;
  const topic=tidy(body,m[1]);if(!topic)return null;
  if(/^watch /.test(t)&&/^(?:youtube|tv|television|netflix|tiktok|my .*)$/.test(fold(topic)))return null; // watching a video, not a topic
  const why=topicProblem(topic);if(why)return {type:'clarify',message:why,clarification:{kind:'command'}};
  return {type:'schedule',op:'watch-topic',topic,interval:cadence};
}
// The topic with the person's own capitals, without a leading "the" or quotes; null when it is not a topic at all.
function tidy(body,found){
  const at=fold(body).lastIndexOf(found),own=at>=0?body.slice(at,at+found.length):found;
  const topic=own.replace(/^["“]|["”]$/g,'').replace(/^(?:the|a|an) (?=\S)/i,'').trim();
  if(topic.length<2||NOT_A_TOPIC.test(fold(topic))||/https?:|[\\/<>]/.test(topic))return null;
  return topic;
}
function topicProblem(topic){
  if(personalReason(topic)||/\b(?:my|our|mine)\b/i.test(topic))return 'That looks personal, so Tolby won’t send it to a news service. Name a public topic instead, for example “Follow news about SpaceX”.';
  if(!tokens(topic).length)return 'Which topic should Tolby follow? For example “Follow news about SpaceX”.';
  return '';
}
const validTopic=t=>typeof t==='string'&&t.trim().length>=2&&t.length<=LIMITS.topic&&!/[\u0000-\u001f<>]/.test(t);

// ── Which headlines are the same event ──────────────────────────────────────
const STOP=new Set(('the a an me my am go re vs of to in on for and or at by with from as is are was were be been being after before over under into out off up down new now says say said will would can could may might its it this that these those their there '
  +'his her him she he they them you your our we not no but than then how why what when who which where here has have had do does did more most less least just amid about against among between during per via vs also all any some one two '
  +'first last latest update updates report reports news live today week year years day days month months inside look know need thing things gets get got make makes made').split(' '));
const stem=w=>w.length>4?w.replace(/(?:'s|ies|ing|ed|es|s)$/,m=>m==='ies'?'y':''):w.replace(/'s$/,'');
const tokens=t=>[...new Set(fold(t).replace(/[^\p{L}\p{N}' -]/gu,' ').split(/[\s-]+/).map(w=>w.replace(/^'+|'+$/g,'')).filter(w=>(w.length>1||/\d/.test(w))&&!STOP.has(w)).map(stem))];
// Only headlines that name the topic count: a news search for "Framework laptop" also returns "Digital Nepal Framework".
function names(title,topic){const own=new Set(tokens(title));const want=tokens(topic);return want.length>0&&want.every(w=>own.has(w)||[...own].some(x=>w.length>4&&x.startsWith(w)));}
function cosine(a,b,idf){let dot=0,na=0,nb=0;for(const [w,n] of a){const v=n*idf(w);na+=v*v;if(b.has(w))dot+=v*b.get(w)*idf(w);}for(const [w,n] of b){const v=n*idf(w);nb+=v*v;}return na&&nb?dot/Math.sqrt(na*nb):0;}
// A headline retells a story when most of its words are already in that story's vocabulary.
function retells(words,bag){const hit=words.filter(w=>bag.has(w)).length;return hit>=2&&hit/words.length>=0.6;}
// Groups headlines into events, starting from the events you already know about, so a retelling lands on the old one.
function groupEvents(items,topic,known=[]){
  const own=new Set(tokens(topic)),bags=items.map(i=>tokens(i.title).filter(w=>!own.has(w))),df=new Map();
  for(const b of bags)for(const w of b)df.set(w,(df.get(w)||0)+1);
  const idf=w=>Math.log(1+(items.length+1)/((df.get(w)||0)+1));
  const events=known.map(k=>({known:k,bag:new Map(k.words.map(w=>[w,1])),items:[]}));
  items.map((item,i)=>({item,words:bags[i]})).sort((x,y)=>(x.item.time||0)-(y.item.time||0)).forEach(({item,words})=>{
    const mine=new Map(words.map(w=>[w,1]));let best=null,score=SAME;
    for(const e of events){const c=cosine(mine,e.bag,idf);if(c>=score){best=e;score=c;}}
    if(!best){best={known:null,bag:new Map(),items:[]};events.push(best);}
    best.items.push(item);for(const w of words)best.bag.set(w,(best.bag.get(w)||0)+1);
  });
  // A big event is told in many ways ("booster caught", "double catch"), so whole groups that share their main words are joined.
  const plain=()=>1;
  for(let joined=true;joined;){joined=false;
    let pair=null,score=JOIN;
    for(let i=0;i<events.length;i++)for(let j=i+1;j<events.length;j++){if(events[i].known&&events[j].known)continue;const c=cosine(events[i].bag,events[j].bag,plain);if(c>=score){score=c;pair=[i,j];}}
    if(pair){const [i,j]=pair,keep=events[i],gone=events[j];keep.known=keep.known||gone.known;keep.items.push(...gone.items);for(const [w,n] of gone.bag)keep.bag.set(w,(keep.bag.get(w)||0)+n);events.splice(j,1);joined=true;}
  }
  // A later angle on a story you already know ("agents go rogue" after "agents hold a wedding") says it in words that story already used.
  for(const e of events){if(e.known||!e.items.length)continue;
    const home=events.find(k=>k.known&&e.items.filter(i=>retells(tokens(i.title).filter(w=>!own.has(w)),k.bag)).length*2>e.items.length);
    if(home){home.items.push(...e.items);for(const [w,n] of e.bag)home.bag.set(w,(home.bag.get(w)||0)+n);e.items=[];}
  }
  return events.filter(e=>e.items.length).map(e=>{
    // The same text reprinted by sister sites is one source, not several.
    const outlets=new Set(),texts=new Set();for(const i of e.items){outlets.add(fold(i.source));texts.add(tokens(i.title).sort().join(' '));}
    const latest=[...e.items].sort((a,b)=>(b.time||0)-(a.time||0));
    return {known:e.known,items:latest,outlets:[...new Set(latest.map(i=>i.source).filter(Boolean))],sources:Math.min(outlets.size,texts.size),
      words:[...e.bag].sort((a,b)=>b[1]-a[1]||idf(b[0])-idf(a[0])).slice(0,WORDS).map(([w])=>w)};
  });
}

// ── One check ───────────────────────────────────────────────────────────────
const plural=(n,w)=>n+' '+w+(n===1?'':'s');
const dayKey=now=>{const d=new Date(now);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const story=e=>({title:clip(e.items[0].title,160),link:e.items[0].link,source:clip(e.items[0].source,60),time:e.items[0].time||0,outlets:e.outlets.length,sources:e.sources});
// xml: the headline feed. Returns the state to keep and what is worth saying now. Nothing is said twice.
function check({topic,xml,state,now=Date.now()}){
  const prev=cleanState(state)||{told:[],waiting:[],checkedAt:0,failures:0},first=!prev.checkedAt;
  const items=parseFeed(xml).filter(i=>i.time&&now-i.time<FRESH&&i.time<=now+HOUR&&names(i.title,topic));
  const told=prev.told.filter(t=>now-t.at<TOLD_FOR),events=groupEvents(items,topic,told);
  // On a quiet topic a second outlet may never come, so one is enough and the message says so.
  const quiet=items.length<=QUIET_FEED;
  const byWeight=(a,b)=>b.sources-a.sources||b.items[0].time-a.items[0].time;
  const fresh=events.filter(e=>!e.known).sort(byWeight);
  const today=dayKey(now),used=prev.day===today?prev.count||0:0;
  // One unconfirmed story a day at most, and only on a quiet topic.
  const solo=quiet&&!used?fresh.find(e=>e.sources<2):null,bar=e=>e.sources>=2||e===solo,ready=fresh.filter(bar),room=first?LIMITS.perCheck:used<LIMITS.perDay?LIMITS.perCheck:0;
  const say=ready.slice(0,room),keep=new Map(told.map(t=>[t,t]));
  for(const e of events)if(e.known)keep.set(e.known,{...e.known,words:e.words,at:now});
  const add=e=>({title:clip(e.items[0].title,160),words:e.words,at:now,outlets:e.outlets.length,...(say.includes(e)?{said:now}:{})});
  // The first look is a baseline: the other big stories are already old news to you, so they don't trickle in later.
  const learned=(first?(quiet?fresh:ready):say).map(add);
  const waiting=fresh.filter(e=>!bar(e)&&!(first&&quiet)).sort((a,b)=>b.items[0].time-a.items[0].time).slice(0,5).map(story);
  return {first,quiet,stories:say.map(story),waiting,seen:items.length,
    state:{told:[...keep.values(),...learned].slice(-LIMITS.told),waiting,checkedAt:now,failures:0,day:today,count:used+(say.length&&!first?1:0)}};
}
const cleanStory=x=>x&&typeof x.title==='string'&&/^https:\/\//.test(x.link||'')&&x.link.length<=2000?{title:clip(x.title,160),link:x.link,source:clip(x.source,60),time:Number(x.time)||0,outlets:Math.max(1,Math.floor(Number(x.outlets)||1)),sources:Math.max(1,Math.floor(Number(x.sources)||1))}:null;
function cleanState(v){
  if(!v||typeof v!=='object')return null;
  const told=(Array.isArray(v.told)?v.told:[]).filter(t=>t&&typeof t.title==='string'&&Array.isArray(t.words)&&Number.isFinite(t.at)).slice(-LIMITS.told)
    .map(t=>({title:clip(t.title,160),words:t.words.filter(w=>typeof w==='string'&&w.length<=40).slice(0,WORDS),at:t.at,outlets:Math.max(1,Math.floor(Number(t.outlets)||1)),...(Number.isFinite(t.said)?{said:t.said}:{})}));
  return {told,waiting:(Array.isArray(v.waiting)?v.waiting:[]).map(cleanStory).filter(Boolean).slice(0,5),checkedAt:Number.isFinite(v.checkedAt)?v.checkedAt:0,
    failures:Number.isInteger(v.failures)&&v.failures>0?Math.min(v.failures,1000):0,day:typeof v.day==='string'&&/^\d{4}-\d\d-\d\d$/.test(v.day)?v.day:'',count:Number.isInteger(v.count)&&v.count>0?Math.min(v.count,50):0};
}

// ── What Tolby says ─────────────────────────────────────────────────────────
function ago(time,now){const m=Math.max(0,Math.round((now-time)/60000));return m<2?'just now':m<60?m+' min ago':m<48*60?Math.round(m/60)+' h ago':Math.round(m/1440)+' days ago';}
const label=t=>t.replace(/[\[\]()]/g,' ').replace(/\s+/g,' ').trim();
const line=(s,i,now)=>`${i+1}. [${label(s.title)}](${s.link.replace(/\)/g,'%29')}) — ${[s.source,ago(s.time,now)].filter(Boolean).join(' · ')}${s.sources>1?` · ✓ ${s.outlets} outlets`:' · one source so far'}`;
function message(topic,r,{now=Date.now()}={}){
  const list=r.stories.map((s,i)=>line(s,i,now)).join('\n');
  if(r.first)return r.stories.length?`Following ${topic}. Where it stands today:\n${list}\nFrom here you only hear about new stories${r.quiet?'':', once a second outlet carries them'}.`
    :`Following ${topic}. Nothing${r.seen?' that two outlets agree on':' new in the last two days'} yet, so you’ll hear from Tolby when there is.`;
  return `News on ${topic}, which you follow:\n${list}`;
}
function describeWaiting(rows,{now=Date.now(),name='Tolby'}={}){
  if(!rows.length)return `${name} isn’t following any topics yet. Say “Follow news about SpaceX” to start.`;
  const all=rows.flatMap(r=>r.waiting.map(w=>({...w,topic:r.topic})));
  if(!all.length)return `Nothing is waiting on ${rows.map(r=>r.topic).join(', ')}. ${name} has told you every story that more than one outlet carries.`;
  return `Waiting for a second outlet:\n${all.sort((a,b)=>b.time-a.time).slice(0,6).map((s,i)=>line(s,i,now)).join('\n')}\n${name} speaks up if another outlet confirms one.`;
}
// For the morning brief: what was said about each followed topic since the last one.
function headlines(schedules,states,{since=0}={}){
  return (schedules||[]).filter(x=>x?.kind==='topic').flatMap(x=>(states?.[x.id]?.told||[]).filter(t=>t.said>since).map(t=>({topic:x.topic,title:clip(t.title,90),outlets:t.outlets,at:t.said}))).sort((a,b)=>b.at-a.at).slice(0,3);
}
const feedFor=topic=>feedUrl(topic+' when:2d');
module.exports={LIMITS,parseTopic,validTopic,topicProblem,tokens,names,groupEvents,check,cleanState,message,describeWaiting,headlines,feedFor};
