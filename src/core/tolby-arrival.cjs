'use strict';
// Arrival: the first time you wake or unlock the PC in the morning, Tolby offers your brief right there, once a day, with one tap.
// No fixed clock to set; it follows when you actually arrive. Counts nothing, stores only the day it last offered.
const dayKey=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
// level: Tolby level; lastDay: settings.tolbyArriveDay; off: settings.tolbyArriveOff; briefToday: a brief or wrap already ran today.
function shouldOffer({now=new Date(),level='observe',lastDay='',off=false,briefToday=false}={}){
  if(off||briefToday||(level!=='suggest'&&level!=='execute'))return false;
  const h=now.getHours();if(h<5||h>=12)return false;
  return lastDay!==dayKey(now);
}
function offerFor(name='Tolby',now=new Date()){
  const h=now.getHours();
  return {text:`${h<9?'Good morning':'Hello'}. Your day is ready when you are.`,say:`${name}, brief me now`,why:'You just woke or unlocked the PC for the first time today. Tolby offers this once a day and keeps no record beyond the date.'};
}
function parseArrival(text){
  const s=String(text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z ]+/g,' ').replace(/\s+/g,' ').trim();
  if(!/^(?:hey )?(?:tolby|talby) /.test(s))return null;const t=s.replace(/^(?:hey )?(?:tolby|talby) /,'');
  if(/^(?:stop|dont) (?:greeting|saying hello|offering (?:my )?brief)(?: to me)?(?: in the morning| each morning| every morning)?$|^no (?:morning )?hello$|^(?:turn|switch) (?:off )?(?:the )?(?:morning )?(?:hello|greeting)(?: off)?$/.test(t))return {type:'help',topic:'tolby-arrival',off:true};
  if(/^(?:greet me|say hello|offer my brief) (?:again )?(?:in the morning|each morning|every morning|again)$|^(?:turn|switch) (?:on )?(?:the )?(?:morning )?(?:hello|greeting)(?: on)?$/.test(t))return {type:'help',topic:'tolby-arrival',off:false};
  return null;
}
module.exports={shouldOffer,offerFor,parseArrival,dayKey};
