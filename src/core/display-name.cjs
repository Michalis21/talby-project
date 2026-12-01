'use strict';
const {default:romanize}=require('./vendor/any-ascii/any-ascii.js');

function latinDisplayName(value){
  if(typeof value!=='string')return null;
  const name=value.normalize('NFC').trim().slice(0,120);
  const parts=name.split(/\s+/u).map(part=>{
    if(/^[\p{Script=Latin}\p{Mark}'’-]+$/u.test(part))return part;
    return romanize(part.replace(/[^\p{Letter}\p{Mark}'’-]/gu,'')).trim();
  });
  return parts.filter(part=>/\p{Letter}/u.test(part)).join(' ')||null;
}
module.exports={latinDisplayName};
