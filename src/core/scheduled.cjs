'use strict';
// Scheduled requests and page watches.
// "Every Monday at 9, give me my briefing" runs that request on a schedule, but only for
// requests that change nothing (briefings, weather, task lists, plans and questions), so a
// schedule can never move, delete, send or buy anything on its own.
// "Watch https://example.com/prices and tell me when it changes" checks one page (only that
// address is fetched) and notifies you when its text changes. Talby must be running.
const crypto=require('node:crypto');
const {nextOccurrence,describeRule,parseClock,evening}=require('./productivity.cjs');

const topics=require('./tolby-topics.cjs');

const LIMITS=Object.freeze({schedules:30,watches:20,text:300});
const FOLDERS=Object.freeze(['downloads','desktop','documents','pictures','screenshots']);
const FOLDER_NAME={downloads:'Downloads',desktop:'Desktop',documents:'Documents',pictures:'Pictures',screenshots:'Screenshots'};
const SAFE=Object.freeze(new Set(['briefing','weather','news','ai','plan-ask','document-ask','timer-list','now-playing']));
// Requests that would change, send or buy something are never scheduled, even when they would only reach the AI.
const ACTION_VERB=/^(?:please )?(?:delete|remove|erase|empty|clear|wipe|move|rename|copy|send|email|text|message|post|publish|submit|share|upload|buy|order|pay|book|cancel|close|quit|kill|shut ?down|restart|reboot|log ?off|sign out|install|uninstall|format|overwrite|replace|turn (?:on|off)|open|launch|start|run|type|click|press|σβησε|διαγραψε|αδειασε|μετακινησε|μετονομασε|αντιγραψε|στειλε|δημοσιευσε|αγορασε|πληρωσε|κλεισε|τερματισε|επανεκκινησε|εγκατεστησε|ανοιξε|τρεξε)\b/;
const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const WEEKDAYS={sunday:0,monday:1,tuesday:2,wednesday:3,thursday:4,friday:5,saturday:6,κυριακη:0,δευτερα:1,τριτη:2,τεταρτη:3,πεμπτη:4,παρασκευη:5,σαββατο:6};

