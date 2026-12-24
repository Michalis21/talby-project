'use strict';
// Shopping (CAT-A533): “find me an affordable North Face jacket” opens a shop sorted cheapest first; “buy me this” puts
// what is on screen in the cart. No AI is asked. Talby never fills in an address or card, and never places an order.
const {fold}=require('./screen-memory.cjs');
const PRICE=/\b(?:affordable|cheap(?:est|er)?|inexpensive|budget[- ]friendly|budget|low[- ]cost|not (?:too )?expensive)\b/i;
const lead=/^(?:(?:hey|ok(?:ay)?)[ ,]+)?(?:(?:talby|tolby)[ ,]+)?(?:(?:can|could|would) you )?(?:please )?/i;
function parseShop(text){
  if(typeof text!=='string'||text.length>200)return null;
  const s=text.trim().replace(lead,'').replace(/[.!?]+$/,'');
  if(/^(?:(?:ok(?:ay)?|now|so)[ ,]+)*(?:please )?(?:buy (?:me )?(?:this|that)\b|order (?:me )?this\b|add (?:this|that|it)(?: \w+){0,2} to (?:my |the )?(?:cart|basket|bag)\b|(?:buy|order) it\b)/i.test(s))return {op:'buy'};
  const found=s.match(/^(?:find|look for|get|search for|shop for)(?: me)? (.+)$/i);
  if(!found||!PRICE.test(found[1]))return null;
  const query=found[1]
    .replace(new RegExp(PRICE,'gi'),' ')
    .replace(/\b(?:and )?(?:it )?(?:must|has to|should|needs to) be(?: in| from| by)?\b/gi,' ')
    .replace(/\b(?:(?:for|with a) )?(?:preference(?: for)?|preferably|if possible|please)\b/gi,' ')
    .replace(/[,;()"“”]/g,' ')
    .split(/\s+/).filter((w,i,all)=>w&&!/^(?:a|an|the|some|any|and|or|for|me|of)$/i.test(w)&&all.findIndex(o=>o.toLowerCase()===w.toLowerCase())===i).join(' ').slice(0,80);
  // A file, a folder or a place is not something to buy.
  return query&&!/\b(?:files?|folders?|documents?|photos?|emails?|restaurants?|hotels?|flights?|way|route)\b/i.test(query)?{op:'find',query}:null;
}
// The nearest Amazon to the PC's region setting (not its location), cheapest first.
const SHOPS={US:'www.amazon.com',GB:'www.amazon.co.uk',DE:'www.amazon.de',AT:'www.amazon.de',GR:'www.amazon.de',CY:'www.amazon.de',FR:'www.amazon.fr',IT:'www.amazon.it',ES:'www.amazon.es',NL:'www.amazon.nl',BE:'www.amazon.com.be',SE:'www.amazon.se',PL:'www.amazon.pl',CA:'www.amazon.ca',AU:'www.amazon.com.au',JP:'www.amazon.co.jp',IN:'www.amazon.in',IE:'www.amazon.ie'};
const searchUrl=(query,country)=>`https://${SHOPS[String(country||'').toUpperCase()]||SHOPS.US}/s?k=${encodeURIComponent(query)}&s=price-asc-rank`;
const ADD=/^(?:add (?:(?:item|this) )?to (?:my |shopping )?(?:cart|basket|bag)|add to (?:shopping )?(?:cart|basket|bag)|in den (?:einkaufswagen|warenkorb)|ajouter au panier|aggiungi al carrello|añadir a la cesta|προσθήκη στο καλάθι)$/;
const addButton=items=>(Array.isArray(items)?items:[]).find(i=>ADD.test(fold(i.name||'').trim()))||null;
// Proof is something the page says only after it went in.
const PROOF=/added to (?:your )?(?:cart|basket|bag)|(?:is|was) added|zum einkaufswagen hinzugefügt|ajouté au panier|aggiunto al carrello|añadido a la cesta|προστέθηκε στο καλάθι|proceed to checkout|zur kasse gehen/i;
const added=(before,after)=>{const count=t=>(String(t).match(new RegExp(PROOF,'gi'))||[]).length;return count(after)>count(before);};
module.exports={parseShop,searchUrl,addButton,added};
