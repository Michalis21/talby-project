'use strict';
// One clock for everything Talby writes, says and shows: the one this person's Windows uses, "17:09" or "5:09 PM".
// Answers used to be 24-hour for everyone while the window followed Windows, so the same alarm could read two ways.
const {dateFormat}=require('./intl-cache.cjs');
let twelve=false;
const uses12=locale=>{try{return ['h11','h12'].includes(new Intl.DateTimeFormat(locale||undefined,{hour:'numeric'}).resolvedOptions().hourCycle);}catch{return false;}};
function follow(locale){twelve=uses12(locale);return style();}
const style=()=>twelve?'h12':'h23';
// Any date text that ends in a time: extra options (weekday, day, month) go before it. English unless Greek is asked for.
function clockTime(when,options={},locale='en-GB'){
  const text=dateFormat(locale,{...options,hour:twelve?'numeric':'2-digit',minute:'2-digit',hourCycle:style()}).format(when instanceof Date?when:new Date(when));
  return twelve&&locale==='en-GB'?text.replace(/\s?([ap])\.?m\.?$/i,(_,half)=>' '+half.toUpperCase()+'M'):text;
}
// A stored "HH:MM" as the person reads it. Whole hours stay short on a 12-hour clock: "9 AM".
function clockOf(hhmm){
  const m=/^(\d{1,2}):(\d{2})$/.exec(String(hhmm||''));if(!m||!twelve)return String(hhmm||'');
  const h=Number(m[1]);return `${h%12||12}${m[2]==='00'?'':':'+m[2]} ${h<12?'AM':'PM'}`;
}
module.exports={follow,style,clockTime,clockOf};
