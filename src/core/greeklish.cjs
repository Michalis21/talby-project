'use strict';
// Greeklish: Greek typed in Latin letters ("anoixe to spotify", "vale xronometro 5 lepta").
// Letter-by-letter transliteration loses ω/ο and η/ι/υ, so this maps whole command words to the
// unaccented Greek the parsers already understand. Other words (app names, numbers) stay as typed.
// Callers use it only as a fallback when nothing else understood the text, and keep the result only
// when it is a real local action.
const WORDS={
  anoixe:'ανοιξε',anoikse:'ανοιξε',anixe:'ανοιξε',anikse:'ανοιξε',kleise:'κλεισε',klise:'κλεισε',
  vale:'βαλε',bale:'βαλε',vgale:'βγαλε',bgale:'βγαλε',paixe:'παιξε',paikse:'παιξε',pexe:'παιξε',pekse:'παιξε',
  stamata:'σταματα',synexise:'συνεχισε',sinexise:'συνεχισε',
  dynamose:'δυναμωσε',dinamose:'δυναμωσε',dunamose:'δυναμωσε',dynamwse:'δυναμωσε',dinamwse:'δυναμωσε',
  xamilose:'χαμηλωσε',hamilose:'χαμηλωσε',chamilose:'χαμηλωσε',xamhlwse:'χαμηλωσε',xamilwse:'χαμηλωσε',
  anevase:'ανεβασε',katevase:'κατεβασε',thymise:'θυμισε',thimise:'θυμισε',thymish:'θυμισε',
  akyrose:'ακυρωσε',akirose:'ακυρωσε',akyrwse:'ακυρωσε',akyro:'ακυρο',akiro:'ακυρο',
  kleidose:'κλειδωσε',klidose:'κλειδωσε',kleidwse:'κλειδωσε',psaxe:'ψαξε',psakse:'ψαξε',
  ksypna:'ξυπνα',xypna:'ξυπνα',xipna:'ξυπνα',ksipna:'ξυπνα',deixe:'δειξε',dixe:'δειξε',deikse:'δειξε',
  prosthese:'προσθεσε',prosthes:'προσθεσε',
  xronometro:'χρονομετρο',hronometro:'χρονομετρο',chronometro:'χρονομετρο',xronometra:'χρονομετρα',
  lepta:'λεπτα',lepto:'λεπτο',ora:'ωρα',wra:'ωρα',ores:'ωρες',wres:'ωρες',deuterolepta:'δευτερολεπτα',defterolepta:'δευτερολεπτα',misi:'μιση',
  entasi:'ενταση',entash:'ενταση',ixo:'ηχο',hxo:'ηχο',sigasi:'σιγαση',sigash:'σιγαση',
  foteinotita:'φωτεινοτητα',fwteinothta:'φωτεινοτητα',foteinothta:'φωτεινοτητα',fotinotita:'φωτεινοτητα',othoni:'οθονη',othonh:'οθονη',
  ypologisti:'υπολογιστη',ipologisti:'υπολογιστη',mpataria:'μπαταρια',
  kairo:'καιρο',kairos:'καιρος',kanei:'κανει',kani:'κανει',avrio:'αυριο',aurio:'αυριο',simera:'σημερα',shmera:'σημερα',
  epomeno:'επομενο',proigoumeno:'προηγουμενο',prohgoumeno:'προηγουμενο',tragoudi:'τραγουδι',mousiki:'μουσικη',mousikh:'μουσικη',
  pafsi:'παυση',pausi:'παυση',kalimera:'καλημερα',kalhmera:'καλημερα',
  ti:'τι',einai:'ειναι',ine:'ειναι',eine:'ειναι',to:'το',tin:'την',thn:'την',ton:'τον',ta:'τα',tis:'τις',sto:'στο',stin:'στην',sthn:'στην',sti:'στη',stis:'στις',
  mou:'μου',na:'να',se:'σε',kai:'και',gia:'για',me:'με',ena:'ενα',mia:'μια',poso:'ποσο',posi:'ποση',posh:'ποση',exo:'εχω',eho:'εχω',echo:'εχω',
  epanalave:'επαναλαβε',parathyro:'παραθυρο',parathiro:'παραθυρο',
};
// Words that make a text Greeklish rather than English: a command verb or Greek-only noun.
const MARKERS=new Set(['ανοιξε','κλεισε','βαλε','βγαλε','παιξε','σταματα','συνεχισε','δυναμωσε','χαμηλωσε','ανεβασε','κατεβασε','θυμισε','ακυρωσε','ακυρο','κλειδωσε','ψαξε','ξυπνα','δειξε','προσθεσε','χρονομετρο','ενταση','σιγαση','φωτεινοτητα','καιρο','καιρος','επομενο','προηγουμενο','τραγουδι','μουσικη','παυση','καλημερα','μπαταρια','επαναλαβε','ωρα','ωρες','λεπτα']);
function fromGreeklish(text){
  if(typeof text!=='string'||text.length>200||/[Ͱ-Ͽἀ-῿]/.test(text))return null;
  const tokens=text.trim().replace(/[?!.;]+$/,'').split(/\s+/);if(!tokens.length||tokens.length>12)return null;
  let marker=false,converted=0;
  const out=tokens.map(t=>{const k=t.toLowerCase();const g=Object.hasOwn(WORDS,k)?WORDS[k]:null;if(!g)return t;converted++;if(MARKERS.has(g))marker=true;return g;});
  // Mostly Greek words, with at least one command word: "anoixe to spotify" yes, "to be or not" no.
  if(!marker||converted*2<tokens.length)return null;
  return out.join(' ');
}
module.exports={fromGreeklish};
