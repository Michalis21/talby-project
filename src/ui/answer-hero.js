'use strict';
// Answer-first: a quick answer worked out on this PC ("3/4 is 75%.") shows its result large above the
// sentence, so it reads at a glance. Only the figure is lifted out; the full sentence stays underneath
// (and is what screen readers hear). Returns '' when there is no single short result to show.
(function(root){
  const SHORT=24;
  const clean=t=>t.replace(/\s*\([^)]*\)\s*/g,' ').replace(/[.!]+$/,'').replace(/\s+/g,' ').trim();
  function heroOf(text){
    if(typeof text!=='string')return '';
    const first=text.split('\n')[0].trim();if(!first||first.length>140)return '';
    const sentence=first.split(/(?<=[.!?])\s+(?=[A-Z“"])/)[0];
    let m;
    // "7! = 5,040", "1 cup = 16 tablespoons"
    if((m=sentence.match(/[=≈]\s*([^=≈]+)$/))){const v=clean(m[1]);if(v.length<=SHORT&&/\d/.test(v))return v;}
    // "3/4 is 75%.", "25% off 80 is 60 (you save 20)."
    if((m=sentence.match(/\bis\s+([^]+?)[.!]?$/))){const v=clean(m[1]);if(v.length<=SHORT&&/\d/.test(v)&&!/\b(?:is|are|was)\b/.test(v))return v;}
    // "541 minutes until midnight.", "2 hours and 31 minutes until 5:30 PM."
    if((m=sentence.match(/^(\d[\d,.:/]*\s?(?:%|[a-z]+)?(?: and \d+ [a-z]+)?)\s+(?:until|since|left|to go)\b/i))){const v=clean(m[1]);if(v.length<=SHORT)return v;}
    // A whole answer that is one word or figure: "Yes.", "Heads.", "MMXXVI."
    if(/^[\p{L}\p{N},.%:/-]{1,12}[.!]?$/u.test(first))return clean(first);
    return '';
  }
  const api={heroOf};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.TalbyHero=api;
})(typeof window==='object'?window:globalThis);
