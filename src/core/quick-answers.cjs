'use strict';
const {rx}=require('./rx.cjs');
const {dateFormat,numberFormat}=require('./intl-cache.cjs');
// Deterministic everyday answers that never need a language model: percentages,
// unit conversions, date arithmetic, world clock and random choices. Each returns
// {type:'calculation', result} like the calculator, so it is answered locally and
// instantly. Anything this module is unsure about returns null and goes elsewhere.
const {randomInt}=require('node:crypto');

// Speech recognition often writes "15 percent"; the patterns below expect "15%".
const fold=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/(\d)\s*(?:percent|per cent|pc)(?![\p{L}])/gu,'$1%').replace(/[’']/g,"'").replace(/[?!;\u037e]+$/,'').replace(/\.$/,'').replace(/\s+/g,' ').trim();
const isGreek=s=>/[Ͱ-Ͽ]/.test(s);
const num=v=>Number(String(v).replace(',','.'));
function fmt(n,greek,max=4){
  if(!Number.isFinite(n))return String(n);
  const r=Math.abs(n)>=1e15||(Math.abs(n)<1e-6&&n!==0)?n.toExponential(3):numberFormat(greek?'el-GR':'en-US',{maximumFractionDigits:max}).format(Number(n.toFixed(max)));
  return r;
}
// Find a folded token in the original text so replies keep the user's spelling and accents.
function asWritten(original,token){
  const pattern=[...token].map(c=>/\s/.test(c)?'\\s+':c.replace(/[.*+?^${}()|[\]\\/]/g,'\\$&')+'\\p{M}*').join('');
  const m=original.normalize('NFD').match(rx('(?<![\\p{L}\\p{N}])'+pattern+'(?![\\p{L}])','iu'));
  return m?m[0].normalize('NFC'):token;
}
let ORIGINAL='';
const answer=result=>({type:'calculation',result});
const NUMBER='(-?\\d+(?:[.,]\\d+)?)';

// ---- Percentages ----------------------------------------------------------
function percentages(s,greek){
  let m;
  if((m=s.match(rx(`^(?:what(?: is|'s)|whats|how much is|calculate|ποσο (?:ειναι|κανει) (?:το )?)?\\s*${NUMBER}\\s?%\\s(?:of|του|απο)\\s${NUMBER}$`)))){
    const v=num(m[1])/100*num(m[2]);return answer(`${fmt(num(m[1]),greek)}% ${greek?'του':'of'} ${fmt(num(m[2]),greek)} ${greek?'είναι':'is'} ${fmt(v,greek)}.`);
  }
  if((m=s.match(rx(`^(?:what(?: is|'s) )?(?:the )?percent(?:age)? (increase|decrease|change|difference) (?:from|between) ${NUMBER} (?:to|and) ${NUMBER}$`)))||
     (m=s.match(rx(`^(?:ποση ειναι η |ποια ειναι η )?ποσοστιαια (αυξηση|μειωση|μεταβολη|διαφορα) (?:απο|μεταξυ) (?:το )?${NUMBER} (?:σε|στο|και) (?:το )?${NUMBER}$`)))){
    const a=num(m[2]),b=num(m[3]);if(a===0)return answer(greek?'Η ποσοστιαία μεταβολή από το μηδέν δεν ορίζεται.':'A percentage change from zero is undefined.');
    const p=(b-a)/Math.abs(a)*100;
    return answer(greek?`Από ${fmt(a,true)} σε ${fmt(b,true)}: ${p>=0?'αύξηση':'μείωση'} ${fmt(Math.abs(p),true,2)}%.`:`From ${fmt(a)} to ${fmt(b)} is a ${fmt(Math.abs(p),false,2)}% ${p>=0?'increase':'decrease'}.`);
  }
  if((m=s.match(rx(`^${NUMBER} is what percent(?:age)? of ${NUMBER}$`)))||(m=s.match(rx(`^what percent(?:age)? (?:of ${NUMBER} is ${NUMBER})$`)))){
    let part=num(m[1]),whole=num(m[2]);if(/^what/.test(s))[part,whole]=[whole,part];
    if(whole===0)return answer('A percentage of zero is undefined.');
    return answer(`${fmt(part)} is ${fmt(part/whole*100,false,2)}% of ${fmt(whole)}.`);
  }
  return null;
}

// Shop and school maths: discounts, rounding, primes, factorials, number bases, Roman numerals, BMI.
const ROMAN=[[1000,'M'],[900,'CM'],[500,'D'],[400,'CD'],[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']];
function toRoman(n){let out='';for(const [v,r] of ROMAN)while(n>=v){out+=r;n-=v;}return out;}
function fromRoman(t){const v={I:1,V:5,X:10,L:50,C:100,D:500,M:1000};let n=0;for(let i=0;i<t.length;i++){const a=v[t[i]],b=v[t[i+1]]||0;n+=a<b?-a:a;}return toRoman(n)===t?n:null;}
function maths(s){
  let m;const N='(\\d+(?:[.,]\\d+)?)',P=`${N} ?(?:%|percent|per cent)`;
  if((m=s.match(rx(`^(?:what(?:'s| is) |calculate )?${P} off (?:of )?(?:[$€£] ?)?${N}$|^(?:what(?:'s| is) |calculate )?(?:[$€£] ?)?${N} (?:minus|less|with) ${P}(?: off| discount)?$`)))){
    const p=num(m[1]??m[4]),v=num(m[2]??m[3]);if(p>100)return null;const cut=v*p/100;return answer(`${fmt(p)}% off ${money(v)} is ${money(v-cut)} (you save ${money(cut)}).`);}
  if((m=s.match(rx(`^(?:what(?:'s| is) |calculate )?(?:[$€£] ?)?${N} (?:plus|\\+|with|and) ${P}(?: (?:vat|tax|on top))?$|^(?:add )?${P} (?:vat |tax )?(?:to|on) (?:[$€£] ?)?${N}$`)))){
    const v=num(m[1]??m[4]),p=num(m[2]??m[3]),add=v*p/100;return answer(`${money(v)} plus ${fmt(p)}% is ${money(v+add)} (${money(add)} added).`);}
  if((m=s.match(rx(`^what (?:percent(?:age)?|%) (?:is|of) ${N} (?:is |of |out of )?${N}$|^${N} out of ${N} (?:as a |in )?(?:percent(?:age)?|%)$`)))){
    let part=num(m[1]??m[3]),whole=num(m[2]??m[4]);if(/^what (?:percent(?:age)?|%) of/.test(s))[part,whole]=[whole,part];if(whole===0)return answer('A percentage of zero is undefined.');
    return answer(`${fmt(part)} is ${fmt(part/whole*100,false,2)}% of ${fmt(whole)}.`);}
  if((m=s.match(/^(?:what(?:'s| is) |convert )?(\d{1,9}) ?\/ ?(\d{1,9}) (?:as an? |in |to )?(percent(?:age)?|%|decimal)$/))){
    const a=+m[1],b=+m[2];if(!b)return answer('You can’t divide by zero.');const v=a/b;
    return answer(m[3]==='decimal'?`${a}/${b} is ${fmt(v,false,6)}.`:`${a}/${b} is ${fmt(v*100,false,2)}%.`);}
  if((m=s.match(/^(?:what(?:'s| is) |convert )?(\d{0,6}[.,]\d{1,6}|\d{1,3} ?(?:%|percent)) (?:as an? |in |to )?(?:fraction|simplest form)$/))){
    const pct=/%|percent/.test(m[1]);const raw=m[1].replace(/ ?(?:%|percent)/,'').replace(',','.');const dec=(raw.split('.')[1]||'').length+(pct?2:0);
    let n=Math.round(+raw*10**(pct?0:dec)),d=10**dec;if(pct){n=+raw;d=100;}
    const g=(x,y)=>y?g(y,x%y):x;const k=g(n,d)||1;n/=k;d/=k;const whole=Math.floor(n/d);
    return answer(`${m[1].trim()} is ${n}/${d}`+(whole>=1&&n%d?` (${whole} ${n%d}/${d})`:'')+'.');}
  if((m=s.match(/^round (-?\d+(?:[.,]\d+)?) to (?:the nearest )?(?:(\d{1,2}) (?:decimal(?: place)?s?|dp|places?)|(whole number|integer|ten|hundred|thousand))$/))){
    const v=num(m[1]);let r;if(m[2]!=null)r=Number(v.toFixed(+m[2]));else{const step={'whole number':1,integer:1,ten:10,hundred:100,thousand:1000}[m[3]];r=Math.round(v/step)*step;}
    return answer(`${m[1]} rounded is ${m[2]!=null?r.toFixed(+m[2]):r}.`);}
  if((m=s.match(/^is (\d{1,15}) (?:a )?prime(?: number)?$/))){const n=+m[1];if(n<2)return answer(`No, ${n} isn’t prime.`);for(let d=2;d*d<=n;d++)if(n%d===0)return answer(`No, ${n} isn’t prime: it divides by ${d} (${d} × ${n/d}).`);return answer(`Yes, ${n} is a prime number.`);}
  if((m=s.match(/^(?:what(?:'s| is) )?(\d{1,3}) factorial$|^(?:what(?:'s| is) )?(\d{1,3})!$|^factorial of (\d{1,3})$/))){const n=+(m[1]??m[2]??m[3]);if(n>170)return null;let f=1n;for(let i=2n;i<=BigInt(n);i++)f*=i;const t=f.toString();return answer(`${n}! = ${t.length>21?Number(t).toExponential(6):t.replace(/\B(?=(\d{3})+(?!\d))/g,',')}`);}
  if((m=s.match(/^(?:convert |what(?:'s| is) )?(0x[0-9a-f]{1,12}|0b[01]{1,48}|\d{1,15}) (?:in|to|into) (binary|hex|hexadecimal|decimal|octal)$/))){
    const src=m[1],n=src.startsWith('0x')?parseInt(src.slice(2),16):src.startsWith('0b')?parseInt(src.slice(2),2):+src;const base={binary:2,hex:16,hexadecimal:16,decimal:10,octal:8}[m[2]];
    return answer(`${src} = ${base===16?'0x'+n.toString(16).toUpperCase():base===2?n.toString(2):n.toString(base)}${base===10?'':` (${m[2].replace('hexadecimal','hex')})`}`);}
  if((m=s.match(/^(?:what(?:'s| is) )?(?:(\d{1,4}) (?:in|to|as) roman(?: numerals?)?|roman numerals? (?:for|of) (\d{1,4}))$/))){const n=+(m[1]??m[2]);if(n<1||n>3999)return answer('Roman numerals go from 1 to 3999.');return answer(`${n} in Roman numerals is ${toRoman(n)}.`);}
  if((m=String(ORIGINAL).trim().replace(/[?!.]+$/,'').replace(/^(?:what(?:'s|’s| is)|what number is) /i,'').match(/^([MDCLXVI]{2,15})(?: in (?:numbers|decimal|arabic numerals))?$/))&&/^(?:what\b|.* in (?:numbers|decimal|arabic))/i.test(String(ORIGINAL).trim())){const n=fromRoman(m[1]);if(n)return answer(`${m[1]} is ${n}.`);}
  if((m=s.match(/^(?:what(?:'s| is) )?(?:my )?bmi (?:if i (?:weigh|am)|for|at|with) (\d{2,3}(?:[.,]\d+)?) ?(?:kg|kilos?) (?:and|at|,)? ?(?:i'm |i am |am )?(\d{3}(?:[.,]\d+)?) ?cm(?: tall)?$|^(?:calculate |what(?:'s| is) )?(?:my )?bmi (?:if i(?:'m| am) )?(\d{3}(?:[.,]\d+)?) ?cm (?:and |tall and )?(?:i weigh )?(\d{2,3}(?:[.,]\d+)?) ?(?:kg|kilos?)$/))){
    const kg=num(m[1]??m[4]),cm=num(m[2]??m[3]),bmi=kg/((cm/100)**2);if(cm<100||cm>250||kg<20||kg>400)return null;
    const v=fmt(bmi,false,1),band=bmi<18.5?'underweight':bmi<25?null:bmi<30?'overweight':'obese';
    return answer((band?`That’s a BMI of ${v}, which the WHO classes as ${band} (healthy is 18.5–24.9).`:`That’s a BMI of ${v}, in the WHO’s healthy range (18.5–24.9).`)+' BMI doesn’t account for muscle, age or build, so treat it as a rough guide.');}
  return null;
}

// ---- Units ----------------------------------------------------------------
// factor converts to the base unit of the dimension.
const UNITS={};
function unit(dim,factor,names){for(const n of names)UNITS[n]={dim,factor,name:names[0]};}
unit('length',0.001,['millimeters','millimeter','millimetres','millimetre','mm','χιλιοστα','χιλιοστο']);
unit('length',0.01,['centimeters','centimeter','centimetres','centimetre','cm','εκατοστα','εκατοστο']);
unit('length',1,['meters','meter','metres','metre','m','μετρα','μετρο']);
unit('length',1000,['kilometers','kilometer','kilometres','kilometre','km','χιλιομετρα','χιλιομετρο']);
unit('length',0.0254,['inches','inch','in','ιντσες','ιντσα']);
unit('length',0.3048,['feet','foot','ft','ποδια','ποδι']);
unit('length',0.9144,['yards','yard','yd','γιαρδες']);
unit('length',1609.344,['miles','mile','mi','μιλια','μιλι']);
unit('mass',0.001,['grams','gram','g','γραμμαρια','γραμμαριο']);
unit('mass',1,['kilograms','kilogram','kilos','kilo','kg','κιλα','κιλο']);
unit('mass',0.028349523125,['ounces','ounce','oz','ουγκιες']);
unit('mass',0.45359237,['pounds','pound','lbs','lb','λιβρες','λιβρα']);
unit('mass',6.35029318,['stone','stones']);
unit('volume',0.001,['milliliters','milliliter','millilitres','ml','χιλιοστολιτρα']);
unit('volume',1,['liters','liter','litres','litre','l','λιτρα','λιτρο']);
unit('volume',3.785411784,['gallons','gallon','gal','γαλονια']);
unit('volume',0.0295735295625,['fluid ounces','fluid ounce','fl oz']);
unit('volume',0.2365882365,['cups','cup','φλιτζανια']);
unit('volume',0.01478676478125,['tablespoons','tablespoon','tbsp']);unit('volume',0.00492892159375,['teaspoons','teaspoon','tsp']);unit('volume',0.473176473,['pints','pint','pt']);unit('volume',0.946352946,['quarts','quart','qt']);
unit('time',1,['seconds','second','secs','sec','s']);unit('time',60,['minutes','minute','mins','min']);unit('time',3600,['hours','hour','hrs','hr','h']);unit('time',86400,['days','day']);unit('time',604800,['weeks','week']);unit('time',31556952,['years','year','yrs']);
unit('speed',1/3.6,['kilometers per hour','km/h','kph','χιλιομετρα την ωρα']);
unit('speed',0.44704,['miles per hour','mph','μιλια την ωρα']);
unit('speed',1,['meters per second','m/s']);
unit('speed',0.514444,['knots','knot','κομβοι']);
unit('data',1,['bytes','byte','b']);
unit('data',1e3,['kilobytes','kilobyte','kb']);unit('data',1e6,['megabytes','megabyte','mb']);unit('data',1e9,['gigabytes','gigabyte','gb']);unit('data',1e12,['terabytes','terabyte','tb']);
unit('area',1,['square meters','square metres','m2','τετραγωνικα μετρα','τ.μ.']);
unit('area',0.09290304,['square feet','sq ft','ft2','τετραγωνικα ποδια']);
unit('area',4046.8564224,['acres','acre']);unit('area',10000,['hectares','hectare','εκταρια']);unit('area',1000,['stremmata','stremma','στρεμματα','στρεμμα']);
const TEMPS={celsius:'C',c:'C','°c':'C','degrees celsius':'C','βαθμους κελσιου':'C','κελσιου':'C',fahrenheit:'F',f:'F','°f':'F','degrees fahrenheit':'F','φαρενατι':'F','βαθμους φαρενατι':'F',kelvin:'K',k:'K'};
const unitAlternation=Object.keys({...UNITS,...TEMPS}).sort((a,b)=>b.length-a.length).map(u=>u.replace(/[.*+?^${}()|[\]\\/]/g,'\\$&')).join('|');
// "square root of 144", "τετραγωνικη ριζα του 2": exact for perfect squares, otherwise rounded.
function roots(s,greek){
  const m=s.match(rx(`^(?:what(?: is|'s) )?(?:the )?(square|cube) root of ${NUMBER}$|^(?:ποια ειναι η |ποση ειναι η )?(τετραγωνικη|κυβικη) ριζα (?:του |απο )?${NUMBER}$`));
  if(!m)return null;
  const cube=m[1]==='cube'||m[3]==='κυβικη',value=num(m[2]??m[4]);
  if(!cube&&value<0)return answer(greek?'Οι αρνητικοί αριθμοί δεν έχουν πραγματική τετραγωνική ρίζα.':'Negative numbers have no real square root.');
  const r=cube?Math.cbrt(value):Math.sqrt(value);
  return answer(`${cube?'∛':'√'}${fmt(value,greek,6)} = ${fmt(r,greek,6)}`);
}
function units(s,greek){
  // "how many ounces in a pound" = "how many ounces in 1 pound".
  s=s.replace(/^(how many .{1,30}? (?:are )?(?:in|per)) (?:an?|one) /,'$1 1 ');
  const re=rx(`^(?:convert |how (?:many|much) (?:is )?|what(?: is|'s) |μετατρεψε |ποσα? (?:ειναι )?|ποσο (?:ειναι )?)?${NUMBER} ?(?:degrees )?(${unitAlternation}) (?:to|in|into|σε|στα|στους|ειναι σε) (?:degrees )?(${unitAlternation})$`);
  // "5 feet 10 in cm", "5'10 in cm", "5 ft 10 in to cm": feet and inches together.
  const fi=s.match(rx(`^(?:convert |what(?: is|'s) |how (?:tall|much) is )?(\\d{1,2})(?: ?(?:feet|foot|ft)|')(?: (?:and )?)?(\\d{1,2}(?:[.,]\\d+)?)(?: ?(?:inches|inch|in|"))? (?:to|in|into) (${unitAlternation})$`));
  if(fi&&UNITS[fi[3]]?.dim==='length'){const meters=+fi[1]*0.3048+num(fi[2])*0.0254,b=UNITS[fi[3]];return answer(`${fi[1]} ft ${fmt(num(fi[2]))} in = ${fmt(meters/b.factor)} ${asWritten(ORIGINAL,fi[3])}`);}
  s=s.replace(/^how (?:tall|long|far|heavy|big) is /,'what is ');
  let m=s.match(re);
  // "how many centimeters are in 12 inches"
  if(!m){const r=s.match(rx(`^how many (${unitAlternation}) (?:are )?(?:in|is) ${NUMBER} ?(${unitAlternation})$`));if(r)m=[r[0],r[2],r[3],r[1]];}
  if(!m)return null;
  const value=num(m[1]),from=m[2],to=m[3];
  if(TEMPS[from]&&TEMPS[to]){
    const c=TEMPS[from]==='C'?value:TEMPS[from]==='F'?(value-32)*5/9:value-273.15;
    const out=TEMPS[to]==='C'?c:TEMPS[to]==='F'?c*9/5+32:c+273.15;
    const sym=x=>x==='K'?' K':'°'+x;
    return answer(`${fmt(value,greek,2)}${sym(TEMPS[from])} = ${fmt(out,greek,2)}${sym(TEMPS[to])}`);
  }
  const a=UNITS[from],b=UNITS[to];
  if(!a||!b)return null;
  if(a.dim!==b.dim)return answer(greek?'Αυτές οι μονάδες μετρούν διαφορετικά πράγματα και δεν μετατρέπονται.':`${a.name} and ${b.name} measure different things, so they can't be converted.`);
  const out=value*a.factor/b.factor;
  if(a.name==='years'&&b.name==='weeks'&&value===1)return answer('A year has 52 weeks and 1 day (52 weeks and 2 days in a leap year).');
  if(b.name==='feet'&&a.dim==='length'&&a.name!=='inches'&&out<10){const inches=value*a.factor/0.0254,ft=Math.floor(inches/12),rest=Math.round((inches-ft*12)*10)/10;return answer(`${fmt(value,greek)} ${asWritten(ORIGINAL,from)} = ${fmt(out,greek)} ${asWritten(ORIGINAL,to)} (${rest>=12?ft+1:ft} ft ${rest>=12?0:fmt(rest)} in)`);}
  return answer(`${fmt(value,greek)} ${asWritten(ORIGINAL,from)} = ${fmt(out,greek)} ${asWritten(ORIGINAL,to)}`+(a.dim==='data'?(greek?' (δεκαδικές μονάδες)':' (decimal units)'):''));
}

// ---- Dates ----------------------------------------------------------------
const EN_DAYS=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
function dateText(d,greek,timeZone){return d.toLocaleDateString(greek?'el-GR':'en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric',...(timeZone?{timeZone}:{})});}
const MONTHS={january:0,jan:0,february:1,feb:1,march:2,mar:2,april:3,apr:3,may:4,june:5,jun:5,july:6,jul:6,august:7,aug:7,september:8,sep:8,sept:8,october:9,oct:9,november:10,nov:10,december:11,dec:11,ιανουαριου:0,φεβρουαριου:1,μαρτιου:2,απριλιου:3,μαιου:4,ιουνιου:5,ιουλιου:6,αυγουστου:7,σεπτεμβριου:8,οκτωβριου:9,νοεμβριου:10,δεκεμβριου:11};
const HOLIDAYS={christmas:[11,25],'christmas day':[11,25],'new year':[0,1],"new year's day":[0,1],'new years day':[0,1],'halloween':[9,31],'valentine\'s day':[1,14],'valentines day':[1,14],'christmas eve':[11,24],"new year's eve":[11,31],'new years eve':[11,31],'boxing day':[11,26],χριστουγεννα:[11,25],πρωτοχρονια:[0,1]};
const WEEKDAY_NAMES=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
function startOfDay(d){const x=new Date(d);x.setHours(0,0,0,0);return x;}
function parseDate(text,now){
  let m;text=text.replace(/^(?:the )?/,'');
  if((m=text.match(/^(?:(?:next|this|coming|this coming) )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)$/))){const d=startOfDay(now);d.setDate(d.getDate()+((WEEKDAY_NAMES.indexOf(m[1])-d.getDay()+7)%7||7));return d;}
  if(Object.hasOwn(HOLIDAYS,text)){const [mo,da]=HOLIDAYS[text];let d=new Date(now.getFullYear(),mo,da);if(startOfDay(d)<startOfDay(now))d=new Date(now.getFullYear()+1,mo,da);return d;}
  if((m=text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)))return valid(new Date(+m[1],+m[2]-1,+m[3]),+m[2]-1,+m[3]);
  if((m=text.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/)))return valid(new Date(+m[3],+m[2]-1,+m[1]),+m[2]-1,+m[1]); // day first (Europe)
  if((m=text.match(/^(\d{1,2})(?:st|nd|rd|th)? (?:of )?([a-zα-ω]+)(?: (\d{4}))?$/))&&Object.hasOwn(MONTHS,m[2]))return nextOrYear(+m[1],MONTHS[m[2]],m[3],now);
  if((m=text.match(/^([a-z]+) (\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))?$/))&&Object.hasOwn(MONTHS,m[1]))return nextOrYear(+m[2],MONTHS[m[1]],m[3],now);
  return null;
}
function valid(d,month,day){return d.getMonth()===month&&d.getDate()===day?d:null;}
function nextOrYear(day,month,year,now){if(year)return valid(new Date(+year,month,day),month,day);let d=valid(new Date(now.getFullYear(),month,day),month,day);if(d&&startOfDay(d)<startOfDay(now))d=valid(new Date(now.getFullYear()+1,month,day),month,day);return d;}
const UNIT_DAYS={day:1,days:1,week:7,weeks:7,ημερες:1,μερες:1,μερα:1,ημερα:1,εβδομαδες:7,εβδομαδα:7};
function dates(s,greek,now){
  let m;
  if(/^(?:whats (?:the )?(?:date )?today|what(?: is|'s) (?:the )?(?:date )?today(?:'s date)?|what(?: is|'s) (?:the |today's )date(?: today)?|what day is (?:it )?today|what day is it|which day is (?:it|today)(?: today)?|what(?: is|'s) today|what day of the week is (?:it|today)|what(?: is|'s) (?:the )?day today|today's date|τι μερα ειναι(?: σημερα)?|τι ημερομηνια (?:εχουμε|ειναι)(?: σημερα)?|ποια ειναι η ημερομηνια σημερα|τι μερα ειναι σημερα)$/.test(s))
    return answer((greek?'Σήμερα είναι ':'Today is ')+dateText(now,greek)+'.');
  if((m=s.match(/^what(?: is|'s| was| will be)? ?(?:the )?(?:day|date)(?: of the week)?(?: is| was| will)?(?: it)?(?: be)? (?:on )?(tomorrow|yesterday|the day after tomorrow|the day before yesterday)$|^what(?: is|'s| was) (tomorrow|yesterday)(?:'s (?:date|day))?$/))){
    const word=m[1]||m[2],by=/after/.test(word)?2:/before/.test(word)?-2:word==='tomorrow'?1:-1,d=new Date(now);d.setDate(d.getDate()+by);
    return answer(`${word[0].toUpperCase()+word.slice(1)} ${by>0?'is':'was'} ${dateText(d,false)}.`);
  }
  if(/^(?:what|which) month (?:is it|are we in)(?: now)?$/.test(s))return answer('It’s '+now.toLocaleDateString('en-GB',{month:'long',year:'numeric'})+'.');
  if((m=s.match(/^(?:what (?:date|day) (?:is|will it be|was it|was) )?(\d{1,4}) (days?|weeks?|months?|years?|ημερες|μερες|μερα|εβδομαδες|εβδομαδα|μηνες|μηνα|χρονια) (from (?:today|now)|after today|ago|before today|απο σημερα|απο τωρα|πριν)$/))||
     (m=s.match(/^(?:τι ημερομηνια (?:θα )?ειναι|ποια ημερομηνια ειναι) (?:σε |σε )?(\d{1,4}) (ημερες|μερες|εβδομαδες|μηνες|χρονια)(?: απο σημερα)?()$/))){
    const n=+m[1],u=m[2],past=/ago|before|πριν/.test(m[3]||'');if(n>36500)return null;
    const d=new Date(now);const sign=past?-1:1;
    if(/^month|^μην/.test(u))d.setMonth(d.getMonth()+sign*n);else if(/^year|^χρον/.test(u))d.setFullYear(d.getFullYear()+sign*n);else d.setDate(d.getDate()+sign*n*(UNIT_DAYS[u]||(/week|εβδομ/.test(u)?7:1)));
    return answer(dateText(d,greek)+'.');
  }
  if((m=s.match(/^(?:how (?:long|many (hours|minutes|mins))|(hours|minutes|mins)) (?:is it |are there |left |to go )?(?:until|till|til|before) (midnight|noon|midday|(\d{1,2})(?:[:.](\d{2}))? ?(am|pm|a\.m\.|p\.m\.)?(?: (?:today|tonight|this (?:morning|afternoon|evening)))?)$/))){
    let h,mi=0;if(m[3]==='midnight')h=24;else if(m[3]==='noon'||m[3]==='midday')h=12;else{h=+m[4];mi=+(m[5]||0);const ap=(m[6]||'').replace(/\./g,'');if(h>23||mi>59||(ap&&(h<1||h>12)))return null;if(ap==='pm'&&h<12)h+=12;if(ap==='am'&&h===12)h=0;
      if(!ap&&!m[5]&&h>=1&&h<=12){const am=new Date(now);am.setHours(h,0,0,0);if(am<=now&&h<12)h+=12;}}
    const t=new Date(now);t.setHours(0,0,0,0);t.setMinutes(h*60+mi);if(t<=now)t.setDate(t.getDate()+1);
    const total=Math.round((t-now)/60000),hh=Math.floor(total/60),mm=total%60;const unit=m[1]||m[2]||'';
    const label=m[3]==='midnight'?'midnight':m[3]==='noon'||m[3]==='midday'?'noon':t.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
    const span=/min/.test(unit)?`${total} ${total===1?'minute':'minutes'}`:/hour/.test(unit)&&mm===0?`${hh} ${hh===1?'hour':'hours'}`:[hh&&`${hh} ${hh===1?'hour':'hours'}`,mm&&`${mm} ${mm===1?'minute':'minutes'}`].filter(Boolean).join(' and ')||'Less than a minute';
    return answer(`${span[0].toUpperCase()+span.slice(1)} until ${label}.`);
  }
  if((m=s.match(/^(?:how long|how many (days|weeks|sleeps)|(days|weeks|sleeps)|countdown)(?: is it| are there| left| to go| remaining)? (?:until|till|til|to|before) (.+?)(?: is it| are there| left| to go)?$/))){
    const d=parseDate(m[3],now);if(!d)return null;const days=Math.round((startOfDay(d)-startOfDay(now))/86400000);
    if(days<0)return answer('That date has already passed.');
    if(days===0)return answer(`That’s today, ${dateText(d,false)}.`);
    const unit=m[1]||m[2]||'days',weeks=unit==='weeks',val=weeks?fmt(days/7,false,1):String(days);
    const word=weeks?'weeks':unit==='sleeps'?(days===1?'sleep':'sleeps'):(days===1?'day':'days');
    return answer(`${val} ${word} until ${dateText(d,false)}.`+(!m[1]&&!m[2]&&days>=14?` That’s ${fmt(days/7,false,1)} weeks.`:''));
  }
  if((m=s.match(/^how many (days|weeks) (?:are there )?(?:until|till|to|before) (.+)$/))||(m=s.match(/^ποσες (μερες|ημερες|εβδομαδες) (?:μενουν )?(?:μεχρι|ως) (?:τα |την |τη |το )?(.+)$/))){
    const d=parseDate(m[2],now);if(!d)return null;const days=Math.round((startOfDay(d)-startOfDay(now))/86400000);
    if(days<0)return answer(greek?'Αυτή η ημερομηνία έχει περάσει.':'That date has already passed.');
    const weeks=/week|εβδομ/.test(m[1]);const val=weeks?fmt(days/7,greek,1):String(days);
    return answer(greek?`${val} ${weeks?'εβδομάδες':'μέρες'} μέχρι ${dateText(d,true)}.`:`${val} ${weeks?'weeks':days===1?'day':'days'} until ${dateText(d,false)}.`);
  }
  if((m=s.match(/^what day (?:of the week )?(?:is|was|will be) (.+)$/))||(m=s.match(/^what day (?:does|will) (.+?) (?:fall on|be on|land on)(?: this year)?$/))||(m=s.match(/^when(?: is|'s) (.+?)(?: this year)?$/))||(m=s.match(/^τι μερα (?:ειναι|ηταν|θα ειναι) (?:η |στις )?(.+)$/))){
    // "this year" is the coming one; "next year" moves a holiday a year on.
    const next=/ next year$/.test(m[1]),text=m[1].replace(/ (?:this|next) year$/,'');
    let d=parseDate(text,now);if(!d)return null;if(next&&Object.hasOwn(HOLIDAYS,text)){const [mo,da]=HOLIDAYS[text];d=new Date(now.getFullYear()+1,mo,da);}
    return answer(dateText(d,greek)+'.');
  }
  return null;
}

// ---- World clock ----------------------------------------------------------
const CITIES={
  'new york':'America/New_York','nyc':'America/New_York','νεα υορκη':'America/New_York','boston':'America/New_York','washington':'America/New_York','miami':'America/New_York','toronto':'America/Toronto','montreal':'America/Toronto',
  'chicago':'America/Chicago','σικαγο':'America/Chicago','houston':'America/Chicago','dallas':'America/Chicago','mexico city':'America/Mexico_City','denver':'America/Denver',
  'los angeles':'America/Los_Angeles','la':'America/Los_Angeles','λος αντζελες':'America/Los_Angeles','san francisco':'America/Los_Angeles','san fransisco':'America/Los_Angeles','seattle':'America/Los_Angeles','vancouver':'America/Vancouver',
  'sao paulo':'America/Sao_Paulo','rio':'America/Sao_Paulo','buenos aires':'America/Argentina/Buenos_Aires','bogota':'America/Bogota','lima':'America/Lima','santiago':'America/Santiago',
  'london':'Europe/London','λονδινο':'Europe/London','dublin':'Europe/Dublin','lisbon':'Europe/Lisbon','λισαβονα':'Europe/Lisbon','reykjavik':'Atlantic/Reykjavik',
  'paris':'Europe/Paris','παρισι':'Europe/Paris','berlin':'Europe/Berlin','βερολινο':'Europe/Berlin','munich':'Europe/Berlin','frankfurt':'Europe/Berlin','madrid':'Europe/Madrid','μαδριτη':'Europe/Madrid','barcelona':'Europe/Madrid','rome':'Europe/Rome','ρωμη':'Europe/Rome','milan':'Europe/Rome','amsterdam':'Europe/Amsterdam','brussels':'Europe/Brussels','βρυξελλες':'Europe/Brussels','vienna':'Europe/Vienna','βιεννη':'Europe/Vienna','zurich':'Europe/Zurich','geneva':'Europe/Zurich','stockholm':'Europe/Stockholm','oslo':'Europe/Oslo','copenhagen':'Europe/Copenhagen','prague':'Europe/Prague','warsaw':'Europe/Warsaw','budapest':'Europe/Budapest',
  'athens':'Europe/Athens','αθηνα':'Europe/Athens','thessaloniki':'Europe/Athens','θεσσαλονικη':'Europe/Athens','nicosia':'Asia/Nicosia','λευκωσια':'Asia/Nicosia','cyprus':'Asia/Nicosia','κυπρο':'Asia/Nicosia','κυπρος':'Asia/Nicosia','sofia':'Europe/Sofia','σοφια':'Europe/Sofia','bucharest':'Europe/Bucharest','helsinki':'Europe/Helsinki','kyiv':'Europe/Kyiv','kiev':'Europe/Kyiv','istanbul':'Europe/Istanbul','κωνσταντινουπολη':'Europe/Istanbul','moscow':'Europe/Moscow','μοσχα':'Europe/Moscow',
  'cairo':'Africa/Cairo','καιρο':'Africa/Cairo','johannesburg':'Africa/Johannesburg','lagos':'Africa/Lagos','nairobi':'Africa/Nairobi','tel aviv':'Asia/Jerusalem','jerusalem':'Asia/Jerusalem','dubai':'Asia/Dubai','ντουμπαι':'Asia/Dubai','abu dhabi':'Asia/Dubai','riyadh':'Asia/Riyadh','tehran':'Asia/Tehran',
  'karachi':'Asia/Karachi','delhi':'Asia/Kolkata','new delhi':'Asia/Kolkata','mumbai':'Asia/Kolkata','bangalore':'Asia/Kolkata','india':'Asia/Kolkata','dhaka':'Asia/Dhaka','bangkok':'Asia/Bangkok','μπανγκοκ':'Asia/Bangkok','jakarta':'Asia/Jakarta','singapore':'Asia/Singapore','σινγκαπουρη':'Asia/Singapore','kuala lumpur':'Asia/Kuala_Lumpur','hong kong':'Asia/Hong_Kong','χονγκ κονγκ':'Asia/Hong_Kong','beijing':'Asia/Shanghai','πεκινο':'Asia/Shanghai','shanghai':'Asia/Shanghai','taipei':'Asia/Taipei','manila':'Asia/Manila','seoul':'Asia/Seoul','σεουλ':'Asia/Seoul','tokyo':'Asia/Tokyo','τοκιο':'Asia/Tokyo','osaka':'Asia/Tokyo',
  'sydney':'Australia/Sydney','σιδνεϋ':'Australia/Sydney','σιδνει':'Australia/Sydney','melbourne':'Australia/Melbourne','μελβουρνη':'Australia/Melbourne','brisbane':'Australia/Brisbane','perth':'Australia/Perth','auckland':'Pacific/Auckland','honolulu':'Pacific/Honolulu','hawaii':'Pacific/Honolulu',
};
function clockText(now,zone,greek){return dateFormat(greek?'el-GR':'en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:zone}).format(now);}
function dayDiff(now,zone,localZone){const f=z=>dateFormat('en-CA',{timeZone:z}).format(now);const a=f(zone),b=f(localZone);return a===b?0:a>b?1:-1;}
function worldClock(s,greek,now,localZone){
  let m=s.match(/^(?:what(?: is|'s) the )?(?:current )?(?:local )?time (?:is it )?(?:in|at) (.+?)(?: (?:right )?now)?$/)||s.match(/^what time is it (?:in|at) (.+?)(?: (?:right )?now)?$/)||s.match(/^(?:τι ωρα ειναι|ποια ειναι η ωρα|τι ωρα εχει) (?:τωρα )?(?:στη |στην |στο |στον |στα |στις |στους |σε )(.+?)(?: τωρα)?$/);
  if(m){const city=m[1].replace(/^(?:the )/,'');const zone=CITIES[city];if(!zone)return null;
    const label=asWritten(ORIGINAL,city).replace(/(^|\s)\p{L}/gu,c=>c.toLocaleUpperCase());const d=dayDiff(now,zone,localZone);
    const day=d===0?'':greek?(d>0?' (αύριο)':' (χθες)'):(d>0?' (tomorrow)':' (yesterday)');
    return answer(greek?`${label}: ${clockText(now,zone,true)}${day}.`:`It's ${clockText(now,zone,false)} in ${label}${day}.`);
  }
  if(/^(?:(?:what time is it|(?:tell|give) me the time|whats the time)|what(?: is|'s) the time|τι ωρα ειναι|time|the time|current time|ωρα|τι ωρα)(?: now| τωρα)?$/.test(s))return answer((greek?'Η ώρα είναι ':'It\'s ')+clockText(now,localZone,greek)+'.');
  return null;
}

const SPLIT=/\s*[,;]\s*(?:(?:or|and|ή|η|και)\s+)?|\s+(?:or|and|ή|η|και)\s+/;
// ---- Random ---------------------------------------------------------------
function random(s,greek,pick){
  let m;s=s.replace(/\s+(?:randomly|at random|τυχαια)(?=\s*:|$)/,'');
  if(/^(?:flip|toss) a coin$|^(?:στριψε|ριξε) (?:ενα )?(?:κερμα|νομισμα)$|^κορωνα (?:η|ή) γραμματα$/.test(s))return answer(pick(2)?(greek?'Γράμματα.':'Tails.'):(greek?'Κορώνα.':'Heads.'));
  if(/^(?:yes or no|say yes or no|just say yes or no|answer yes or no)$/.test(s))return answer(pick(2)?'Yes.':'No.');
  if((m=s.match(/^roll (?:a|one|two|three|\d) (?:die|dice|d6)$|^roll (?:the )?dice$|^ριξε (?:ενα |δυο )?ζαρια?$/))){const n=/two|δυο|2/.test(s)?2:/three|3/.test(s)?3:1;const r=Array.from({length:n},()=>pick(6)+1);return answer(r.join(', ')+(n>1?` (${greek?'σύνολο':'total'} ${r.reduce((a,b)=>a+b,0)})`:'')+'.');}
  if((m=s.match(/^(?:(?:pick|give me|choose|generate|think of|tell me)(?: me)? a (?:random )?number|(?:a )?random number) (?:between|from) (-?\d+) (?:and|to) (-?\d+)$|^(?:διαλεξε|δωσε μου) (?:εναν )?τυχαιο αριθμο (?:απο|μεταξυ) (-?\d+) (?:μεχρι|εως|και) (-?\d+)$/))){
    const a=+(m[1]??m[3]),b=+(m[2]??m[4]);const lo=Math.min(a,b),hi=Math.max(a,b);if(hi-lo>1e12)return null;return answer(String(lo+pick(hi-lo+1))+'.');
  }
  if((m=s.match(/^(?:pick|choose|select)(?: one| one of these| one of them| one for me| something)?(?: at)?(?: randomly| at random)?(?: (?:from|between|of|among))?(?: these)?(?: options)?\s*:?\s*(.+)$/))||(m=s.match(/^(?:διαλεξε|επελεξε)(?: ενα| μου ενα)?(?: τυχαια)?(?: απο)?(?: αυτα)?\s*:?\s*(.+)$/))){
    const raw=m[1].replace(/\s*(?:randomly|at random|τυχαια)$/,'');
    const options=raw.split(SPLIT).map(x=>x.trim()).filter(Boolean);
    if(options.length<2||options.length>30||options.some(o=>o.length>80))return null;
    return answer((greek?'Διάλεξα: ':'I picked: ')+options[pick(options.length)]+'.');
  }
  return null;
}

// Everyday helpers that should never wait on a model: spelling, tips and splitting a bill.
const N='(\\d+(?:[.,]\\d+)?)',CUR='(?:[$€£] ?)?',MONEY_WORDS='(?: (?:dollars?|euros?|pounds?|bucks|quid))?';
function money(n){return Number.isInteger(Math.round(n*100)/100)?String(Math.round(n*100)/100):(Math.round(n*100)/100).toFixed(2);}
function everyday(s){
  let m;
  if((m=s.match(/^(?:how (?:do (?:you|i)|to|does one) spell|spell(?: out)?|what(?:'s| is) the spelling (?:of|for)|can you spell) ([a-z][a-z' -]{0,39}?)(?: for me)?$/))){
    const words=m[1].trim().split(/\s+/);if(words.length>4)return null;
    return answer(words.map(w=>w.replace(/'/g,'').toUpperCase().split('').join('-')).join('  ·  ')+` (${(String(ORIGINAL).match(rx(m[1].trim().replace(/[^a-z' -]/g,''),'i'))||[m[1].trim()])[0]}).`);
  }
  if((m=s.match(rx(`^(?:what(?:'s| is| would be| should i) |calculate |work out |how much (?:is|should i) )?(?:(?:the|a|my) )?(?:${N} ?% )?tip(?: should i (?:leave|give))? (?:on|for) (?:a |an |my )?${CUR}${N}${MONEY_WORDS}(?: bill| meal| check| tab)?(?: (?:at|with) ${N} ?%)?$`)))||
     (m=s.match(rx(`^(?:what(?:'s| is) (?:a )?|calculate (?:a )?)?${N} ?% tip (?:on|for) (?:a |an |my )?${CUR}${N}${MONEY_WORDS}(?: bill| meal| check| tab)?()$`)))){
    const pct=m[1]??m[3],bill=num(m[2]);if(!(bill>0)||bill>1e7)return null;
    if(pct!=null){const p=num(pct);if(!(p>=0&&p<=100))return null;const t=bill*p/100;return answer(`${/^(?:8|11(?!\d)|18(?!\d))/.test(fmt(p,false))?'An':'A'} ${fmt(p,false)}% tip on ${money(bill)} is ${money(t)}, so ${money(bill+t)} in total.`);}
    return answer(`Tip on ${money(bill)}: 15% is ${money(bill*.15)} (${money(bill*1.15)} total), 18% is ${money(bill*.18)} (${money(bill*1.18)}), 20% is ${money(bill*.2)} (${money(bill*1.2)}).`);
  }
  if((m=s.match(rx(`^(?:split|divide) (?:a |the |my )?(?:bill (?:of )?)?${CUR}${N}${MONEY_WORDS}(?: bill)? (?:(?:between|among|amongst|by|with|for|into) )?(\\d{1,3}|two|three|four|five|six|seven|eight|nine|ten)(?: (?:people|persons|ways|friends|of us|guests))?$`)))){
    const WORDS={two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10};const total=num(m[1]),n=WORDS[m[2]]||+m[2];
    if(!(total>0)||!(n>=2&&n<=100))return null;const each=Math.ceil(total/n*100)/100;
    return answer(`${money(total)} split ${n} ways is ${money(each)} each.`+(Math.abs(each*n-total)>0.001?` (Rounded up, that covers ${money(each*n)}.)`:''));
  }
  return null;
}

// Calendar facts, time differences, the moon and passwords: worked out on this PC, no model or network.
function isoWeek(d){const t=new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()));const day=t.getUTCDay()||7;t.setUTCDate(t.getUTCDate()+4-day);const y=new Date(Date.UTC(t.getUTCFullYear(),0,1));return Math.ceil(((t-y)/86400000+1)/7);}
const leap=y=>y%4===0&&(y%100!==0||y%400===0);
const MONTH_NAMES=['January','February','March','April','May','June','July','August','September','October','November','December'];
function offsetMinutes(zone,now){const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:zone,hourCycle:'h23',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric'}).formatToParts(now).map(p=>[p.type,p.value]));return Math.round((Date.UTC(+parts.year,+parts.month-1,+parts.day,+parts.hour,+parts.minute)-Math.floor(now.getTime()/60000)*60000)/60000);}
const PASSWORD_SETS=['ABCDEFGHJKLMNPQRSTUVWXYZ','abcdefghijkmnopqrstuvwxyz','23456789','!@#$%&*?-_=+'];
function makePassword(length){const all=PASSWORD_SETS.join('');const chars=PASSWORD_SETS.map(set=>set[randomInt(set.length)]);while(chars.length<length)chars.push(all[randomInt(all.length)]);for(let i=chars.length-1;i>0;i--){const j=randomInt(i+1);[chars[i],chars[j]]=[chars[j],chars[i]];}return chars.join('');}
function facts(s,now,localZone){
  let m;
  if(/^(?:what(?:'s| is) (?:the |this )?week(?: number)?(?: (?:is it|is this|today|of the year))?|what week (?:number )?(?:is it|is this|are we in)(?: today)?|which week (?:is it|are we in)|week number)$/.test(s))
    return answer(`It’s week ${isoWeek(now)} of ${now.getFullYear()} (ISO week).`);
  if((m=s.match(/^is (?:it |this year |(\d{4}) )?a leap year$|^is (\d{4}) a leap year$/))){const y=+(m[1]||m[2]||now.getFullYear());const next=[...Array(8)].map((_,i)=>y+1+i).find(leap);
    return answer(leap(y)?`Yes, ${y} is a leap year: February has 29 days.`:`No, ${y} isn’t a leap year. The next one is ${next}.`);}
  if((m=s.match(/^how many days (?:are )?(?:there )?in ([a-z]+)(?: (\d{4}))?$|^how many days does ([a-z]+)(?: (\d{4}))? have$/))&&Object.hasOwn(MONTHS,m[1]||m[3])){
    const mo=MONTHS[m[1]||m[3]],y=+(m[2]||m[4]||now.getFullYear()),n=new Date(y,mo+1,0).getDate();
    return answer(`${MONTH_NAMES[mo]} ${y} has ${n} days.`+(mo===1&&!(m[2]||m[4])?` (${leap(y)?'It’s a leap year.':`It has 29 in leap years; the next is ${[...Array(8)].map((_,i)=>y+1+i).find(leap)}.`})`:''));}
  if((m=s.match(/^how many days (?:are )?(?:there )?(?:in|left in) (?:this |the )?year$/))){const y=now.getFullYear();const left=Math.round((new Date(y+1,0,1)-startOfDay(now))/86400000);return answer(`${y} has ${leap(y)?366:365} days, and ${left} are left including today.`);}
  if(/^(?:what|which) year is (?:it|this)(?: now)?$|^what(?:'s| is) (?:the (?:current )?|this )year$|^current year$/.test(s))return answer(`It’s ${now.getFullYear()}.`);
  if((m=s.match(/^how old (?:am i|will i be|is (?:someone|a person)(?: who was)?)(?: (?:this year|now))? if (?:i was |i'm |they were |he was |she was )?born (?:in |on )?(.+)$|^how old is (?:someone|a person) born (?:in |on )?(.+)$/))){
    const t=(m[1]||m[2]).trim();let y,d=null;if(/^\d{4}$/.test(t))y=+t;else{d=parseDate(t.replace(/ (\d{4})$/,' $1'),new Date(0));if(!d)return null;y=d.getFullYear();}
    if(y>now.getFullYear()||y<now.getFullYear()-130)return null;
    if(!d){const age=now.getFullYear()-y;return answer(`You turn ${age} in ${now.getFullYear()}, so you’re ${age-1} or ${age} now, depending on whether your birthday has passed.`);}
    let age=now.getFullYear()-y;if(now.getMonth()<d.getMonth()||now.getMonth()===d.getMonth()&&now.getDate()<d.getDate())age--;
    return answer(`You’re ${age}.`+(now.getMonth()===d.getMonth()&&now.getDate()===d.getDate()?' Happy birthday!':''));
  }
  if((m=s.match(/^how (?:many|long) (days|weeks)? ?(?:has it been |is it |ago (?:was|is) |have passed )?since (.+?)(?: (?:was|has passed))?$/))){
    const d=parseDate(m[2].replace(/^(?:the )?/,''),new Date(now.getFullYear()-1,11,31));if(!d)return null;let past=d;if(startOfDay(past)>startOfDay(now))past=new Date(d.getFullYear()-1,d.getMonth(),d.getDate());
    const days=Math.round((startOfDay(now)-startOfDay(past))/86400000);
    return answer(m[1]==='weeks'?`${fmt(days/7,false,1)} weeks since ${dateText(past,false)}.`:`${days} ${days===1?'day':'days'} since ${dateText(past,false)}.`);
  }
  if((m=s.match(/^(?:what time (?:will it be|is it) in|what(?:'s| is) (?:the time )?|what time is it )(\d{1,3}(?:[.,]\d+)?|an?|one|two|three|half an) (hours?|minutes?|mins?|days?)(?: and (\d{1,2}) minutes)? (from now|later)?$|^what time (?:will it be|is it) in (\d{1,3}(?:[.,]\d+)?|an?|one|two|three|half an) (hours?|minutes?|mins?)(?: and (\d{1,2}) minutes)?$|^what time (?:was it|is it) (\d{1,3}) (hours?|minutes?) ago$/))){
    const W={a:1,an:1,one:1,two:2,three:3,'half an':0.5},n=m[1]??m[5]??m[8],u=m[2]??m[6]??m[9],extra=+(m[3]??m[7]??0),back=m[8]!=null;
    if(m[1]!=null&&!m[4]&&!/^what time/.test(s))return null;
    const amount=W[n]??num(n),ms=(/^h/.test(u)?amount*3600000:/^d/.test(u)?amount*86400000:amount*60000)+extra*60000,t=new Date(now.getTime()+(back?-ms:ms));
    const sameDay=t.toLocaleDateString('en-CA',{timeZone:localZone})===now.toLocaleDateString('en-CA',{timeZone:localZone});
    return answer(`It ${back?'was':'will be'} ${clockText(t,localZone,false)}${sameDay?'':` on ${t.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',timeZone:localZone})}`}.`);
  }
  if((m=s.match(/^what(?:'s| is) the date (?:on |for |of )?(.+)$|^what date is (.+)$/))){const d=parseDate(m[1]||m[2],now);if(d)return answer(dateText(d,false)+'.');}
  if((m=s.match(/^(?:what(?:'s| is) the )?time difference (?:with|between here and|to|from|for) (.+)$|^how (?:many hours|far) (?:ahead|behind) is (.+?)(?: from here| of us)?$/))){
    const city=(m[1]||m[2]).replace(/^the /,''),zone=CITIES[city];if(!zone)return null;
    const diff=offsetMinutes(zone,now)-offsetMinutes(localZone,now),label=asWritten(ORIGINAL,city).replace(/(^|\s)\p{L}/gu,c=>c.toLocaleUpperCase());
    const h=Math.abs(diff)/60,amount=`${fmt(h,false,2)} hour${h===1?'':'s'}`;
    return answer(diff===0?`${label} is on the same time as you (${clockText(now,zone,false)}).`:`${label} is ${amount} ${diff>0?'ahead of':'behind'} you: it’s ${clockText(now,zone,false)} there.`);
  }
  if(/^(?:what(?:'s| is) )?(?:the |tonight's |today's )?(?:moon phase|phase of the moon)(?: (?:today|tonight))?$|^is (?:it|there) a full moon (?:today|tonight)$|^when is the next full moon$/.test(s)){
    const synodic=29.530588853,age=(((now.getTime()-Date.UTC(2000,0,6,18,14))/86400000)%synodic+synodic)%synodic;
    const names=[[1.85,'a new moon'],[5.54,'a waxing crescent'],[9.23,'a first quarter moon'],[12.92,'a waxing gibbous'],[16.61,'a full moon'],[20.3,'a waning gibbous'],[23.99,'a last quarter moon'],[27.68,'a waning crescent'],[99,'a new moon']];
    const name=names.find(([limit])=>age<limit)[1],lit=Math.round((1-Math.cos(2*Math.PI*age/synodic))/2*100);
    const toFull=((14.765-age)%synodic+synodic)%synodic,full=new Date(now.getTime()+toFull*86400000);
    const asked=/full moon (?:today|tonight)$/.test(s)?(name==='a full moon'?'Yes. ':'No. '):'';
    return answer(`${asked}Tonight it’s ${name}, about ${lit}% lit.`+(name==='a full moon'?'':` The next full moon is ${dateText(full,false)}.`));
  }
  if((m=s.match(/^(?:generate|make|create|give me|suggest|i need)(?: me)? (?:a )?(?:new |random |strong |secure |good )*password(?: (?:with |of )?(\d{1,2}) (?:characters|chars|letters))?$|^(?:random|strong|new) password$/))){
    const n=Math.min(64,Math.max(12,+(m[1]||16)));
    return answer(`${makePassword(n)}\nThat’s ${n} characters, made on this PC with a secure random generator. Copy it into your password manager; this chat keeps it until you delete the conversation.`);
  }
  return null;
}

// Building an Intl formatter costs more than the rest of a routing decision, so the PC's time zone
// is read once a minute rather than on every request (a time-zone change shows within a minute).
let zoneCache={at:0,zone:'UTC'};
function systemZone(){const t=Date.now();if(t-zoneCache.at>60000){try{zoneCache={at:t,zone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'};}catch{zoneCache={at:t,zone:'UTC'};}}return zoneCache.zone;}
// A word of courtesy is answered at once, the way a person does, not after a trip to the AI (CAT-A368). Whole phrases
// only: "thank you note for mum" is a request. Each reply is short, so it is over before you say the next thing.
const COURTESY=[
  [/^(?:(?:ok(?:ay)?|great|perfect|cool|nice|awesome|brilliant|lovely|alright),? )?(?:thank you|thanks|thank u|thx|cheers|ta|much appreciated|i appreciate it)(?: (?:so much|very much|a lot|a bunch|a million|again|mate|buddy|man|for (?:that|this|the help|your help|helping)))*$/,['You’re welcome.','Any time.','Glad to.']],
  [/^(?:(?:good|great|nice|excellent|amazing) (?:job|work|one)|well done|you(?:'re| are) (?:the best|great|awesome|amazing|brilliant|so good|a (?:star|legend|lifesaver))|(?:i )?love you|that(?:'s| is| was) (?:great|perfect|awesome|amazing|brilliant|exactly what i (?:wanted|needed)))$/,['Thank you, that’s good to hear.','Glad it helped.','Thanks. On to the next one?']],
  [/^(?:how are you(?: doing| today| doing today)?|how(?:'s| is) it going|how do you do|what's up|sup|are you (?:ok|okay|alright))$/,['All good here, and ready when you are.','Good, thanks. What are we doing today?']],
  [/^(?:goodbye|bye|bye bye|see you|see you (?:later|soon|tomorrow|around)|talk to you later|take care|have a (?:good|nice|great) (?:day|evening|weekend|night|one))$/,['See you later.','Bye for now.','Take care.']],
  [/^(?:are you (?:listening|there|awake|still there)|can you hear me(?: now)?|do you hear me|you there)$/,['Yes, I’m here.','I’m here. Go ahead.']],
  [/^(?:sorry|i'm sorry|my bad|my mistake|sorry about that|i apologi[sz]e)$/,['No worries.','No problem at all.']],
];
function courtesy(s,pick){for(const [phrase,replies] of COURTESY)if(phrase.test(s))return answer(replies[pick(replies.length)]);return null;}
function quickAnswer(input,{now=new Date(),timeZone=systemZone(),pick=n=>randomInt(n)}={}){
  if(typeof input!=='string'||input.length>400)return null;
  // Keep the original options' spelling for random picks.
  const original=input.trim().replace(/[?!.;\u037e]+$/,'');
  const s=fold(input).replace(/^(?:work out|compute|figure out) /,'calculate '),greek=isGreek(input);ORIGINAL=input;
  const r=random(s,greek,pick);
  if(r){const m=original.match(/:\s*(.+)$/);if(m&&r.result.startsWith(greek?'Διάλεξα':'I picked')){const options=m[1].split(SPLIT).filter(Boolean);const folded=r.result.replace(/^[^:]+:\s*/,'').replace(/\.$/,'');const same=options.find(o=>fold(o)===folded);if(same)return answer((greek?'Διάλεξα: ':'I picked: ')+same+'.');}return r;}
  return courtesy(s,pick)||everyday(s)||facts(s,now,timeZone)||maths(s)||percentages(s,greek)||units(s,greek)||roots(s,greek)||dates(s,greek,now)||worldClock(s,greek,now,timeZone)||null;
}

module.exports={quickAnswer,CITIES,UNITS};
