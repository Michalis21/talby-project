/* Receipts card (CAT-A272): "Show my receipts" as a tidy timeline with a proof chip per action. Pure parser; the words stay in the message for screen readers. */
window.TalbyReceipts=(function(){
  const HEAD=/^Receipts from today/;
  const isReceipts=text=>HEAD.test(String(text||''));
  function rows(text){
    return String(text||'').split('\n').map(l=>/^(\d{1,2}[:.]\d{2}(?:\s?[AP]M)?) · ([^·]+?) · ([^(·]+?)(?: \(([^)]+)\))?(?: · (\d+(?:\.\d)? (?:ms|s)))?$/i.exec(l.trim()))
      .filter(Boolean).map(m=>({time:m[1],name:m[2].trim(),outcome:m[3].trim(),proof:m[4]||'',took:m[5]||'',good:/^(Confirmed|Done|Answered)$/.test(m[3].trim())}));
  }
  // Ask the screen: "Read 18 words from your notepad window on this PC." becomes a small privacy chip.
  const READ=/Read (\d+) words from your (.{1,40}?) window on this PC\./;
  const readChip=text=>{const m=READ.exec(String(text||''));return m?{words:+m[1],app:m[2]}:null;};
  // Rehearse: "Rehearsal for “…” (nothing has run):" then "1. Operation: what. Touches: X. Undo hint".
  const isRehearsal=text=>/^Rehearsal for “/.test(String(text||''));
  function rehearsalSteps(text){
    return String(text||'').split('\n').map(l=>/^(\d)\. ([^:]+): (.+?)\. Touches: (.+?)\. (.+)$/.exec(l.trim())).filter(Boolean)
      .map(m=>({n:+m[1],op:m[2],what:m[3],touches:m[4],undo:m[5].replace(/\.$/,'')}));
  }
  return {isReceipts,rows,readChip,isRehearsal,rehearsalSteps};
})();
