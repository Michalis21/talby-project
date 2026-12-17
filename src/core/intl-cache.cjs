'use strict';
// Building an Intl formatter is the slow part of toLocaleTimeString()/toLocaleString(): V8 creates a
// fresh one on every call. Talby formats clock times and numbers on hot paths (every "what time is it",
// every reminder label), so formatters are built once per locale+options and reused. Bounded so an
// unexpected stream of option combinations can never grow memory.
const LIMIT=64;
const dates=new Map(),numbers=new Map();
function get(map,Ctor,locale,options){
  const key=locale+'|'+JSON.stringify(options||{});
  let f=map.get(key);
  if(!f){if(map.size>=LIMIT)map.clear();f=new Ctor(locale,options);map.set(key,f);}
  return f;
}
const dateFormat=(locale,options)=>get(dates,Intl.DateTimeFormat,locale,options);
const numberFormat=(locale,options)=>get(numbers,Intl.NumberFormat,locale,options);
module.exports={dateFormat,numberFormat};
