'use strict';
// News glance: "What's the latest on OpenAI?", "Top news", "News about the euro". Talby reads Google News' public
// RSS feed (headline, outlet, time, link) and shows the stories with how many outlets carry each one. Only the
// topic is sent; no account, no key, nothing stored. A topic that looks personal is never sent anywhere.
// Signature (CAT-A280): "Cross-checked" — near-identical headlines from different outlets are merged into one story
// and marked with how many outlets report it, so a single-source rumour looks different from a story everyone has.
const {personalReason}=require('./free-eligibility.cjs');
const UA='Talby/1.0 (desktop assistant; librys2026@gmail.com)';
const MAX_STORIES=6,MAX_BYTES=600000;
const fold=t=>String(t).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();

// s: accent-free lower case request; raw keeps the person's casing.
function parseNewsCommand(s,raw=s){
  if(typeof s!=='string')return null;
  const greek=s.match(/^(?:τι νεα υπαρχουν|ποια ειναι τα τελευταια νεα|τι νεα εχουμε|ειδησεις) (?:για|σχετικα με|απο) (.{2,100})$/);
  if(greek)return {type:'news',topic:greek[1].trim()};
  const t=s.replace(/[’]/g,"'").replace(/[.!?;]+$/,'').replace(/\s+/g,' ').trim().replace(/^(?:please |hey |ok |okay )+/,'');
  const plain=String(raw).replace(/[.!?;]+$/,'').replace(/\s+/g,' ').trim();
  const casing=topic=>{const at=fold(plain).lastIndexOf(topic);return fold(plain).length===plain.length&&at>=0?plain.slice(at,at+topic.length):topic;};
  const top=/^(?:(?:what(?:'s| is| are)|show me|give me|tell me|read me|any)\s+)?(?:the )?(?:top |latest |breaking |today'?s |world |main )*(?:news|headlines)(?: today| now| right now)?$|^what(?:'s| is| has| happened)? ?(?:happening|happened|going on)? ?(?:in the world|in the news)(?: today| now| right now)?$|^what(?:'s| is| has) (?:happening|happened|going on) (?:today|right now|in the world|in the news)$|^what happened in the world$|^what(?:'s| is) new in the world$|^(?:brief|catch) me (?:up )?on the news$/;
  if(top.test(t))return {type:'news',topic:''};
  let m=t.match(/^(?:(?:what(?:'s| is| are)|show me|give me|tell me|read me|any|find me|find)\s+)?(?:the )?(?:latest |top |breaking |recent )*(?:news|headlines|stories|updates?)\s+(?:on|about|for|around|regarding|from)\s+(.{2,100})$/)||
    t.match(/^(?:what(?:'s| is| are)|tell me|show me|give me)(?: me)?\s+(?:the )?(?:latest|newest|most recent|breaking)(?: (?:news|updates?|developments?))?\s+(?:on|about|with|in|from|around)\s+(.{2,100})$/)||
    t.match(/^(?:latest|breaking)(?: news| updates?)?\s+(?:on|about|from)\s+(.{2,100})$/)||
    t.match(/^(?:any )?news (?:on|about|from) (.{2,100})$/)||
    t.match(/^what(?:'s| is| has been) (?:new|happening|going on|the news) (?:with|in|on|about) (.{2,100})$/);
  if(!m)return null;
  const topic=m[1].replace(/^(?:the )?(?:world of )?/,'').trim();
  if(!topic||/^(?:this|that|it|these|those|me|my|my life|my day|my work|my computer|my pc|here|home|talby|the news|news)$/.test(topic))return null;
  // Questions about this PC or the person are not news.
  if(/\b(?:my|me|i|our|this (?:pc|computer|laptop))\b/.test(topic))return null;
  return {type:'news',topic:casing(topic).slice(0,100)};
}
function validateNewsStep(step){
  if(!step||step.type!=='news')return null;
  const topic=step.topic??'';
  if(typeof topic!=='string'||topic.length>100||/[\x00-\x1f]/.test(topic)||Object.keys(step).some(k=>!['type','topic'].includes(k)))throw new Error('News takes an optional topic up to 100 characters.');
  return {type:'news',topic:topic.trim()};
}

// Tags are removed until none are left, before and after entities are decoded, so nested or encoded markup like "<scr<script>ipt>" or "&lt;script&gt;" cannot survive; any stray angle bracket is then dropped. The result is plain text only.
const stripTags=s=>{let out=s,prev;do{prev=out;out=out.replace(/<[^>]*>/g,'');}while(out!==prev);return out;};
const unescapeXml=s=>stripTags(stripTags(String(s).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1')).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&amp;/g,'&')).replace(/[<>]/g,'').trim();
const tag=(block,name)=>{const m=block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`,'i'));return m?unescapeXml(m[1]):'';};
function parseFeed(xml){
  const items=[];
  for(const m of String(xml).matchAll(/<item>([\s\S]*?)<\/item>/gi)){
    const block=m[1];let title=tag(block,'title');const source=tag(block,'source');
    // Google News titles end with " - Outlet".
    if(source&&title.endsWith(' - '+source))title=title.slice(0,-(source.length+3));
    const link=tag(block,'link'),date=Date.parse(tag(block,'pubDate'));
    if(title&&/^https:\/\//.test(link))items.push({title,source:source||'',link,time:Number.isFinite(date)?date:null});
  }
  return items;
}
const STOP=new Set('the a an of to in on for and or at by with from as is are was were be after over new says say said will its it this that'.split(' '));
const words=t=>new Set(fold(t).replace(/[^a-z0-9 ]/g,' ').split(/\s+/).filter(w=>w.length>2&&!STOP.has(w)));
function similar(a,b){let n=0;for(const w of a)if(b.has(w))n++;return n>=3&&n/Math.min(a.size,b.size)>=0.5;}
// Merge near-identical headlines from different outlets into stories (newest representative first).
function cluster(items){
  const stories=[];
  for(const item of [...items].sort((x,y)=>(y.time||0)-(x.time||0))){
    const w=words(item.title);
    const hit=stories.find(s=>similar(s.words,w));
    if(hit){if(item.source&&!hit.outlets.includes(item.source))hit.outlets.push(item.source);}
    else stories.push({...item,words:w,outlets:item.source?[item.source]:[]});
  }
  return stories.sort((x,y)=>y.outlets.length-x.outlets.length||(y.time||0)-(x.time||0)).map(({words:_w,...s})=>s);
}
function ago(time,now){
  if(!time)return '';const m=Math.max(0,Math.round((now-time)/60000));
  return m<2?'just now':m<60?m+' min ago':m<48*60?Math.round(m/60)+' h ago':Math.round(m/1440)+' days ago';
}
const feedUrl=topic=>topic?'https://news.google.com/rss/search?q='+encodeURIComponent(topic)+'&hl=en-US&gl=US&ceid=US:en':'https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en';

// deps: {fetch, signal, now}
async function runNews(action,{fetch:fetchFn,signal,now=Date.now()}={}){
  const a=validateNewsStep(action);
  if(a.topic&&personalReason(a.topic))throw Object.assign(new Error('That looks personal, so Talby won’t send it to a news service. Ask about a public topic instead.'),{notStarted:true,code:'personal'});
  const fallback=a.topic?` Say “Search the web for ${a.topic}” to open a search instead.`:'';
  let xml;
  try{
    const response=await fetchFn(feedUrl(a.topic),{headers:{'User-Agent':UA,Accept:'application/rss+xml, application/xml'},signal:AbortSignal.any([signal||new AbortController().signal,AbortSignal.timeout(6000)])});
    if(!response.ok)throw new Error('status '+response.status);
    xml=(await response.text()).slice(0,MAX_BYTES);
  }catch(error){
    if(signal?.aborted)throw error;
    throw Object.assign(new Error('I couldn’t reach Google News. Check your internet connection and try again.'+fallback),{notStarted:true,code:'offline'});
  }
  const stories=cluster(parseFeed(xml)).slice(0,MAX_STORIES);
  if(!stories.length)return {message:`I found no recent stories ${a.topic?`about “${a.topic}”`:'right now'}.${fallback||' Try again in a few minutes.'}`,kind:'research',evidence:{state:'unchanged',method:'google-news-rss'}};
  const head=a.topic?`Latest on ${a.topic}`:'Top news right now';
  // The chat shows **bold** and [label](link) as real links, so each story is one tappable line.
  const label=t=>t.replace(/[\[\]()\n]/g,' ').replace(/\s+/g,' ').trim();
  const lines=stories.map((s,i)=>{
    const meta=[s.source,ago(s.time,now)].filter(Boolean).join(' · ');
    const check=s.outlets.length>1?` · ✓ ${s.outlets.length} outlets`:'';
    return `${i+1}. [${label(s.title)}](${s.link.replace(/\)/g,'%29')}) — ${meta}${check}`;
  });
  const solo=stories.filter(s=>s.outlets.length<2).length;
  const note=stories.some(s=>s.outlets.length>1)?`\n\n✓ means several outlets report the same story.${solo?' The others come from one outlet so far.':''}`:'';
  return {message:`**${head}** (Google News, ${stories.length} stories)\n\n${lines.join('\n')}${note}`,kind:'research',evidence:{state:'verified',method:'google-news-rss'}};
}
module.exports={parseNewsCommand,validateNewsStep,runNews,parseFeed,cluster,feedUrl};
