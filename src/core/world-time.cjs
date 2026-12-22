'use strict';
const {clockOf}=require('./clock.cjs');
// Time between places, worked out on this PC: "10 am London time in Athens", "what time is it in New York and Tokyo",
// "is it too late to call Sydney?" (CAT-A376). Windows' own time-zone rules decide, so summer time is right on any date.
const {CITIES}=require('./world-cities.cjs');

// Countries on one clock, and the names people use for a zone. The label is how Talby says it back.
const ONE_ZONE={
  uk:'Europe/London','united kingdom':'Europe/London',britain:'Europe/London','great britain':'Europe/London',england:'Europe/London',scotland:'Europe/London',wales:'Europe/London',ireland:'Europe/Dublin',portugal:'Europe/Lisbon',iceland:'Atlantic/Reykjavik',
  france:'Europe/Paris',germany:'Europe/Berlin',spain:'Europe/Madrid',italy:'Europe/Rome',netherlands:'Europe/Amsterdam',holland:'Europe/Amsterdam',belgium:'Europe/Brussels',austria:'Europe/Vienna',switzerland:'Europe/Zurich',sweden:'Europe/Stockholm',norway:'Europe/Oslo',denmark:'Europe/Copenhagen','czech republic':'Europe/Prague',czechia:'Europe/Prague',poland:'Europe/Warsaw',hungary:'Europe/Budapest',croatia:'Europe/Zagreb',serbia:'Europe/Belgrade',albania:'Europe/Tirane',malta:'Europe/Malta',luxembourg:'Europe/Luxembourg',
  greece:'Europe/Athens',bulgaria:'Europe/Sofia',romania:'Europe/Bucharest',finland:'Europe/Helsinki',ukraine:'Europe/Kyiv',turkey:'Europe/Istanbul',estonia:'Europe/Tallinn',latvia:'Europe/Riga',lithuania:'Europe/Vilnius',
  egypt:'Africa/Cairo','south africa':'Africa/Johannesburg','cape town':'Africa/Johannesburg',nigeria:'Africa/Lagos',kenya:'Africa/Nairobi',morocco:'Africa/Casablanca',israel:'Asia/Jerusalem',qatar:'Asia/Qatar',doha:'Asia/Qatar',uae:'Asia/Dubai','saudi arabia':'Asia/Riyadh',iran:'Asia/Tehran',
  pakistan:'Asia/Karachi',lahore:'Asia/Karachi',bangladesh:'Asia/Dhaka',nepal:'Asia/Kathmandu','sri lanka':'Asia/Colombo',thailand:'Asia/Bangkok',vietnam:'Asia/Ho_Chi_Minh',hanoi:'Asia/Ho_Chi_Minh',malaysia:'Asia/Kuala_Lumpur',bali:'Asia/Makassar',china:'Asia/Shanghai',taiwan:'Asia/Taipei',philippines:'Asia/Manila','south korea':'Asia/Seoul',korea:'Asia/Seoul',japan:'Asia/Tokyo',kyoto:'Asia/Tokyo',
  'new zealand':'Pacific/Auckland',wellington:'Pacific/Auckland',argentina:'America/Argentina/Buenos_Aires',colombia:'America/Bogota',peru:'America/Lima',
  philadelphia:'America/New_York',atlanta:'America/New_York',florida:'America/New_York',orlando:'America/New_York','washington dc':'America/New_York',detroit:'America/Detroit',texas:'America/Chicago',austin:'America/Chicago',phoenix:'America/Phoenix','las vegas':'America/Los_Angeles',vegas:'America/Los_Angeles','san diego':'America/Los_Angeles',california:'America/Los_Angeles',portland:'America/Los_Angeles',calgary:'America/Edmonton',
  manchester:'Europe/London',liverpool:'Europe/London',edinburgh:'Europe/London',glasgow:'Europe/London',birmingham:'Europe/London',belfast:'Europe/London',lyon:'Europe/Paris',hamburg:'Europe/Berlin',cologne:'Europe/Berlin',naples:'Europe/Rome',venice:'Europe/Rome',florence:'Europe/Rome',seville:'Europe/Madrid',porto:'Europe/Lisbon',krakow:'Europe/Warsaw',crete:'Europe/Athens'
};
const NAMED_ZONE={
  gmt:['UTC','GMT'],utc:['UTC','UTC'],bst:['Europe/London','UK time'],cet:['Europe/Paris','Central European time'],cest:['Europe/Paris','Central European time'],'central european':['Europe/Paris','Central European time'],eet:['Europe/Athens','Eastern European time'],eest:['Europe/Athens','Eastern European time'],
  et:['America/New_York','Eastern time'],est:['America/New_York','Eastern time'],edt:['America/New_York','Eastern time'],eastern:['America/New_York','Eastern time'],ct:['America/Chicago','Central time'],cst:['America/Chicago','Central time'],cdt:['America/Chicago','Central time'],mst:['America/Denver','Mountain time'],mdt:['America/Denver','Mountain time'],mountain:['America/Denver','Mountain time'],
  pt:['America/Los_Angeles','Pacific time'],pst:['America/Los_Angeles','Pacific time'],pdt:['America/Los_Angeles','Pacific time'],pacific:['America/Los_Angeles','Pacific time'],jst:['Asia/Tokyo','Japan time'],aest:['Australia/Sydney','Sydney time'],aedt:['Australia/Sydney','Sydney time']
};
// Countries on several clocks: the two people mean most, said together, instead of a guess.
const WIDE={};
for(const n of ['usa','us','u.s.','america','united states','the states','states'])WIDE[n]=['new york','los angeles'];
WIDE.canada=['toronto','vancouver'];WIDE.australia=['sydney','perth'];
const LABELS={uk:'the UK','united kingdom':'the UK',usa:'the US',netherlands:'the Netherlands',philippines:'the Philippines','czech republic':'the Czech Republic',uae:'the UAE',la:'LA',nyc:'New York','washington dc':'Washington DC','san fransisco':'San Francisco'};
const HERE=/^(?:here|my time|local time|our time|for me|for us|my timezone|my time zone)$/;

