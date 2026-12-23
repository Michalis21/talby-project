'use strict';
// node scripts/score-accents.cjs OUT.json
// Reads what scripts/benchmark-accents.py heard and asks the real request parser whether it
// leads to the same action as the words that were spoken. "10" for "ten" is therefore not a miss.
const fs=require('node:fs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {ownName}=require('../src/core/own-name.cjs');
const {fixMisheard}=require('../src/core/misheard.cjs');
const now=Date.now();
// Times differ by the milliseconds between two calls; the words Mr. Beast and MrBeast find the same show.
const plain=value=>JSON.stringify(value,(key,v)=>typeof v==='number'&&v>1e11?Math.round(v/60000):typeof v==='string'?v.toLowerCase().replace(/mr\.? ?beast(?:['’]?s)?/g,'mrbeast').replace(/cold play/g,'coldplay').replace(/[.,]+$/,''):v);
const action=text=>{try{const {original,...intent}=interpretRequest(ownName(text),{now});return plain(intent);}catch(error){return 'error '+error.message;}};
// The app repairs names by ear against what is installed, so the score does the same with a usual Windows PC.
const HERE_APPS={installed:['Notepad','Calculator','Google Chrome','Spotify','Microsoft Word','Microsoft Excel','Steam','Discord','Microsoft Edge','File Explorer','Paint','Settings'],interpret:interpretRequest};
function score(rows){
  const table={};
  for(const row of rows){row.understood=row.status==='ready'&&action(fixMisheard(row.heard,HERE_APPS))===action(fixMisheard(row.said,HERE_APPS));
    const cell=(table[row.accent]??={})[row.window]??={understood:0,of:0};cell.of++;if(row.understood)cell.understood++;}
  return table;
}
if(require.main===module){
  const rows=JSON.parse(fs.readFileSync(process.argv[2],'utf8')),table=score(rows),ways=[...new Set(rows.map(r=>r.window))],total=w=>rows.filter(r=>r.window===w&&r.understood).length+'/'+rows.filter(r=>r.window===w).length;
  const lines=['| Voice | '+ways.join(' | ')+' |','|---|'+ways.map(()=>'---|').join(''),...Object.entries(table).map(([a,c])=>`| ${a} | ${ways.map(w=>c[w].understood+'/'+c[w].of).join(' | ')} |`),`| **All** | ${ways.map(w=>'**'+total(w)+'**').join(' | ')} |`];
  console.log(lines.join('\n'));
  for(const r of rows)if(!r.understood)console.log(`${r.window.padEnd(8)}${r.accent.padEnd(24)}${String(r.logprob).padEnd(7)}${r.said}  ->  ${r.heard} (${r.status})`);
  const right=rows.filter(r=>r.understood&&r.window==='early').map(r=>r.logprob).sort((a,b)=>a-b);
  console.log('Confidence of understood requests, lowest first: '+right.slice(0,15).join(' '));
  if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,lines.join('\n')+'\n');
}
module.exports={score};
