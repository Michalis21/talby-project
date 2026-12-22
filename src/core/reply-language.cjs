'use strict';
// Replies in the person's language. Local actions write their results in English; when the request
// was Greek (or Greeklish), the common results are given in Greek. Each rule matches a whole
// sentence exactly, so a reply is translated sentence by sentence or left in English when unknown,
// never half-guessed. Names (apps, files, labels) are carried over as they are.
const unit=(n,one,many)=>n+' '+(n==='1'?one:many);
const dur=d=>d.replace(/(\d+) h\b/g,(m,n)=>unit(n,'ώρα','ώρες')).replace(/(\d+) min\b/g,(m,n)=>unit(n,'λεπτό','λεπτά')).replace(/(\d+) s\b/g,(m,n)=>unit(n,'δευτερόλεπτο','δευτερόλεπτα'));
const RULES=[
  [/^Volume is at (\d+)%\.$/,m=>`Η ένταση είναι στο ${m[1]}%.`],
  [/^Screen brightness is at (\d+)%\.$/,m=>`Η φωτεινότητα είναι στο ${m[1]}%.`],
  [/^It was already at the maximum\.$/,()=>'Ήταν ήδη στο μέγιστο.'],
  [/^It was already at zero\.$/,()=>'Ήταν ήδη στο μηδέν.'],
  [/^It was already at the lowest level\.$/,()=>'Ήταν ήδη στο χαμηλότερο επίπεδο.'],
  [/^Sound is muted\.$/,()=>'Ο ήχος είναι σε σίγαση.'],
  [/^Sound is on at (\d+)%\.$/,m=>`Ο ήχος είναι ανοιχτός στο ${m[1]}%.`],
  [/^Locked your computer\.$/,()=>'Κλείδωσα τον υπολογιστή.'],
  [/^Battery is at (\d+)% and charging\.$/,m=>`Η μπαταρία είναι στο ${m[1]}% και φορτίζει.`],
  [/^Battery is at (\d+)% and plugged in\.$/,m=>`Η μπαταρία είναι στο ${m[1]}% και στην πρίζα.`],
  [/^Battery is at (\d+)% with about (.+) left\.$/,m=>`Η μπαταρία είναι στο ${m[1]}%, με περίπου ${dur(m[2])} ακόμα.`],
  [/^Battery is at (\d+)%\.$/,m=>`Η μπαταρία είναι στο ${m[1]}%.`],
  [/^Battery saver is on\.$/,()=>'Η εξοικονόμηση μπαταρίας είναι ενεργή.'],
  [/^Windows confirmed its window\.$/,()=>'Τα Windows επιβεβαίωσαν το παράθυρό του.'],
  [/^(.+) is already open\.$/,m=>`Το ${m[1]} είναι ήδη ανοιχτό.`],
  [/^Opened (?!your )(.+)\.$/,m=>`Άνοιξα το ${m[1]}.`],
  [/^Sent (.+) to your default browser\.$/,m=>`Έστειλα το ${m[1]} στον προεπιλεγμένο browser.`],
  [/^The page itself was not checked\.$/,()=>'Δεν έλεγξα την ίδια τη σελίδα.'],
  [/^Opened your (\w+) folder\.$/,m=>`Άνοιξα τον φάκελο ${m[1]}.`],
  [/^Timer set for (.+)\.$/,m=>`Το χρονόμετρο ξεκίνησε για ${dur(m[1])}.`],
  [/^Reminder set for (.+)\.$/,m=>`Η υπενθύμιση ορίστηκε σε ${dur(m[1])}.`],
  [/^Alarm set for (\d{1,2}:\d\d(?: [AP]M)?), (.+) from now\.$/,m=>`Το ξυπνητήρι ορίστηκε για τις ${m[1]}, σε ${dur(m[2])}.`],
  [/^It rings while your PC is awake and Talby is running\.$/,()=>'Χτυπά όσο ο υπολογιστής είναι ανοιχτός και το Talby τρέχει.'],
  [/^(\d+) timers? cancelled\.$/,m=>m[1]==='1'?'Ακύρωσα 1 χρονόμετρο.':`Ακύρωσα ${m[1]} χρονόμετρα.`],
  [/^No active timers or reminders to cancel\.$/,()=>'Δεν υπάρχουν ενεργά χρονόμετρα ή υπενθυμίσεις για ακύρωση.'],
  [/^There’s no active timer or alarm right now\.$/,()=>'Δεν υπάρχει ενεργό χρονόμετρο ή ξυπνητήρι αυτή τη στιγμή.'],
  [/^Paused (.+) with (.+) left\.$/,m=>`Πάγωσα ${m[1]==='your timer'?'το χρονόμετρο':m[1]}, με ${dur(m[2])} ακόμα.`],
  [/^Say “resume the timer” to continue\.$/,()=>'Πες «συνέχισε το χρονόμετρο» για να συνεχίσει.'],
  [/^Resumed (.+)\.$/,m=>`Συνέχισα ${m[1]==='your timer'?'το χρονόμετρο':m[1]}.`],
  [/^Added (\d+) minutes? to (.+)\.$/,m=>`Πρόσθεσα ${m[1]} ${m[1]==='1'?'λεπτό':'λεπτά'} ${m[2]==='your timer'?'στο χρονόμετρο':'σε '+m[2]}.`],
  [/^(.+) left\.$/,m=>/^\d+ (?:h|min|s)\b/.test(m[1])?`Απομένουν ${dur(m[1])}.`:null],
  [/^Skipped to the next track using the media key\.$/,()=>'Πέρασα στο επόμενο κομμάτι με το πλήκτρο πολυμέσων.'],
  [/^Went back a track using the media key\.$/,()=>'Γύρισα ένα κομμάτι πίσω με το πλήκτρο πολυμέσων.'],
  [/^Pressed play\/pause using the media key\.$/,()=>'Πάτησα αναπαραγωγή/παύση με το πλήκτρο πολυμέσων.'],
  [/^Stopped playback using the media key\.$/,()=>'Σταμάτησα την αναπαραγωγή με το πλήκτρο πολυμέσων.'],
  [/^Windows doesn’t confirm what the player did, so check the player if it matters\.$/,()=>'Τα Windows δεν επιβεβαιώνουν τι έκανε η εφαρμογή, οπότε έλεγξέ την αν σε ενδιαφέρει.'],
  [/^Closed (.+)\.$/,m=>`Έκλεισα το ${m[1]}.`],
  [/^Switched to (.+)\.$/,m=>`Πήγα στο ${m[1]}.`],
  [/^Minimized (.+)\.$/,m=>`Ελαχιστοποίησα το ${m[1]}.`],
  [/^Maximized (.+)\.$/,m=>`Μεγιστοποίησα το ${m[1]}.`],
  [/^Restored (.+)\.$/,m=>`Επανέφερα το ${m[1]}.`],
  [/^Your note was saved and verified\.$/,()=>'Η σημείωση αποθηκεύτηκε και επιβεβαιώθηκε.'],
  [/^Cancelled$/,()=>'Ακυρώθηκε'],
];
// Split after a full stop that ends a sentence, keeping names such as "talby.app" whole.
const sentences=text=>text.split(/(?<=\.)\s+(?=\p{Lu}|“|\d)/u);
// Whole replies that carry a free-text label after the first sentence.
const WHOLE=[[/^I’ll remind you at (\d{1,2}:\d\d(?: [AP]M)?), in [^:]+: (.+)$/s,m=>`Θα στο θυμίσω στις ${m[1]}: ${m[2]}`],[/^Reminder set for (\d[^.]*)\. (.+)$/s,m=>`Η υπενθύμιση ορίστηκε σε ${dur(m[1])}: ${m[2]}`]];
function toGreek(message){
  if(typeof message!=='string'||!message||/\n/.test(message))return message;
  for(const [re,fn] of WHOLE){const m=message.trim().match(re);if(m)return fn(m);}
  const parts=sentences(message.trim());
  const out=parts.map(p=>{for(const [re,fn] of RULES){const m=p.match(re);if(m){const g=fn(m);if(g)return g;}}return null;});
  // All or nothing: a reply that is half Greek and half English reads worse than English.
  return out.every(Boolean)?out.join(' '):message;
}
module.exports={toGreek};