const own=(o,k)=>Object.hasOwn(o,k)?o[k]:undefined;
const titled=name=>name.replace(/(^|[\s-])\p{L}/gu,c=>c.toLocaleUpperCase());
/** One place: {zone,label,at}. `at` is how it reads after a time: "in London", "Eastern time", "here". */
function place(text,localZone){
  const name=String(text||'').trim().replace(/^the /,'').replace(/ (?:time ?zone|time)$/,'');
  if(HERE.test(String(text||'').trim())||HERE.test(name))return {zone:localZone,label:'here',at:'here',here:true};
  const named=own(NAMED_ZONE,name);if(named)return {zone:named[0],label:named[1],at:named[1]};
  const zone=own(CITIES,name)||own(ONE_ZONE,name);if(!zone)return null;
  const label=LABELS[name]||titled(name);return {zone,label,at:`in ${label}`};
}
function places(text,localZone){
  const name=String(text||'').trim().replace(/^the /,'').replace(/ (?:right )?now$/,'');
  if(own(WIDE,name))return WIDE[name].map(n=>place(n,localZone));
  const one=place(name,localZone);if(one)return [one];
  const parts=name.split(/\s*,\s*(?:and |or )?|\s+(?:and|or|vs|versus) (?:in )?/).filter(Boolean);
  if(parts.length<2||parts.length>4)return null;
  const all=parts.map(p=>place(p,localZone));return all.every(Boolean)?all:null;
}

const formats=new Map();
function format(zone){let f=formats.get(zone);if(!f){f=new Intl.DateTimeFormat('en-GB',{timeZone:zone,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});if(formats.size>40)formats.clear();formats.set(zone,f);}return f;}
function wall(date,zone){const p=Object.fromEntries(format(zone).formatToParts(date).map(x=>[x.type,x.value]));return {day:Date.UTC(+p.year,+p.month-1,+p.day)/86400000,minutes:+p.hour*60+ +p.minute,text:clockOf(`${p.hour}:${p.minute}`)};}
const offset=(date,zone)=>{const w=wall(date,zone);return w.day*1440+w.minutes-Math.floor(date.getTime()/60000);};
/** The moment when the clock in `zone` shows `minutes` on its current day. Asked twice, so a clock change is respected. */
function moment(minutes,zone,now){
  const base=wall(now,zone).day*1440+minutes;let guess=new Date((base-offset(now,zone))*60000);
  return new Date((base-offset(guess,zone))*60000);
}
const hhmm=min=>`${String(Math.floor(min/60)).padStart(2,'0')}:${String(min%60).padStart(2,'0')}`;
const dayNote=n=>n===0?'':n===1?', the next day':n===-1?', the day before':'';

