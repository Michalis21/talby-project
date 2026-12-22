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
  // True when every numbered line became a step, so the card can stand in for the words on screen.
  const rehearsalComplete=text=>{const n=(String(text||'').match(/^\s*\d+\. /gm)||[]).length;return n>0&&n===rehearsalSteps(text).length;};
  // Screen X-ray: "Emails (1): a@b.com · c@d.org" lines become tap-to-copy chips.
  const isXray=text=>/^Screen X-ray of your /.test(String(text||''));
  function xray(text){
    const lines=String(text||'').split('\n');const head=lines[0]||'';
    const groups=lines.slice(1).map(l=>/^([A-Za-z ]+) \((\d+)\): (.+)$/.exec(l.trim())).filter(Boolean).map(m=>m[1]==='Numbers'?{label:m[1],count:+m[2],total:m[3].replace(/^total /,''),items:[]}:{label:m[1],count:+m[2],items:m[3].split(' · ').map(x=>x.trim()).filter(Boolean)});
    const app=/^Screen X-ray of your (.{1,40}?) window:/.exec(head)?.[1]||'',empty=/^Nothing to pull out/.test(lines[1]||''),said=lines.slice(1).filter(l=>l.trim()).length;
    return {head,app:app==='window'?'':app,groups,empty,complete:empty||said>0&&said===groups.length};
  }
  return {isReceipts,rows,readChip,isRehearsal,rehearsalSteps,rehearsalComplete,isXray,xray};
})();