function ruleFrom(when,clock,said=''){
  const day=Object.entries(WEEKDAYS).find(([k])=>when.includes(k));
  const rule=/weekday|εργασιμ/.test(when)?{freq:'weekdays'}:day?{freq:'weekly',weekday:day[1]}:/week|εβδομαδα/.test(when)?{freq:'weekly',weekday:1}:{freq:'daily'};
  rule.time=(clock&&evening(clock,when,said))||(/evening|night|βραδυ/.test(when)?'19:00':'09:00');return rule;
}
// parse: parseIntent, to check what the scheduled request would do.
function parseSchedule(text,parse){
  const t=String(text||'').trim().replace(/[.!;]+$/,'');const s=fold(t);let m;
  if(/^(?:show|list|what are)(?: me)? (?:my )?(?:scheduled|recurring) (?:tasks|requests|jobs)$|^(?:show|list)(?: me)? (?:my )?(?:page )?watches$|^(?:δειξε|ποιες ειναι)(?: μου)? (?:τις )?(?:προγραμματισμενες εργασιες|παρακολουθησεις)(?: μου)?$/.test(s))return {type:'schedule',op:'list'};
  if((m=/^(?:stop|cancel|delete|remove) (?:the |my )?(?:scheduled (?:task|request) |watch(?: on)? |page watch )(?:for |about |on )?(.{2,80})$/.exec(s))||(m=/^(?:stop|cancel) watching (.{2,200})$/.exec(s))||(m=/^(?:stop|cancel|delete|remove) (?!(?:(?:the|my|our|this|that) )?(?:(?:whole|entire|daily|weekly|today['’]?s?|tomorrow['’]?s?|work|class|school|shift) )?schedule$)(?:the |my )?(?:scheduled )?(.{2,80}?) schedule$/.exec(s))||(m=/^(?:stop|cancel|delete|remove) (?:the |my )?schedule (?:for |to |about )(?!(?:today|tomorrow|tonight|this|next|the rest|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b)(.{2,80})$/.exec(s))||(m=/^(?:σταματα|ακυρωσε) (?:την )?(?:προγραμματισμενη εργασια|παρακολουθηση) (.{2,80})$/.exec(s)))return {type:'schedule',op:'stop',match:m[1].replace(/^(?:the|το|την)\s+/,'').trim()};
  // "Tell me when a new file appears in Downloads", "Watch my Downloads folder" (Tolby, V3): known folders only.
  if((m=/^(?:tell me|let me know|notify me) (?:when|if) (?:a |any )?(?:new )?(?:file|download|something|anything)s? (?:appears?|lands?|arrives?|shows? up|is added|gets added|comes in) (?:in|to|on) (?:my |the )?(downloads|desktop|documents|pictures|screenshots)(?: folder)?$|^(?:watch|monitor|keep an eye on) (?:my |the )?(downloads|desktop|documents|pictures|screenshots)(?: folder)?(?: for (?:new )?(?:files|downloads))?$/.exec(s)))
    return {type:'schedule',op:'watch-folder',folder:(m[1]||m[2])};
  if((m=/^(?:stop|cancel) watching (?:my |the )?(downloads|desktop|documents|pictures|screenshots)(?: folder)?$/.exec(s)))return {type:'schedule',op:'stop',match:m[1]};
  // "Watch https://shop/x and tell me when the price drops below 80": a price threshold (Tolby, V3).
  if((m=/^(?:watch|monitor|keep an eye on|track) (?:the (?:page|price (?:on|at)) |this page |the website )?(https?:\/\/\S{3,500}?)(?:,? (?:and )?(?:tell|notify|let) me (?:when|if) (?:the |its )?price (?:drops |goes |falls |gets |is |comes |rises |climbs )?(below|under|less than|above|over|more than) ([€$£]?\s?\d[\d,]*(?:\.\d{1,2})?)(?:\s?(?:€|eur|euros?|usd|dollars?|£|gbp|pounds?))?)(?: (hourly|daily|every hour|every day|once a day))?$/i.exec(t))){
    let url;try{url=new URL(m[1]);}catch{return {type:'clarify',message:'That web address doesn’t look right. Say the full address, starting with https://.',clarification:{kind:'command'}};}
    if(!/^https?:$/.test(url.protocol)||url.username||url.password)return {type:'clarify',message:'Talby can only watch ordinary http or https pages.',clarification:{kind:'command'}};
    const value=Number(m[3].replace(/[€$£\s,]/g,''));if(!Number.isFinite(value)||value<=0||value>1e9)return {type:'clarify',message:'What price should Talby watch for? For example “below 80”.',clarification:{kind:'command'}};
    return {type:'schedule',op:'watch',url:url.href,interval:/hour/i.test(m[4]||'')?'hourly':'daily',when:{op:/below|under|less/i.test(m[2])?'below':'above',value}};
  }
  // "Watch https://shop/x and tell me when it mentions in stock": a phrase appearing on the page (Tolby, Dots-style availability watch).
  if((m=/^(?:watch|monitor|keep an eye on|track) (?:the page |this page |the website )?(https?:\/\/\S{3,500}?),? (?:and |to )?(?:tell|notify|let) me (?:when|if) (?:it|the page|the site) (?:mentions|says|contains|shows|has) [“"']?(.{2,60}?)[”"']?(?: (hourly|daily|every hour|every day|once a day))?$/i.exec(t))){
    let url;try{url=new URL(m[1]);}catch{return {type:'clarify',message:'That web address doesn’t look right. Say the full address, starting with https://.',clarification:{kind:'command'}};}
    if(!/^https?:$/.test(url.protocol)||url.username||url.password)return {type:'clarify',message:'Talby can only watch ordinary http or https pages.',clarification:{kind:'command'}};
    return {type:'schedule',op:'watch',url:url.href,interval:/hour/i.test(m[3]||'')?'hourly':'daily',when:{op:'mentions',text:m[2].trim()}};
  }
  if((m=/^(?:watch|monitor|keep an eye on|track) (?:the page |this page |the website )?(https?:\/\/\S{3,500}?)(?: (?:and|to) (?:tell|notify|let) me (?:when|if) (?:it|anything|something)(?: important)? changes)?(?: (hourly|daily|every hour|every day|once a day))?$/i.exec(t))||(m=/^(?:παρακολουθησε|προσεχε) (?:τη σελιδα )?(https?:\/\/\S{3,500}?)(?: και πες μου (?:οταν|αν) αλλαξει)?$/i.exec(s.replace(/https?:\/\/\S+/,u=>t.match(/https?:\/\/\S+/)?.[0]||u)))){
    let url;try{url=new URL(m[1]);}catch{return {type:'clarify',message:'That web address doesn’t look right. Say the full address, starting with https://.',clarification:{kind:'command'}};}
    if(!/^https?:$/.test(url.protocol)||url.username||url.password)return {type:'clarify',message:'Talby can only watch ordinary http or https pages.',clarification:{kind:'command'}};
    return {type:'schedule',op:'watch',url:url.href,interval:/hour/i.test(m[2]||'')?'hourly':'daily'};
  }
  if(/^(?:monitor|watch|track) (?:this|the|a) (?:topic|subject|news)/.test(s))return {type:'clarify',message:'Talby can watch one web page for changes. Say “Watch https://… and tell me when it changes”. To follow a topic, say “Follow news about SpaceX”.',clarification:{kind:'command'}};
  const en=/^(every (?:day|weekday|morning|evening|night|week|(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday))|each (?:day|morning|week|(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday))|daily|weekly|on (?:sundays|mondays|tuesdays|wednesdays|thursdays|fridays|saturdays))(?: at ([0-9]{1,2}(?:[:.][0-9]{2})?(?: ?[ap]m)?))?[,:]? (.{3,300})$/.exec(s);
  const el=/^(καθε (?:μερα|πρωι|βραδυ|εβδομαδα|(?:κυριακη|δευτερα|τριτη|τεταρτη|πεμπτη|παρασκευη|σαββατο))|καθημερινα)(?: (?:στις|τις) ([0-9]{1,2}(?:[:.][0-9]{2})?))?[,:]? (.{3,300})$/.exec(s);
  const hit=en||el;if(!hit)return null;
  if(/^remind me|^υπενθυμισε|^θυμισε/.test(hit[3]))return null; // reminders have their own command
  const clock=hit[2]?parseClock(hit[2]):null;
  if(hit[2]&&!clock)return {type:'clarify',message:'What time should it run? For example “at 9 am”.',clarification:{kind:'command'}};
  const at=s.lastIndexOf(hit[3]);const request=(at>=0?t.slice(at,at+hit[3].length):hit[3]).trim().replace(/^(?:please|to)\s+/i,'');
  let intent;try{intent=parse(request);}catch{intent=null;}
  if(!intent||!SAFE.has(intent.type)||ACTION_VERB.test(fold(request)))return {type:'clarify',message:'Scheduled requests can only do things that change nothing: briefings, weather, plans, questions and summaries. For actions, set a reminder instead (“Remind me every Monday to …”).',clarification:{kind:'command'}};
  return {type:'schedule',op:'add',text:request.slice(0,LIMITS.text),rule:ruleFrom(hit[1],clock,hit[2])};
}
function validateScheduleStep(step){
  if(!step||step.type!=='schedule')return null;
  const keys=Object.keys(step).filter(k=>k!=='type');
  if(step.op==='list'&&keys.length===1)return {type:'schedule',op:'list'};
  if(step.op==='stop'&&keys.length===2&&typeof step.match==='string'&&step.match.trim()&&step.match.length<=200)return {type:'schedule',op:'stop',match:step.match.trim()};
  if(step.op==='watch'&&keys.every(k=>['op','url','interval','when'].includes(k))&&['hourly','daily'].includes(step.interval)){let u;try{u=new URL(step.url);}catch{throw new Error('Invalid web address.');}if(!/^https?:$/.test(u.protocol)||u.username||u.password||u.href.length>600)throw new Error('Invalid web address.');
    const w=step.when,isMention=w&&w.op==='mentions'&&typeof w.text==='string'&&w.text.trim().length>=2&&w.text.length<=60&&!/[\x00-\x1f]/.test(w.text)&&Object.keys(w).length===2;
    if(w!==undefined&&!isMention&&!(w&&['below','above'].includes(w.op)&&Number.isFinite(w.value)&&w.value>0&&w.value<=1e9&&Object.keys(w).length===2))throw new Error('Invalid watch condition.');
    return {type:'schedule',op:'watch',url:u.href,interval:step.interval,...(w?{when:isMention?{op:'mentions',text:w.text.trim()}:{op:w.op,value:w.value}}:{})};}
  if(step.op==='watch-topic'&&keys.every(k=>['op','topic','interval'].includes(k))&&topics.validTopic(step.topic)&&['hourly','daily'].includes(step.interval))return {type:'schedule',op:'watch-topic',topic:step.topic.trim(),interval:step.interval};
  if(step.op==='watch-folder'&&keys.length===2&&FOLDERS.includes(step.folder))return {type:'schedule',op:'watch-folder',folder:step.folder};
  if(step.op==='add'&&keys.every(k=>['op','text','rule','match'].includes(k))&&(step.match===undefined||step.match==='same days')&&typeof step.text==='string'&&step.text.trim()&&step.text.length<=LIMITS.text&&step.rule&&/^\d{2}:\d{2}$/.test(step.rule.time||'')&&['daily','weekdays','weekly'].includes(step.rule.freq)&&(step.rule.freq!=='weekly'||Number.isInteger(step.rule.weekday)&&step.rule.weekday>=0&&step.rule.weekday<=6))
    return {type:'schedule',op:'add',text:step.text.trim(),rule:{freq:step.rule.freq,time:step.rule.time,...(step.rule.freq==='weekly'?{weekday:step.rule.weekday}:{})},...(step.match?{match:step.match}:{})};
  throw new Error('Invalid scheduled request.');
}
function cleanSchedules(list){return (Array.isArray(list)?list:[]).filter(x=>{try{if(!x||typeof x.id!=='string'||!Number.isFinite(x.next))return false;return x.kind==='topic'?!!validateScheduleStep({type:'schedule',op:'watch-topic',topic:x.topic,interval:x.interval}):x.kind==='folder'?FOLDERS.includes(x.folder):x.kind==='watch'?!!validateScheduleStep({type:'schedule',op:'watch',url:x.url,interval:x.interval,...(x.when?{when:x.when}:{})}):!!validateScheduleStep({type:'schedule',op:'add',text:x.text,rule:x.rule});}catch{return false;}}).slice(-(LIMITS.schedules+LIMITS.watches+topics.LIMITS.topics));}
const HOUR=3600000,DAY=24*HOUR;
function runSchedule(action,{schedules,now=new Date()}){
  const a=validateScheduleStep(action);const list=cleanSchedules(schedules).map(x=>({...x}));
  const label=x=>x.kind==='topic'?`following news on ${x.topic} (${x.interval==='hourly'?'every hour':'once a day'})`:x.kind==='folder'?`watching your ${FOLDER_NAME[x.folder]} folder for new files`:x.kind==='watch'?`watching ${x.url}${x.when?(x.when.op==='mentions'?` for it to mention “${x.when.text}”`:` for a price ${x.when.op} ${formatAmount(x.when.value)}`):''} (${x.interval==='hourly'?'every hour':'once a day'})`:`“${x.text}” ${describeRule(x.rule)}`;
  if(a.op==='list')return {schedules:list,message:list.length?'Scheduled:\n'+list.map((x,i)=>`${i+1}. ${label(x)}`).join('\n'):'Nothing is scheduled.',unchanged:true};
  if(a.op==='stop'){
    const want=fold(a.match),nameOf=x=>fold(x.kind==='topic'?x.topic:x.kind==='folder'?x.folder:x.kind==='watch'?x.url:x.text);
    // A topic said by its exact name is that topic, even when a scheduled request mentions the same word.
    const exact=list.filter(x=>x.kind==='topic'&&nameOf(x)===want),hits=exact.length===1?exact:list.filter(x=>nameOf(x).includes(want));
    if(!hits.length)throw Object.assign(new Error(`Nothing scheduled matches “${a.match}”. Say “Show my scheduled tasks”.`),{notStarted:true});
    if(hits.length>1)throw Object.assign(new Error(`More than one matches: ${hits.map(label).join('; ')}. Say more of it.`),{notStarted:true,code:'clarify'});
    return {schedules:list.filter(x=>x!==hits[0]),message:`Stopped ${label(hits[0])}.`};
  }
  if(a.op==='watch-topic'){
    const problem=topics.topicProblem(a.topic);if(problem)throw Object.assign(new Error(problem),{notStarted:true,code:'personal'});
    if(list.some(x=>x.kind==='topic'&&fold(x.topic)===fold(a.topic)))return {schedules:list,message:`Tolby is already following ${a.topic}. Say “Stop following ${a.topic}” to stop.`,unchanged:true};
    if(list.filter(x=>x.kind==='topic').length>=topics.LIMITS.topics)throw Object.assign(new Error(`Tolby can follow ${topics.LIMITS.topics} topics. Say “Show my topics” and stop one first.`),{notStarted:true});
    list.push({id:crypto.randomUUID(),kind:'topic',topic:a.topic,interval:a.interval,next:now.getTime(),createdAt:now.getTime()});
    return {schedules:list,message:`Tolby is following ${a.topic}. It checks the headlines ${a.interval==='hourly'?'every hour':'once a day'} while Talby is running, and speaks up once when a new story is carried by more than one outlet. Only the topic is sent, to Google News.`};
  }
  if(a.op==='watch-folder'){
    if(list.some(x=>x.kind==='folder'&&x.folder===a.folder))return {schedules:list,message:`Talby is already watching your ${FOLDER_NAME[a.folder]} folder.`,unchanged:true};
    list.push({id:crypto.randomUUID(),kind:'folder',folder:a.folder,next:now.getTime()+5000,createdAt:now.getTime()});
    return {schedules:list,message:`Talby will tell you when a new file appears in your ${FOLDER_NAME[a.folder]} folder, checking every minute while it’s running. Only file names are read, never their contents. Say “Stop watching ${FOLDER_NAME[a.folder]}” to stop.`};
  }
  if(a.op==='watch'){
    if(list.filter(x=>x.kind==='watch').length>=LIMITS.watches)throw Object.assign(new Error('You are watching 20 pages. Stop one first.'),{notStarted:true});
    const same=list.find(x=>x.kind==='watch'&&x.url===a.url);
    if(same&&JSON.stringify(same.when||null)===JSON.stringify(a.when||null))return {schedules:list,message:'Talby is already watching that page.',unchanged:true};
    if(same)list.splice(list.indexOf(same),1); // a new price condition replaces the old one
    const item={id:crypto.randomUUID(),kind:'watch',url:a.url,interval:a.interval,...(a.when?{when:a.when}:{}),next:now.getTime()+60000,createdAt:now.getTime()};list.push(item);
    if(a.when?.op==='mentions')return {schedules:list,message:`Talby will check ${new URL(a.url).hostname} ${a.interval==='hourly'?'every hour':'once a day'} and tell you when the page mentions “${a.when.text}”, quoting the sentence it found. Only that page is fetched, and only while Talby is running.`};
    if(a.when)return {schedules:list,message:`Talby will check the price on ${new URL(a.url).hostname} ${a.interval==='hourly'?'every hour':'once a day'} and tell you when it is ${a.when.op} ${formatAmount(a.when.value)}. It reads the first price on the page and tells you which one it found on the first check. Only that page is fetched, and only while Talby is running.`};
    return {schedules:list,message:`Talby will check ${a.url} ${a.interval==='hourly'?'every hour':'once a day'} and tell you when its text changes. Only that page is fetched, and only while Talby is running. Say “Stop watching ${new URL(a.url).hostname}” to stop.`};
  }
  if(list.filter(x=>x.kind!=='watch'&&x.kind!=='topic').length>=LIMITS.schedules)throw Object.assign(new Error('You have 30 scheduled requests. Stop one first.'),{notStarted:true});
  const next=nextOccurrence(a.rule,now);const item={id:crypto.randomUUID(),kind:'request',text:a.text,rule:a.rule,next,createdAt:now.getTime()};list.push(item);
  return {schedules:list,message:`Scheduled: “${a.text}” ${describeRule(a.rule)}. The first run is ${new Date(next).toLocaleString('en-GB',{weekday:'long',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})}. Talby needs to be running, and it only runs requests that change nothing.`};
}
// Clock tick: returns due items and the list with their next times.
function dueSchedules(schedules,now=new Date()){
  const due=[];const list=cleanSchedules(schedules).map(x=>{if(x.next>now.getTime())return x;due.push(x);return {...x,next:x.kind==='folder'?now.getTime()+60000:x.kind==='watch'||x.kind==='topic'?now.getTime()+(x.interval==='hourly'?HOUR:DAY):nextOccurrence(x.rule,now)};});
  return {due,schedules:list};
}
// Page text for change detection: scripts, styles and tags removed, spaces collapsed.
function pageText(html){return String(html||'').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&#39;|&apos;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim().slice(0,200000);}
const digest=text=>crypto.createHash('sha256').update(text).digest('hex');
// Compares a fresh page with the last one seen. Returns {changed, first, hash, summary}.
function compareWatch(previous,html){
  const text=pageText(html),hash=digest(text);
  if(!previous?.hash)return {changed:false,first:true,hash,text};
  if(previous.hash===hash)return {changed:false,first:false,hash,text};
  const before=new Set(String(previous.text||'').split(/(?<=[.!?])\s+/)),added=text.split(/(?<=[.!?])\s+/).filter(x=>x.length>3&&!before.has(x)).slice(0,3);
  return {changed:true,first:false,hash,text,summary:added.length?added.map(x=>x.slice(0,160)).join(' … '):'Some text was removed or reordered.'};
}
// Prices on a page: "€89.99", "89,99 €", "$1,299.00", "EUR 45". The first one is the
// product price on most shop pages; Talby names the one it found so a wrong pick is visible.
const MONEY=/(?:([€$£])\s?(\d{1,3}(?:[.,\s]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)|(\d{1,3}(?:[.,\s]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s?(€|eur\b|usd\b|£|gbp\b)|\b(eur|usd|gbp)\s?(\d+(?:[.,]\d{1,2})?))/i;
function amountOf(raw){
  let v=String(raw).replace(/\s/g,'');
  // "1.299,00" or "89,99": comma is the decimal mark; "1,299.00": the comma groups thousands.
  if(/,\d{1,2}$/.test(v))v=v.replace(/\./g,'').replace(',','.');else v=v.replace(/,/g,'');
  const n=Number(v);return Number.isFinite(n)?n:null;
}
function firstPrice(text){
  const m=MONEY.exec(String(text||''));if(!m)return null;
  const sym=(m[1]||m[4]||m[5]||'').toLowerCase(),raw=m[2]||m[3]||m[6];const amount=amountOf(raw);if(amount===null||amount<=0)return null;
  const currency=sym==='€'||sym==='eur'?'€':sym==='£'||sym==='gbp'?'£':'$';
  return {amount,currency,label:currency+amount.toLocaleString('en-GB',{minimumFractionDigits:amount%1?2:0,maximumFractionDigits:2})};
}
function formatAmount(v){return Number(v).toFixed(v%1?2:0);}
// Price watch: tells only when the condition starts to hold (not on every check while it holds).
function checkPrice(when,text,previous){
  const price=firstPrice(text);if(!price)return {price:null,met:false,notify:false,first:!previous?.price};
  const met=when.op==='below'?price.amount<when.value:price.amount>when.value;
  const was=previous?.price?(when.op==='below'?previous.price.amount<when.value:previous.price.amount>when.value):false;
  return {price,met,notify:met&&!was,first:!previous?.price};
}
// Phrase watch: tells only when the phrase newly appears, and quotes the sentence so you can judge it at a glance.
function checkMention(when,text,previous){
  const needle=String(when.text).toLowerCase(),hay=String(text||''),i=hay.toLowerCase().indexOf(needle);
  const was=typeof previous?.text==='string'?previous.text.toLowerCase().includes(needle):false;
  if(i<0)return {found:false,notify:false,first:!previous,quote:null};
  const start=Math.max(0,Math.max(hay.lastIndexOf('.',i),hay.lastIndexOf('\n',i))+1),endRaw=hay.slice(i).search(/[.\n]/),end=endRaw<0?hay.length:i+endRaw+1;
  const quote=hay.slice(start,end).replace(/\s+/g,' ').trim().slice(0,200);
  return {found:true,notify:!was&&!!previous,first:!previous,quote};
}
// New files in a watched folder: names only, partial downloads and hidden/temporary files ignored.
const PARTIAL=/\.(?:crdownload|part|partial|download|tmp|temp)$|^~\$|^\.|^desktop\.ini$|^thumbs\.db$/i;
function newFiles(previous,names){
  const now=(Array.isArray(names)?names:[]).filter(n=>typeof n==='string'&&!PARTIAL.test(n)).slice(0,2000);
  if(!Array.isArray(previous))return {first:true,added:[],names:now.slice(0,2000)};
  const before=new Set(previous);return {first:false,added:now.filter(n=>!before.has(n)),names:now};
}
module.exports={SAFE,LIMITS,FOLDERS,FOLDER_NAME,newFiles,parseSchedule,validateScheduleStep,cleanSchedules,runSchedule,dueSchedules,pageText,compareWatch,firstPrice,checkPrice,checkMention};
