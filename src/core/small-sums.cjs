'use strict';
// The sums people say in words (CAT-A382): "half of 370", "double 45", "20% off 80 dollars", "the average of 4, 8 and 12".
const NUM='(\\d+(?:[.,]\\d{3})*(?:[.,]\\d+)?)',MONEY='([$€£]?) ?'+NUM+'(?: (dollars?|bucks|euros?|pounds?|quid))?';
// "1,250" is a thousand and "1,5" one and a half, as people here write both.
const value=t=>Number(/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(t)?t.replace(/,/g,''):t.replace(',','.'));
const say=n=>new Intl.NumberFormat('en-US',{maximumFractionDigits:4}).format(Number(n.toPrecision(12)));
const PARTS={half:2,'a half':2,'one half':2,'a third':3,'one third':3,'a quarter':4,'one quarter':4,'a fifth':5,'one fifth':5,'a sixth':6,'an eighth':8,'a tenth':10,'one tenth':10,'two thirds':1.5,'three quarters':4/3};
const TIMES={double:2,twice:2,'two times':2,triple:3,'three times':3,quadruple:4};
const HEAD="(?:(?:what(?:'s| is)|calculate|how much is|tell me) )?";
const rx={
  part:new RegExp(`^${HEAD}(${Object.keys(PARTS).join('|')}) (?:of )?${MONEY}$`),
  times:new RegExp(`^${HEAD}(${Object.keys(TIMES).join('|')}) (?:of )?${MONEY}$`),
  off:new RegExp(`^${HEAD}${NUM} ?% (?:off|discount on|less than) (?:of )?${MONEY}$`),
  change:new RegExp(`^${HEAD}${MONEY} (minus|less|plus|with|and) (?:a )?${NUM} ?%(?: (off|discount|tax|vat|tip))?$`),
  mean:/^(?:(?:what(?:'s| is)|calculate|find) )?(?:the )?(?:average|mean) of ([\d., and]{3,120})$/
};
function smallSum(s){
  if(!/\d/.test(s))return null;let m;
  // Money keeps its name: "64 dollars", "€64".
  const money=(n,sign,word)=>sign||word?`${sign||''}${n%1?new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n):say(n)}${word?' '+word:''}`:say(n);
  if((m=rx.part.exec(s)))return `${m[1][0].toUpperCase()+m[1].slice(1)} of ${money(value(m[3]),m[2],m[4])} is ${money(value(m[3])/PARTS[m[1]],m[2],m[4])}.`;
  if((m=rx.times.exec(s)))return `${m[1][0].toUpperCase()+m[1].slice(1)} ${money(value(m[3]),m[2],m[4])} is ${money(value(m[3])*TIMES[m[1]],m[2],m[4])}.`;
  if((m=rx.off.exec(s))){const p=value(m[1]),whole=value(m[3]),cut=whole*p/100;return p>100?null:`${say(p)}% off ${money(whole,m[2],m[4])} is ${money(whole-cut,m[2],m[4])} (you save ${money(cut,m[2],m[4])}).`;}
  if((m=rx.change.exec(s))){
    const whole=value(m[2]),p=value(m[5]),less=/minus|less/.test(m[4])||/off|discount/.test(m[6]||'');if(less&&p>100||/with|and/.test(m[4])&&!m[6])return null;
    return `${money(whole,m[1],m[3])} ${less?'minus':'plus'} ${say(p)}% is ${money(whole*(1+(less?-p:p)/100),m[1],m[3])}.`;
  }
  if((m=rx.mean.exec(s))){const list=m[1].split(/\s*,\s*(?:and )?|\s+and\s+|\s+/).filter(Boolean);
    if(list.length<2||list.length>40||list.some(x=>!/^\d+(?:\.\d+)?$/.test(x)))return null;return `The average is ${say(list.reduce((a,b)=>a+Number(b),0)/list.length)}.`;}
  return null;
}
module.exports={smallSum};