const CLOCK='(noon|midday|midnight|\\d{1,2}(?:[:.]\\d{2})? ?(?:a\\.?m\\.?|p\\.?m\\.?|o\'?clock)?)';
function clock(text){
  if(/^(?:noon|midday)$/.test(text))return {minutes:720,exact:true};if(text==='midnight')return {minutes:0,exact:true};
  const m=text.match(/^(\d{1,2})(?:[:.](\d{2}))? ?(.*)$/);if(!m)return null;
  let h=+m[1];const mi=+(m[2]||0),ap=m[3].replace(/\./g,'');if(h>23||mi>59)return null;
  if(/^[ap]m$/.test(ap)){if(h<1||h>12)return null;h=h%12+(ap==='pm'?12:0);}
  return {minutes:h*60+mi,exact:!!ap||!!m[2]||h>12};
}
const ask='(?:what(?: time)?(?: is|\'s)|what time (?:would|will) (?:it )?be|when(?: is|\'s)(?: it)?|convert|how much is|tell me|calculate)';
const rxHead=new RegExp(`^(?:(${ask}) )?(?:the time (?:at |of )?)?(?:at )?${CLOCK} (.+)$`);
const rxWhen=new RegExp(`^(?:when|if) it(?: is|'s) ${CLOCK} (?:in )?(.+?),? (?:then )?(?:what time (?:is it|will it be|would it be|is that)|what(?:'s| is) (?:the time|it|that)) ?(?:in )?(.+)?$`);
const rxThen=new RegExp(`^what time (?:is it|will it be|would it be) (?:in )?(.+?),? (?:when|if) it(?: is|'s) ${CLOCK}(?: (?:in )?(.+))?$`);

function convert(c,from,to,now){
  const t=moment(c.minutes,from.zone,now),a=wall(t,from.zone),b=wall(t,to.zone);
  if(from.here&&to.here)return null;
  return `${a.text} ${from.at} is ${b.text} ${to.at}${dayNote(b.day-a.day)}.`;
}
/** "10 am london time in athens", "3pm pst to cet", "when it's 9 in tokyo what time is it here". */
function conversion(s,now,localZone){
  let m,from,to,c;const here=place('here',localZone);
  if((m=s.match(rxWhen))){c=clock(m[1]);from=place(m[2],localZone);to=m[3]?place(m[3],localZone):here;}
  else if((m=s.match(rxThen))){c=clock(m[2]);to=place(m[1],localZone);from=m[3]?place(m[3],localZone):here;}
  else if((m=s.match(rxHead))){
    c=clock(m[2].trim());if(!c||(!m[1]&&!c.exact))return null;
    const rest=m[3].replace(/^(?:in|on) /,'').trim();from=place(rest,localZone);to=here;
    if(!from)for(const cut of rest.matchAll(/ (?:in|to|into|for|on) | (?=here$|my time$|local time$)/g)){
      const a=place(rest.slice(0,cut.index),localZone),b=place(rest.slice(cut.index+cut[0].length),localZone);if(a&&b){from=a;to=b;break;}
    }
  }
  if(!c||!from||!to)return null;return convert(c,from,to,now);
}

