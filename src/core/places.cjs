'use strict';
// "Search for flights to roam", "the weather in pairs": a city that came back as an everyday word. A recogniser writes a
// place it knows with a capital letter, so only a small-letter word is looked at, only right after words that ask for
// a place, and only when it sounds almost exactly like one of the cities people travel to and ask about most.
const {closest,startsAlike}=require('./sounds-like.cjs');
const PLACES=['Rome','Paris','London','Athens','Berlin','Madrid','Barcelona','Lisbon','Porto','Milan','Venice','Florence','Naples','Vienna','Prague','Budapest','Warsaw','Krakow','Amsterdam','Brussels',
  'Dublin','Edinburgh','Glasgow','Manchester','Liverpool','Birmingham','Munich','Hamburg','Frankfurt','Cologne','Zurich','Geneva','Copenhagen','Stockholm','Oslo','Helsinki','Reykjavik','Istanbul',
  'Thessaloniki','Santorini','Mykonos','Crete','Cyprus','Malta','Sofia','Bucharest','Belgrade','Zagreb','Dubrovnik','New York','Los Angeles','San Francisco','San Diego','Chicago','Boston','Seattle','Miami',
  'Las Vegas','Washington','Philadelphia','Houston','Dallas','Austin','Denver','Atlanta','Orlando','Phoenix','Toronto','Montreal','Vancouver','Mexico City','Cancun','Buenos Aires','Rio de Janeiro','Sao Paulo',
  'Lima','Bogota','Santiago','Tokyo','Osaka','Kyoto','Seoul','Beijing','Shanghai','Hong Kong','Singapore','Bangkok','Phuket','Bali','Jakarta','Manila','Hanoi','Kuala Lumpur','Delhi','Mumbai','Bangalore','Chennai',
  'Kolkata','Hyderabad','Karachi','Lahore','Dhaka','Kathmandu','Colombo','Dubai','Abu Dhabi','Doha','Riyadh','Cairo','Marrakesh','Casablanca','Lagos','Accra','Nairobi','Cape Town','Johannesburg','Sydney','Melbourne',
  'Brisbane','Perth','Auckland'];
const ASK=/^(.*\b(?:(?:[Ff]lights?|fly|trains?|bus(?:es)?|ferr(?:y|ies)|tickets?|trips?|directions|travel) (?:from .+ )?to|(?:hotels?|weather|forecast|temperature|restaurants?|apartments?|time(?: is it)?) (?:is |like )?in) )([a-z][a-z' ]{2,24}?)((?: (?:today|tonight|tomorrow|now|right now|next \w+|this \w+|on \w+|in \w+|for \w+))?[.!?]?)$/;
// Too far off to match by sound, but this is what recognisers wrote, and none of them is somewhere to fly to.
const HEARD=[[/^(?:home|roll|role|roam|rum|room|row|roll them|roam in)$/,'Rome'],[/^(?:parish|pairs|perish)$/,'Paris'],[/^(?:burlin|merlin)$/,'Berlin'],[/^(?:lawn done|land in|lond on)$/,'London']];
const PLAIN=/^(?:the|my|our|your|a|an|this|that|here|there|where|which|what|any|some|somewhere|anywhere|me|it|town|work|school|celsius|fahrenheit)\b/;
function placeName(text){
  const m=ASK.exec(String(text||''));if(!m)return text;
  const heard=m[2].trim();
  // "What time is it at home" and "restaurants in town" mean what they say; only a journey "to home" is Rome.
  const travel=/ to $/.test(m[1]),said=HEARD.find(([re])=>re.test(heard))?.[1];
  if(said&&(travel||!/^(?:home|room|role|roll|row)$/.test(heard)))return m[1]+said+m[3];
  if(PLAIN.test(heard))return text;
  const known=PLACES.find(p=>p.toLowerCase()===heard);if(known)return m[1]+known+m[3];
  const found=closest(heard,PLACES,{least:0.8,lead:0.06});
  return found&&startsAlike(heard,found.name)?m[1]+found.name+m[3]:text;
}
module.exports={placeName,PLACES};
