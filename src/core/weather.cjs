'use strict';
// Weather from Open-Meteo (free, no account). Talby sends only the place name to the
// geocoder and the coordinates to the forecast service, nothing about the person.
// A home place can be remembered so "What's the weather?" needs no city.
function original(t,span){const f=fold(t),at=f.indexOf(span);return at>=0&&f.length===t.length?t.slice(at,at+span.length).replace(/\b\p{Ll}/gu,c=>c.toUpperCase()):span.replace(/\b[a-z]/g,c=>c.toUpperCase());}
const fold=v=>String(v).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const GREEK=/[Ͱ-Ͽ]/;

const CODES={0:['clear sky','καθαρός ουρανός'],1:['mostly clear','σχεδόν αίθριος'],2:['partly cloudy','μερικώς νεφελώδης'],3:['overcast','συννεφιά'],45:['fog','ομίχλη'],48:['freezing fog','παγωμένη ομίχλη'],
  51:['light drizzle','ασθενές ψιλόβροχο'],53:['drizzle','ψιλόβροχο'],55:['heavy drizzle','έντονο ψιλόβροχο'],56:['freezing drizzle','παγωμένο ψιλόβροχο'],57:['freezing drizzle','παγωμένο ψιλόβροχο'],
  61:['light rain','ασθενής βροχή'],63:['rain','βροχή'],65:['heavy rain','έντονη βροχή'],66:['freezing rain','παγωμένη βροχή'],67:['freezing rain','παγωμένη βροχή'],
  71:['light snow','ασθενής χιονόπτωση'],73:['snow','χιονόπτωση'],75:['heavy snow','έντονη χιονόπτωση'],77:['snow grains','χιονόκοκκοι'],
  80:['light showers','ασθενείς μπόρες'],81:['showers','μπόρες'],82:['violent showers','ισχυρές μπόρες'],85:['snow showers','χιονοπτώσεις'],86:['heavy snow showers','έντονες χιονοπτώσεις'],
  95:['thunderstorms','καταιγίδες'],96:['thunderstorms with hail','καταιγίδες με χαλάζι'],99:['thunderstorms with hail','καταιγίδες με χαλάζι']};
const {cityPlace}=require('./city-places.cjs');
const PARTS={morning:[6,12],afternoon:[12,18],evening:[18,23],night:[21,24]};
const PART_WORDS={morning:'morning',afternoon:'afternoon',evening:'evening',tonight:'evening',night:'night',πρωι:'morning',μεσημερι:'afternoon',απογευμα:'afternoon',βραδυ:'evening',αποψε:'evening'};

