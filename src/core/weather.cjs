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
const PARTS={morning:[6,12],afternoon:[12,18],evening:[18,23],night:[21,24]};
const PART_WORDS={morning:'morning',afternoon:'afternoon',evening:'evening',tonight:'evening',night:'night',πρωι:'morning',μεσημερι:'afternoon',απογευμα:'afternoon',βραδυ:'evening',αποψε:'evening'};

function parseWeatherCommand(clean){
  if(typeof clean!=='string')return null;
  const t=clean.trim().replace(/[.!?;]+$/,''),s=fold(t);let m;
  if((m=t.match(/^(?:my (?:city|town|location|home) is|i live in|set my (?:city|town|location|weather location) to|remember (?:that )?i(?:'m| am) in) (.{2,60})$/i))||(m=t.match(/^(?:μ[εέ]νω (?:στην|στο|στη|στον)|η π[οό]λη μου ε[ιί]ναι (?:η )?) ?(.{2,60})$/i)))return {type:'weather',op:'home',place:m[1].trim()};
  // "cold", "hot" only count as weather in a question ("how cold is it in Berlin"), not "I am cold".
  const weatherish=/\b(?:weather|forecast|temperature|rain|raining|snow|snowing|sunny|umbrella)\b|καιρο|καιρος|προγνωση|θερμοκρασια|βροχη|βρεξει|βρεχει|χιονι|χιονισει|ομπρελα/.test(s)||/^(?:how (?:cold|hot|warm)|is it (?:cold|hot|warm)|will it be (?:cold|hot|warm))\b|^(?:κανει|θα κανει) (?:κρυο|ζεστη)|^ποσους βαθμους (?:εχει|κανει|θα εχει|θα κανει)|^(?:do|will) i need (?:a |an |my )?(?:jacket|coat|sweater|jumper|hoodie|scarf|sunscreen|sunglasses)\b/.test(s);
  if(!weatherish)return null;
  // Questions about the weather word itself go to the AI ("what is weather?", "explain rain").
  if(/^(?:what is|what's|explain|define|why does it|why is it|how does)\b(?! the weather| it going| the forecast)/.test(s)&&!/(?:today|tomorrow|tonight|weekend|this week|in [a-z])/.test(s))return null;
  if(/^(?:write|make|create|compose|draw)\b/.test(s))return null;
  const day=/tomorrow|αυριο/.test(s)?'tomorrow':/this week|the week|week ahead|weekly|next (?:few|7|seven) days|weekend|εβδομαδα|σαββατοκυριακο|επομενες μερες/.test(s)?'week':'today';
  const partKey=Object.keys(PART_WORDS).find(k=>new RegExp(`(?:^|\\s)${k}(?:\\s|$)`).test(s));
  const question=/rain|raining|umbrella|βροχη|βρεξει|βρεχει|ομπρελα/.test(s)?'rain':/snow|χιον/.test(s)?'snow':/temperature|(?:how|is it|will it be) (?:hot|cold|warm)|θερμοκρασια|ποσους βαθμους/.test(s)?'temperature':'general';
  // A place after "in", "at", "for", or Greek "στην/στο/στη/στον".
  let place=null;
  const pm=t.match(/\b(?:in|at|for) ((?:[A-ZΆ-ΏΑ-Ϋ][\p{L}'’.-]*)(?:[ -](?:[A-ZΆ-ΏΑ-Ϋ][\p{L}'’.-]*|de|del|la|upon|on|am))*)/u)||t.match(/(?:στην|στη|στο|στον|για την|για το|για τη) ([Ά-Ϋ][\p{L}'’.-]*(?: [Ά-Ϋ][\p{L}'’.-]*)*)/u);
  if(pm&&!/^(?:the|this|today|tomorrow)$/i.test(pm[1]))place=pm[1].trim();
  // Typed requests are often lower case: "weather in london", "london weather", "weather new york tomorrow".
  if(!place){
    const STOP='(?:today|tomorrow|tonight|now|right now|this|next|on|at|in|for|during|over|the (?:morning|afternoon|evening|night|weekend|week)|morning|afternoon|evening|night|weekend|please)';
    const lower=s.match(new RegExp(`\\b(?:in|at|for) ([a-z][a-z'.-]*(?: [a-z][a-z'.-]*){0,3}?)(?= ${STOP}\\b|$)`))||s.match(new RegExp(`^(?:what(?:'s| is) the )?(?:weather|forecast|temperature)(?: like)? ([a-z][a-z'.-]*(?: [a-z][a-z'.-]*){0,3}?)(?= ${STOP}\\b|$)`))||s.match(/^([a-z][a-z'.-]*(?: [a-z][a-z'.-]*){0,2}) (?:weather|forecast)(?: (?:today|tomorrow|tonight|this week))?$/);
    const word=lower&&lower[1].trim();
    if(word&&!/^(?:the|a|an|my|here|there|it|this|that|today|tomorrow|tonight|now|general|like|the (?:morning|afternoon|evening|night|week|weekend)|(?:an?|\d+|one|two|few) (?:hours?|minutes?|days?)|what(?:'s| is)(?: the)?|how(?:'s| is)(?: the)?|current|local|outside)$/.test(word)&&!/^(?:what|how|is|will|does|do|should)\b/.test(word)&&!/\b(?:weather|forecast|rain|snow|umbrella|jacket|coat)\b/.test(word))
      place=original(t,word);
  }
  return {type:'weather',op:'forecast',day,question,...(partKey?{part:PART_WORDS[partKey]}:{}),...(place?{place:place.slice(0,60)}:{})};
}

function validateWeatherStep(step){
  if(!step||step.type!=='weather')return null;
  const keys=Object.keys(step).filter(k=>k!=='type');
  const place=v=>typeof v==='string'&&v.trim().length>=2&&v.length<=60&&!/[\x00-\x1f<>{}]/.test(v);
  if(step.op==='home'){if(keys.some(k=>!['op','place'].includes(k))||!place(step.place))throw new Error('Name a city in up to 60 characters.');return {type:'weather',op:'home',place:step.place.trim()};}
  if(step.op!=='forecast'||keys.some(k=>!['op','day','question','part','place'].includes(k)))throw new Error('Invalid weather request.');
  if(!['today','tomorrow','week'].includes(step.day)||!['general','rain','snow','temperature'].includes(step.question)||step.part!==undefined&&!Object.hasOwn(PARTS,step.part)||step.place!==undefined&&!place(step.place))throw new Error('Invalid weather request.');
  return {type:'weather',op:'forecast',day:step.day,question:step.question,...(step.part?{part:step.part}:{}),...(step.place?{place:step.place.trim()}:{})};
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
  const key=(greek?'el:':'en:')+name.normalize('NFC').toLowerCase().trim();if(places.has(key))return places.get(key);
  const url='https://geocoding-api.open-meteo.com/v1/search?count=1&format=json&language='+(greek?'el':'en')+'&name='+encodeURIComponent(name);
  const data=await getJSON(fetchFn,url,signal);const hit=data?.results?.[0];
  if(!hit||!Number.isFinite(hit.latitude)||!Number.isFinite(hit.longitude))throw Object.assign(new Error(greek?`Δεν βρήκα το μέρος «${name}».`:`I couldn’t find a place called “${name}”.`),{notStarted:true,code:'not_found'});
  const place={name:String(hit.name).slice(0,80),country:String(hit.country||'').slice(0,60),lat:hit.latitude,lon:hit.longitude};
  if(places.size>=50)places.delete(places.keys().next().value);places.set(key,place);return place;
}

const round=n=>Math.round(n);
function summarize(a,place,data,{greek}){
  const L=(en,el)=>greek?el:en;const desc=c=>(CODES[c]||['mixed weather','μεταβλητός καιρός'])[greek?1:0];
  const where=place.name+(place.country?`, ${place.country}`:'');
  const d=data.daily,h=data.hourly;if(!d?.time?.length||!h?.time?.length)throw new Error('The weather service sent an incomplete forecast.');
  const dayIndex=a.day==='tomorrow'?1:0,date=d.time[dayIndex];
  if(a.day==='week'){
    const lines=d.time.slice(0,7).map((day,i)=>{const label=new Date(day+'T12:00').toLocaleDateString(greek?'el-GR':'en-GB',{weekday:'short',day:'numeric'});return `${label}: ${desc(d.weather_code[i])}, ${round(d.temperature_2m_min[i])}–${round(d.temperature_2m_max[i])}°C, ${L('rain','βροχή')} ${d.precipitation_probability_max[i]??0}%`;});
    return `${L('Next 7 days in','Οι επόμενες 7 μέρες,')} ${where}:\n${lines.join('\n')}`;
  }
  const hours=h.time.map((iso,i)=>({iso,hour:Number(iso.slice(11,13)),i})).filter(x=>x.iso.startsWith(date)&&(!a.part||x.hour>=PARTS[a.part][0]&&x.hour<PARTS[a.part][1]));
  if(!hours.length)throw new Error('The weather service sent an incomplete forecast.');
  const temps=hours.map(x=>h.temperature_2m[x.i]),rain=Math.max(...hours.map(x=>h.precipitation_probability[x.i]??0));
  const codes=hours.map(x=>h.weather_code[x.i]),worst=Math.max(...codes);
  const when=(a.day==='tomorrow'?L('Tomorrow','Αύριο'):L('Today','Σήμερα'))+(a.part?' '+L({morning:'morning',afternoon:'afternoon',evening:'evening',night:'night'}[a.part],{morning:'το πρωί',afternoon:'το απόγευμα',evening:'το βράδυ',night:'τη νύχτα'}[a.part]):'');
  const range=`${round(Math.min(...temps))}–${round(Math.max(...temps))}°C`;
  if(a.question==='rain'){
    const verdict=rain>=60?L('Yes, rain is likely','Ναι, πιθανότατα θα βρέξει'):rain>=30?L('Maybe: there’s some chance of rain','Ίσως: υπάρχει κάποια πιθανότητα βροχής'):L('Rain is unlikely','Δεν φαίνεται να βρέχει');
    return `${verdict}. ${when} ${L('in','στην περιοχή')} ${where}: ${L('chance of rain up to','πιθανότητα βροχής έως')} ${rain}%, ${desc(worst)}, ${range}.`;
  }
  if(a.question==='snow'){const snow=codes.some(c=>[71,73,75,77,85,86].includes(c));return `${snow?L('Snow is forecast','Προβλέπεται χιόνι'):L('No snow is forecast','Δεν προβλέπεται χιόνι')}. ${when}, ${where}: ${desc(worst)}, ${range}.`;}
  return `${when}, ${where}: ${desc(worst)}, ${range}, ${L('chance of rain up to','πιθανότητα βροχής έως')} ${rain}%.`;
}

// home: the saved place {name,country,lat,lon} or null. saveHome(place) stores a new one.
async function runWeather(action,{fetch:fetchFn,home,saveHome,signal,greek=false}){
  const a=validateWeatherStep(action);
  if(a.op==='home'){
    const place=await geocode(a.place,{fetch:fetchFn,signal,greek});await saveHome(place);
    return {message:greek?`Θα χρησιμοποιώ ${place.name}${place.country?', '+place.country:''} για τον καιρό.`:`Got it. I’ll use ${place.name}${place.country?', '+place.country:''} for the weather.`,kind:'weather',evidence:{state:'verified',method:'local-state'}};
  }
  const place=a.place?await geocode(a.place,{fetch:fetchFn,signal,greek}):home;
  if(!place)throw Object.assign(new Error(greek?'Για ποια πόλη; Πες «καιρός στην Αθήνα» ή «μένω στην Αθήνα» για να τη θυμάμαι.':'Which city? Say “weather in Athens”, or “My city is Athens” so I remember it.'),{notStarted:true,code:'clarify'});
  const url=`https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&hourly=temperature_2m,precipitation_probability,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=7`;
  const data=await getJSON(fetchFn,url,signal);
  return {message:summarize(a,place,data,{greek})+(greek?'\nΠηγή: Open-Meteo.':'\nSource: Open-Meteo.'),kind:'weather',evidence:{state:'verified',method:'open-meteo'}};
}

module.exports={getJSON,parseWeatherCommand,validateWeatherStep,runWeather,CODES,GREEK};
