/* Tolby brief card: Pip and one-tap chips under a morning brief or evening wrap. Pure; the chips just say what you could say. */
window.TalbyBriefCard=(function(){
  const BRIEF=/^[^\n]{1,40}’s (morning brief|evening wrap)\b/;
  const isBrief=text=>BRIEF.test(String(text||''));
  // Pip greets the morning brief with a found shell and settles for the evening wrap (head tucked), so the card feels like the time of day.
  const isEvening=text=>/^[^\n]{1,40}’s evening wrap\b/.test(String(text||''));
  function chipsFor(text){
    const t=String(text||''),chips=[];
    if(!isBrief(t))return chips;
    if(/Say “Move them to tomorrow”/.test(t))chips.push({icon:'moon',label:'Move them to tomorrow',say:'Move them to tomorrow'});
    if(/• Follow-up:/.test(t))chips.push({icon:'check',label:'Do the follow-ups',say:'Tolby, do them'});
    if(/• Email: /.test(t))chips.push({icon:'mail',label:'Who emailed?',say:'Any unread email?'});
    chips.push({icon:'eye',label:'What did I miss?',say:'What did I miss?'});
    chips.push({icon:'why',label:'Why this?',say:'Why did you tell me that'});
    // Three actions at most, and the quiet “Not useful” always stays (it is how Tolby learns when to speak).
    return [...chips.slice(0,3),{icon:'hush',label:'Not useful',say:'That wasn’t useful',quiet:true}];
  }
  // "Closest things I can do: “A” or “B”." under a refusal: one tap says the nearest command that works (never a dead end).
  function tryChips(text){
    const m=/Closest things I can do: ([^\n]+?)\.?$/m.exec(String(text||''));
    return m?[...m[1].matchAll(/“([^”]{2,80})”/g)].map(x=>({label:x[1],say:x[1]})).slice(0,3):[];
  }
  // "Saved “work mode”: Chrome, Notepad. …" from Save my open apps: a card with the apps and one tap to start them.
  function workspace(text){
    const m=/^Saved “([^”]{3,60})”: ([^.\n]{2,200})\.[^\n]*Say “Start [^”]+” any time to open them together/.exec(String(text||''));
    return m?{name:m[1],apps:m[2].split(/,\s*/).map(x=>x.trim()).filter(Boolean).slice(0,6)}:null;
  }
  return {isBrief,isEvening,chipsFor,tryChips,workspace};
})();