// “Do I need a jacket?”, “What should I wear?” (CAT-A390): the forecast is only half an answer, so Talby says yes or no.
const ITEMS={coat:/\b(?:jacket|coat|sweater|jumper|hoodie|cardigan)\b/,cold:/\b(?:gloves|scarf|hat|beanie|thermals)\b/,light:/\b(?:shorts|t-?shirt|dress|skirt|sandals)\b/,sun:/\b(?:sun ?glasses|sun ?screen|sun ?cream|cap)\b/};
function clothesItem(s){
  const m=/^(?:(?:should|shall) i (?:wear|take|bring|pack|put on|need)|(?:do|will|would) i need(?: to (?:wear|take|bring))?|can i wear) (?:a |an |my |some |to )?([a-z -]{3,16}?)(?: weather)?(?: (?:today|tomorrow|tonight|outside|now|with me|this (?:morning|afternoon|evening)|(?:today|tomorrow) (?:morning|afternoon|evening|night)|in .{2,40}))*$|^is it ([a-z -]{3,16}) weather(?: .{2,30})?$/.exec(s);
  if(m)return Object.keys(ITEMS).find(k=>ITEMS[k].test(m[1]||m[2]))||null;
  return /^(?:what (?:should|shall|do) i (?:wear|put on)|how should i dress|what (?:clothes|jacket) (?:should|do) i (?:wear|need))(?: (?:today|tomorrow|tonight|outside|this (?:morning|afternoon|evening)|(?:today|tomorrow) (?:morning|afternoon|evening|night)|in .{2,40}))*$/.test(s)?'any':null;
}
function clothesAdvice(item,{low,high,rain,snow,clear}){
  const wet=snow?' Snow is on the way, so wear proper shoes.':rain>=60?' Take an umbrella too.':rain>=30?' An umbrella wouldn’t hurt.':'';
  const layer=low<5?'a warm coat':low<13?'a jacket':low<19?'a light jacket or a jumper':null;
  if(item==='coat')return (layer?`Yes, take ${layer}.`:'No, you won’t need one.')+wet;
  if(item==='cold')return (low<4?'Yes, it’s cold enough.':low<9?'It would be nice to have, but you can manage without.':'No, it’s too warm for that.')+wet;
  if(item==='light')return (high>=24&&low>=15?'Yes, it’s warm enough.':high>=20?'In the middle of the day, yes. Take something for later.':'No, it’s too cold for that.')+wet;
  if(item==='sun')return clear?'Yes, expect some sun.':'You probably won’t need it. There’s not much sun.';
  return (layer?`Wear ${layer}.`:high>=27?'Dress light. It’s hot.':'A T-shirt or a shirt is fine.')+wet;
}
function parseWeatherCommand(clean){
  if(typeof clean!=='string')return null;
  const t=clean.trim().replace(/[.!?;]+$/,''),s=fold(t);let m;
  if((m=t.match(/^(?:my (?:city|town|location|home) is|i live in|set my (?:city|town|location|weather location) to|remember (?:that )?i(?:'m| am) in) (.{2,60})$/i))||(m=t.match(/^(?:μ[εέ]νω (?:στην|στο|στη|στον)|η π[οό]λη μου ε[ιί]ναι (?:η )?) ?(.{2,60})$/i)))return {type:'weather',op:'home',place:m[1].trim()};
  // "cold", "hot" only count as weather in a question ("how cold is it in Berlin"), not "I am cold".
  const weatherish=/\b(?:weather|forecast|temperature|rain|raining|snow|snowing|sunny|umbrella)\b|καιρο|καιρος|προγνωση|θερμοκρασια|βροχη|βρεξει|βρεχει|χιονι|χιονισει|ομπρελα/.test(s)||/^(?:how (?:cold|hot|warm)|is it (?:cold|hot|warm)|will it be (?:cold|hot|warm))\b|^(?:κανει|θα κανει) (?:κρυο|ζεστη)|^ποσους βαθμους (?:εχει|κανει|θα εχει|θα κανει)|^(?:do|will) i need (?:a |an |my )?(?:jacket|coat|sweater|jumper|hoodie|scarf|sunscreen|sunglasses)\b/.test(s);
  const sunQuestion=/^(?:(?:when|what time)(?: is| does| will| do)?(?: the)? (?:sun ?rise|sun ?set|sun (?:rise|set|go down|come up))|sun ?(?:rise|set)(?: time)?)(?: (?:today|tomorrow|tonight|in [a-z ]{2,40}|here))*$/.test(s);
  const clothes=clothesItem(s);
  if(!weatherish&&!sunQuestion&&!clothes)return null;
  // Questions about the weather word itself go to the AI ("what is weather?", "explain rain").
  if(/^(?:what is|what's|explain|define|why does it|why is it|how does)\b(?! the weather| it going| the forecast| (?:the )?temperature (?:outside|out there|right now|now|like))/.test(s)&&!/(?:today|tomorrow|tonight|weekend|this week|in [a-z])/.test(s))return null;
  if(/^(?:write|make|create|compose|draw)\b/.test(s))return null;
  const day=/tomorrow|αυριο/.test(s)?'tomorrow':/this week|the week|week ahead|weekly|next (?:few|7|seven) days|weekend|εβδομαδα|σαββατοκυριακο|επομενες μερες/.test(s)?'week':'today';
  const partKey=Object.keys(PART_WORDS).find(k=>new RegExp(`(?:^|\\s)${k}(?:\\s|$)`).test(s));
  const question=/sun ?rise|sun ?set|when does the sun|dawn|dusk|first light|golden hour/.test(s)?'sun':/rain|raining|umbrella|βροχη|βρεξει|βρεχει|ομπρελα/.test(s)?'rain':/snow|χιον/.test(s)?'snow':/temperature|(?:how|is it|will it be) (?:hot|cold|warm)|θερμοκρασια|ποσους βαθμους/.test(s)?'temperature':'general';
  // A place after "in", "at", "for", or Greek "στην/στο/στη/στον".
  let place=null;
  const pm=t.match(/\b(?:in|at|for) ((?:[A-ZΆ-ΏΑ-Ϋ][\p{L}'’.-]*)(?:[ -](?:[A-ZΆ-ΏΑ-Ϋ][\p{L}'’.-]*|de|del|la|upon|on|am))*)/u)||t.match(/(?:στην|στη|στο|στον|για την|για το|για τη) ([Ά-Ϋ][\p{L}'’.-]*(?: [Ά-Ϋ][\p{L}'’.-]*)*)/u);
  if(pm&&!/^(?:the|this|today|tomorrow)$/i.test(pm[1]))place=pm[1].trim();
  // Typed requests are often lower case: "weather in london", "london weather", "weather new york tomorrow".
  if(!place){
    // "Check the weather", "show me Paris weather": the words around the place are not the place.
    const s=fold(t).replace(/^(?:(?:please|can you|could you|check|show|tell|give|get|see|look up|pull up|bring up|open|read|find|me|us|out|on|the(?! hague\b)|a|my|our|today's|tomorrow's|tonight's|this week's|current|latest|local|right now's) )+/,'').replace(/^(weather|forecast) right now$/,'$1');
    const STOP='(?:today|tomorrow|tonight|now|right now|this|next|on|at|in|for|during|over|the (?:morning|afternoon|evening|night|weekend|week)|morning|afternoon|evening|night|weekend|please)';
    const lower=s.match(new RegExp(`\\b(?:in|at|for) ([a-z][a-z'.-]*(?: [a-z][a-z'.-]*){0,3}?)(?= ${STOP}\\b|$)`))||s.match(new RegExp(`^(?:what(?:'s| is) the )?(?:weather|forecast|temperature)(?: like)? ([a-z][a-z'.-]*(?: [a-z][a-z'.-]*){0,3}?)(?= ${STOP}\\b|$)`))||s.match(/^([a-z][a-z'.-]*(?: [a-z][a-z'.-]*){0,2}) (?:weather|forecast)(?: (?:today|tomorrow|tonight|this week))?$/);
    const word=lower&&lower[1].trim();
    if(word&&!/^(?:the|a|an|my|here|there|it|this|that|today|tomorrow|tonight|now|general|like|the (?:morning|afternoon|evening|night|week|weekend)|(?:an?|\d+|one|two|few) (?:hours?|minutes?|days?)|what(?:'s| is)(?: the)?|how(?:'s| is)(?: the)?|current|local|outside)$/.test(word)&&!/^(?:what|how|is|will|does|do|should)\b/.test(word)&&!/\b(?:weather|forecast|rain|snow|umbrella|jacket|coat)\b/.test(word))
      place=original(t,word);
  }
  if(clothes)return {type:'weather',op:'forecast',day:day==='week'?'today':day,question:'clothes',item:clothes,...(partKey?{part:PART_WORDS[partKey]}:{}),...(place?{place:place.slice(0,60)}:{})};
  return {type:'weather',op:'forecast',day,question,...(partKey?{part:PART_WORDS[partKey]}:{}),...(place?{place:place.slice(0,60)}:{})};
}

function validateWeatherStep(step){
  if(!step||step.type!=='weather')return null;
  const keys=Object.keys(step).filter(k=>k!=='type');
  const place=v=>typeof v==='string'&&v.trim().length>=2&&v.length<=60&&!/[\x00-\x1f<>{}]/.test(v);
  if(step.op==='home'){if(keys.some(k=>!['op','place'].includes(k))||!place(step.place))throw new Error('Name a city in up to 60 characters.');return {type:'weather',op:'home',place:step.place.trim()};}
  if(step.op!=='forecast'||keys.some(k=>!['op','day','question','part','place','item'].includes(k)))throw new Error('Invalid weather request.');
  if(!['today','tomorrow','week'].includes(step.day)||!['general','rain','snow','temperature','sun','clothes'].includes(step.question)||(step.question==='clothes')!==(step.item!==undefined)||step.item!==undefined&&step.item!=='any'&&!Object.hasOwn(ITEMS,step.item)||step.part!==undefined&&!Object.hasOwn(PARTS,step.part)||step.place!==undefined&&!place(step.place))throw new Error('Invalid weather request.');
  return {type:'weather',op:'forecast',day:step.day,question:step.question,...(step.item?{item:step.item}:{}),...(step.part?{part:step.part}:{}),...(step.place?{place:step.place.trim()}:{})};
}

// One slow answer shouldn't make Talby slow or fail: if the weather service hasn't answered
// within HEDGE_MS, a second identical request starts and whichever answers first wins.
// Everything stops after LIMIT_MS, and the person's cancel stops both at once.
const HEDGE_MS=2500,LIMIT_MS=9000;
const unreachable=()=>Object.assign(new Error('The weather service didn’t answer. Check the internet connection and try again.'),{notStarted:true,code:'network'});
async function getJSON(fetchFn,url,signal,{hedgeMs=HEDGE_MS,limitMs=LIMIT_MS}={}){
  signal?.throwIfAborted();
  const stop=new AbortController();const limit=AbortSignal.timeout(limitMs);
  const all=AbortSignal.any([stop.signal,limit,...(signal?[signal]:[])]);
  const attempt=async()=>{const res=await fetchFn(url,{signal:all,headers:{accept:'application/json'}});
    if(!res.ok)throw Object.assign(new Error(`The weather service answered with an error (${res.status}). Try again later.`),{notStarted:true,code:'network',status:res.status});
    return res.json();};
  let timer;
  try{
    return await new Promise((resolve,reject)=>{
      let pending=0,lastError=null,second=false;
      const start=()=>{pending++;attempt().then(resolve,error=>{lastError=error;if(--pending===0&&(second||error.status))reject(error);else if(pending===0&&!second){second=true;clearTimeout(timer);start();}});};
      start();
      timer=setTimeout(()=>{if(!second){second=true;start();}},hedgeMs);
      all.addEventListener('abort',()=>reject(lastError?.status?lastError:all.reason),{once:true});
    });
  }catch(error){
    if(signal?.aborted)throw signal.reason instanceof Error?signal.reason:error;
    if(error?.status)throw error;
    throw unreachable();
  }finally{clearTimeout(timer);stop.abort();}
}
// Places found this session, so “weather in Athens” asked twice needs one request, not two.
const places=new Map();
async function geocode(name,{fetch:fetchFn,signal,greek}){
  const known=greek?null:cityPlace(name);if(known)return known;
  const key=(greek?'el:':'en:')+name.normalize('NFC').toLowerCase().trim();if(places.has(key))return places.get(key);
  const url='https://geocoding-api.open-meteo.com/v1/search?count=1&format=json&language='+(greek?'el':'en')+'&name='+encodeURIComponent(name);
  const data=await getJSON(fetchFn,url,signal);const hit=data?.results?.[0];
  if(!hit||!Number.isFinite(hit.latitude)||!Number.isFinite(hit.longitude))throw Object.assign(new Error(greek?`Δεν βρήκα το μέρος «${name}».`:`I couldn’t find a place called “${name}”.`),{notStarted:true,code:'not_found'});
  const place={name:String(hit.name).slice(0,80),country:String(hit.country||'').slice(0,60),lat:hit.latitude,lon:hit.longitude};
  if(places.size>=50)places.delete(places.keys().next().value);places.set(key,place);return place;
}

const round=n=>Math.round(n);
function summarize(a,place,data,{greek,now=Date.now()}){
  const L=(en,el)=>greek?el:en;const desc=c=>(CODES[c]||['mixed weather','μεταβλητός καιρός'])[greek?1:0];
  const where=place.name+(place.country?`, ${place.country}`:'');
  const d=data.daily,h=data.hourly;if(!d?.time?.length||!h?.time?.length)throw new Error('The weather service sent an incomplete forecast.');
  const dayIndex=a.day==='tomorrow'?1:0,date=d.time[dayIndex];
  if(a.day==='week'){
    const lines=d.time.slice(0,7).map((day,i)=>{const label=new Date(day+'T12:00').toLocaleDateString(greek?'el-GR':'en-GB',{weekday:'short',day:'numeric'});return `${label}: ${desc(d.weather_code[i])}, ${round(d.temperature_2m_min[i])}–${round(d.temperature_2m_max[i])}°C, ${L('rain','βροχή')} ${d.precipitation_probability_max[i]??0}%`;});
    return `${L('Next 7 days in','Οι επόμενες 7 μέρες,')} ${where}:\n${lines.join('\n')}`;
  }
  // “Will it rain today?” in the evening is about the rest of the day, not the shower this morning. The hour is the place’s own.
  const here=Number.isFinite(data.utc_offset_seconds)?new Date(now+data.utc_offset_seconds*1000).toISOString():'',hourNow=a.day==='today'&&here.startsWith(date)?Number(here.slice(11,13)):null;
  const all=h.time.map((iso,i)=>({iso,hour:Number(iso.slice(11,13)),i})).filter(x=>x.iso.startsWith(date)&&(!a.part||x.hour>=PARTS[a.part][0]&&x.hour<PARTS[a.part][1]));
  if(!all.length)throw new Error('The weather service sent an incomplete forecast.');
  const ahead=hourNow===null?all:all.filter(x=>x.hour>=hourNow),hours=ahead.length?ahead:all;
  const temps=hours.map(x=>h.temperature_2m[x.i]),rain=Math.max(...hours.map(x=>h.precipitation_probability[x.i]??0));
  const codes=hours.map(x=>h.weather_code[x.i]),worst=Math.max(...codes);
  const when=(a.day==='tomorrow'?L('Tomorrow','Αύριο'):L('Today','Σήμερα'))+(a.part?' '+L({morning:'morning',afternoon:'afternoon',evening:'evening',night:'night'}[a.part],{morning:'το πρωί',afternoon:'το απόγευμα',evening:'το βράδυ',night:'τη νύχτα'}[a.part]):'');
  const nowRow=hourNow===null||a.part?null:h.time.indexOf(`${date}T${String(hourNow).padStart(2,'0')}:00`),nowTemp=nowRow>=0&&nowRow!==null&&Number.isFinite(h.temperature_2m[nowRow])?round(h.temperature_2m[nowRow]):null;
  const low=round(Math.min(...temps)),high=round(Math.max(...temps)),range=low===high?`${low}°C`:`${low}–${high}°C`;
  if(a.question==='sun'){
    const rise=d.sunrise?.[dayIndex],set=d.sunset?.[dayIndex];
    if(!rise||!set)throw new Error('This weather service didn’t send sunrise and sunset times. Try again in a moment.');
    return `${a.day==='tomorrow'?L('Tomorrow','Αύριο'):L('Today','Σήμερα')} ${L('in','στην περιοχή')} ${where}: ${L('sunrise','ανατολή')} ${rise.slice(11,16)}, ${L('sunset','δύση')} ${set.slice(11,16)}.`;
  }
  if(a.question==='rain'){
    const verdict=rain>=60?L('Yes, rain is likely','Ναι, πιθανότατα θα βρέξει'):rain>=30?L('Maybe: there’s some chance of rain','Ίσως: υπάρχει κάποια πιθανότητα βροχής'):L('Rain is unlikely','Δεν φαίνεται να βρέχει');
    return `${verdict}. ${when} ${L('in','στην περιοχή')} ${where}: ${L('chance of rain up to','πιθανότητα βροχής έως')} ${rain}%, ${desc(worst)}, ${range}.`;
  }
  if(a.question==='clothes'){
    return `${clothesAdvice(a.item,{low:Math.min(...temps),high:Math.max(...temps),rain,snow:codes.some(c=>[71,73,75,77,85,86].includes(c)),clear:codes.some(c=>c<=2)})} ${when} in ${where}: ${desc(worst)}, ${range}.`;
  }
  if(a.question==='snow'){const snow=codes.some(c=>[71,73,75,77,85,86].includes(c));return `${snow?L('Snow is forecast','Προβλέπεται χιόνι'):L('No snow is forecast','Δεν προβλέπεται χιόνι')}. ${when}, ${where}: ${desc(worst)}, ${range}.`;}
  return `${when}, ${where}: ${desc(worst)}, ${range}${nowTemp===null?'':L(`, now ${nowTemp}°C`,`, τώρα ${nowTemp}°C`)}, ${L('chance of rain up to','πιθανότητα βροχής έως')} ${rain}%.`;
}

// home: the saved place {name,country,lat,lon} or null. saveHome(place) stores a new one.
async function runWeather(action,{fetch:fetchFn,home,saveHome,signal,greek=false}){
  const a=validateWeatherStep(action);
  if(a.op==='home'){
    const place=await geocode(a.place,{fetch:fetchFn,signal,greek});await saveHome(place);
    return {message:greek?`Θα χρησιμοποιώ ${place.name}${place.country?', '+place.country:''} για τον καιρό.`:`Got it. I’ll use ${place.name}${place.country?', '+place.country:''} for the weather.`,kind:'weather',evidence:{state:'verified',method:'local-state'}};
  }
  if(!a.place&&!home)throw Object.assign(new Error(greek?'Για ποια πόλη; Πες «καιρός στην Αθήνα» ή «μένω στην Αθήνα» για να τη θυμάμαι.':'Which city? Say “weather in Athens”, or “My city is Athens” so I remember it.'),{notStarted:true,code:'clarify'});
  // Once the place is known, the backup is asked for that position: by name alone it answered with Athens in the USA.
  let found=a.place?null:home;
  const primary=async()=>{
    const place=found=a.place?await geocode(a.place,{fetch:fetchFn,signal,greek}):home;
    const url=`https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&hourly=temperature_2m,precipitation_probability,weather_code&daily=sunrise,sunset,weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=7`;
    const data=await getJSON(fetchFn,url,signal);
    return {message:summarize(a,place,data,{greek})+(greek?'\nΠηγή: Open-Meteo.':'\nSource: Open-Meteo.'),kind:'weather',evidence:{state:'verified',method:'open-meteo'}};
  };
  const backup=async()=>{
    const at=found,query=at?`${at.lat},${at.lon}`:a.place;
    const raw=await getJSON(fetchFn,`https://wttr.in/${encodeURIComponent(query)}?format=j1`,signal,{hedgeMs:BACKUP_HEDGE_MS,limitMs:BACKUP_LIMIT_MS});
    const {place,data}=fromWttr(raw,at);
    const days=data.daily.time.length,short=a.day==='week'&&days<7;
    return {message:summarize(a,place,data,{greek}).replace(/^Next 7 days/,short?`Next ${days} days`:'Next 7 days').replace(/^Οι επόμενες 7 μέρες/,short?`Οι επόμενες ${days} μέρες`:'Οι επόμενες 7 μέρες')+(greek?'\nΠηγή: wttr.in (το Open-Meteo δεν απάντησε).':'\nSource: wttr.in (Open-Meteo didn’t answer).'),kind:'weather',evidence:{state:'verified',method:'wttr.in'}};
  };
  return withBackup(primary,backup,{after:BACKUP_AFTER_MS,signal});
}

// A second, independent weather service for when Open-Meteo can't be reached or is failing.
// It starts after BACKUP_AFTER_MS without an answer, or at once when Open-Meteo fails; the
// first good answer wins, Open-Meteo is preferred, and nothing takes longer than about 9 s.
const BACKUP_AFTER_MS=3500,BACKUP_HEDGE_MS=2000,BACKUP_LIMIT_MS=5500;
function withBackup(primary,backup,{after,signal}){
  return new Promise((resolve,reject)=>{
    let done=false,backupRun=null,primaryError=null,backupError=null,primaryDone=false;
    const finish=(fn,value)=>{if(!done){done=true;clearTimeout(timer);fn(value);}};
    const fallBack=()=>{if(done||backupRun||signal?.aborted)return;backupRun=backup().then(r=>finish(resolve,r),e=>{backupError=e;if(primaryDone)finish(reject,primaryError);});};
    const timer=setTimeout(fallBack,after);
    primary().then(r=>finish(resolve,r),e=>{primaryDone=true;primaryError=e;
      // Only a service problem moves on to the backup; an unknown place, a missing city or a cancel is the answer.
      if(e?.code!=='network'||signal?.aborted)return finish(reject,e);
      if(backupError)return finish(reject,e);
      fallBack();if(!backupRun)finish(reject,e);});
  });
}
// wttr.in (World Weather Online codes, 3-hourly) reshaped into the Open-Meteo form summarize() reads.
const WWO={113:0,116:2,119:3,122:3,143:45,248:45,260:48,176:61,263:51,266:51,281:56,284:57,293:61,296:61,299:63,302:63,305:65,308:65,311:66,314:67,353:61,356:63,359:65,
  179:71,182:66,185:56,227:73,230:75,317:66,320:73,323:71,326:71,329:73,332:73,335:75,338:75,350:77,362:66,365:66,368:71,371:75,374:77,377:77,200:95,386:95,389:95,392:95,395:95};
function fromWttr(raw,home){
  const area=raw?.nearest_area?.[0],days=Array.isArray(raw?.weather)?raw.weather.slice(0,7):[];
  const num=v=>{const n=Number(v);if(!Number.isFinite(n))throw new Error('The weather service sent an incomplete forecast.');return n;};
  if(!days.length||days.some(d=>!/^\d{4}-\d\d-\d\d$/.test(d?.date||'')||!Array.isArray(d.hourly)||!d.hourly.length))throw new Error('The weather service sent an incomplete forecast.');
  const hourly={time:[],temperature_2m:[],precipitation_probability:[],weather_code:[]},daily={time:[],weather_code:[],temperature_2m_max:[],temperature_2m_min:[],precipitation_probability_max:[]};
  for(const d of days){
    const hours=d.hourly.map(h=>({hour:Math.floor(num(h.time)/100),temp:num(h.tempC),rain:Math.max(num(h.chanceofrain??0),num(h.chanceofsnow??0)),code:WWO[num(h.weatherCode)]??3}));
    for(const h of hours){hourly.time.push(`${d.date}T${String(h.hour).padStart(2,'0')}:00`);hourly.temperature_2m.push(h.temp);hourly.precipitation_probability.push(h.rain);hourly.weather_code.push(h.code);}
    daily.time.push(d.date);daily.weather_code.push(Math.max(...hours.map(h=>h.code)));daily.temperature_2m_max.push(num(d.maxtempC));daily.temperature_2m_min.push(num(d.mintempC));daily.precipitation_probability_max.push(Math.max(...hours.map(h=>h.rain)));
  }
  const place=home||{name:String(area?.areaName?.[0]?.value||'').slice(0,80),country:String(area?.country?.[0]?.value||'').slice(0,60)};
  if(!place.name)throw new Error('The weather service sent an incomplete forecast.');
  return {place,data:{hourly,daily}};
}

module.exports={getJSON,withBackup,fromWttr,parseWeatherCommand,validateWeatherStep,runWeather,CODES,GREEK};