/** "is it too late to call New York?" The clock there, a plain yes or no, and when their day starts for you. */
function calling(s,now,localZone){
  const m=s.match(/^(?:is it (?:too (?:late|early)|(?:an? )?(?:ok|okay|good|bad|fine|reasonable)(?: time)?) to|can i|should i|could i) (?:call|ring|phone|message|text)(?: (?:someone|somebody|people|anyone|them|a friend|my friend|family|my family))?(?: in)? (.+?)(?: (?:right )?now)?$|^(?:when(?:'s| is) (?:a |the )?(?:good|best) time to|when (?:can|should|could) i|(?:good|best) time to) (?:call|ring|phone)(?: (?:someone|somebody|people|them|a friend|my friend|family|my family))?(?: in)? (.+)$/);
  if(!m)return null;const there=place(m[1]||m[2],localZone);if(!there||there.here)return null;
  const w=wall(now,there.zone),from=moment(9*60,there.zone,now),until=moment(21*60,there.zone,now);
  const mine=d=>wall(d,localZone).text,window=`${mine(from)} to ${mine(until)}`,same=wall(now,localZone).text===w.text;
  if(m[2])return `${same?'Same clock as you':`It’s ${w.text} there now`}. ${there.label} is good to call from ${window} your time.`;
  if(w.minutes>=9*60&&w.minutes<21*60)return `Good time: it’s ${w.text} ${there.at}.`;
  const early=w.minutes>=5*60&&w.minutes<9*60,night=w.minutes<5*60,next=w.minutes>=21*60?new Date(from.getTime()+86400000):from;
  return `${night?'Better not, it’s the middle of the night':`Probably too ${early?'early':'late'}`}: it’s ${w.text} ${there.at}. From ${mine(next)} your time it’s 09:00 there.`;
}

function several(s,now,localZone){
  let m=s.match(/^(?:what(?: is|'s) the )?(?:current )?(?:local )?time (?:is it )?(?:in|at) (.+)$/)||s.match(/^what time is it (?:right now |now )?(?:in|at|over in) (.+)$/)||s.match(/^(?:what time|time) (.+)$/);
  if(m){
    const all=places(m[1],localZone);if(all){const mine=wall(now,localZone).day;
    const said=all.map(p=>{const w=wall(now,p.zone),d=w.day-mine;return `${w.text} ${p.at}${d>0?' (tomorrow)':d<0?' (yesterday)':''}`;});
    return `It’s ${said.length>1?said.slice(0,-1).join(', ')+' and '+said.at(-1):said[0]}.`;}
  }
  m=s.match(/^(?:what(?:'s| is) the |how much is the )?time difference (?:between|from) (.+?) (?:and|to) (.+)$/)||s.match(/^how (?:many hours|far) (?:ahead|behind) (?:of )?(.+?) is (.+)$/);
  const about=m?null:s.match(/^how (?:many hours|far) (?:ahead|behind) is (.+?) (?:of|from|than) (.+)$/);
  if(m||about){
    const a=place(m?m[1]:about[2],localZone),b=place(m?m[2]:about[1],localZone);if(!a||!b||a.here&&b.here)return null;
    const diff=offset(now,b.zone)-offset(now,a.zone),h=Math.abs(diff)/60,amount=`${Math.floor(h)?Math.floor(h):''}${h%1?(h%1===.5?'½':h%1===.25?'¼':'¾'):''}`||'0';
    const name=p=>p.here?'you':p.label,first=b.here?a:b,second=b.here?b:a,ahead=b.here?-diff:diff;
    if(!diff)return a.zone===b.zone&&a.label===b.label?null:`${first.label} and ${name(second)} are on the same time.`;
    return `${first.label.replace(/^the /,'The ')} is ${amount} hour${h<=1?'':'s'} ${ahead>0?'ahead of':'behind'} ${name(second)}.`;
  }
  return null;
}
/** Answer a question about time between places, or null. `s` is lower case without closing punctuation. */
function worldTime(s,{now=new Date(),localZone='UTC'}={}){
  if(s.length>120)return null;
  const talksTime=/\btime\b|\b(?:call|ring|phone|message|text)\b|hours (?:ahead|behind)|how far (?:ahead|behind)/.test(s),hasClock=/\d|noon|midday|midnight/.test(s);
  if(!talksTime&&!hasClock)return null;
  return (hasClock&&conversion(s,now,localZone))||(talksTime&&(calling(s,now,localZone)||several(s,now,localZone)))||null;
}
module.exports={worldTime,place};
