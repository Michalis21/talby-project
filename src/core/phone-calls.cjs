'use strict';
// "Call an ambulance", "ring mum", "FaceTime Anna on WhatsApp" (CAT-A377). Talby can't place phone calls, and says so at once
// instead of letting an AI answer sound as if a call is under way. In an emergency it gives the number for where this PC is.
const EMERGENCY=/^(?:(?:please|quick(?:ly)?|help|hey|now|can you|could you)[, ]+)*(?:(?:call|ring|phone|dial|get)(?: me| us)?(?: for)?|(?:i|we) need)(?: (?:an?|the))? (?:ambulance|police|cops|fire (?:brigade|department|service|engine|truck)|firefighters|paramedics?|emergency(?: services?| number)?|911|999|112|000|triple zero|nine one one|nine nine nine|one one two)(?: (?:for me|now|right now|please|immediately|quick(?:ly)?))*$/;
const NORTH=/^(?:America\/(?:New_York|Detroit|Chicago|Denver|Boise|Phoenix|Los_Angeles|Anchorage|Toronto|Vancouver|Edmonton|Winnipeg|Halifax|Regina|St_Johns)|Pacific\/Honolulu)$/;
function emergencyNumber(zone){return zone==='Europe/London'?'999':/^Europe\/|^Atlantic\/Reykjavik$|^Asia\/Nicosia$/.test(zone)?'112':NORTH.test(zone)?'911':/^Australia\//.test(zone)?'000':null;}

const PEOPLE='(?:my |the )?(?:mum|mom|mother|dad|father|parents|wife|husband|brother|sister|son|daughter|girlfriend|boyfriend|partner|boss|manager|doctor|dentist|vet|landlord|office|bank|school|plumber|electrician|hotel|restaurant|pharmacy|grandma|grandpa|gran|nan|granny|aunt|uncle)';
const APP='(?: (?:on|via|with|using|over|through) (whats ?app|teams|microsoft teams|zoom|skype|messenger|telegram|viber|signal|discord|slack|facetime|my phone|the phone|phone))?';
const END='(?: (?:for me|now|right now|please|back))*$';
const KNOWN=new RegExp(`^(?:(?:please|can you|could you|would you) )*(?:call|ring|phone|dial|facetime|face time|(?:video|voice)[ -]?call)(?: up)? (${PEOPLE})${APP}${END}`);
// Anyone else needs "call" or "video call": "ring light" and "phone case" are things, not people.
const NAMED=new RegExp(`^(?:(?:please|can you|could you|would you) )*(?:call|dial|facetime|(?:video|voice)[ -]?call)(?: up)? ((?!(?:tolby|talby|you|yourselves|him|her|me|us|it|this|that|these|those|them|off|on|out|of|for|in|into|up|a|an|and|the|to|back|from|with|by|again|everyone|yourself|myself|cent(?:er|re)s?|stack|log|logs|history|duty|recording|quality|volume|settings)(?: |$))[\\p{L}'-]{2,20}(?: (?!cent(?:er|re)$)[\\p{L}'-]{2,20})?)${APP}${END}`,'u');
const APPS={whatsapp:'WhatsApp','whats app':'WhatsApp',teams:'Teams','microsoft teams':'Teams',zoom:'Zoom',skype:'Skype',messenger:'Messenger',telegram:'Telegram',viber:'Viber',signal:'Signal',discord:'Discord',slack:'Slack'};
const answer=result=>({type:'calculation',result});

function phoneCall(text,{timeZone}={}){
  if(typeof text!=='string'||text.length>90)return null;
  const s=text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[’‘]/g,"'").replace(/[.!?]+$/,'').replace(/[!.]+/g,',').replace(/\s+/g,' ').trim();
  const asked=/^what(?:'s| is) the (?:emergency (?:services )?(?:phone )?number|number for (?:an? |the )?(?:ambulance|police|emergency services|emergencies))(?: here)?$/.test(s);
  if(asked||EMERGENCY.test(s)){
    let zone=timeZone;if(!zone)try{zone=Intl.DateTimeFormat().resolvedOptions().timeZone;}catch{}
    const number=emergencyNumber(zone||'');
    return answer(asked&&number?`Call ${number}.`:number?`I can’t make phone calls. Call ${number} from a phone right now.`:'I can’t make phone calls. Call from a phone right now: 112 in Europe and many other countries, 999 in the UK, 911 in the US and Canada, 000 in Australia.');
  }
  const m=KNOWN.exec(s)||NAMED.exec(s);if(!m)return null;
  const app=APPS[m[2]]||'WhatsApp',name=m[1].replace(/^(?:my|the) /,''),at=text.toLowerCase().indexOf(name),written=at<0?name:text.slice(at,at+name.length); // as it was said, capitals included
  const who=/^my /.test(m[1])?`your ${written}`:/^the /.test(m[1])?`the ${written}`:written;
  return answer(`I can’t ring ${KNOWN.test(s)?who:who.replace(/(^|[\s'-])\p{Ll}/gu,c=>c.toLocaleUpperCase())} myself. Say “Open ${app}” and you can call from there.`);
}
module.exports={phoneCall,emergencyNumber};
