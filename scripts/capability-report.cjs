'use strict';
require('./link-guard.cjs').assertPackageClean(); // refuse to run if a link points outside the Talby folder
// Writes capabilities/CAPABILITIES.md from capabilities/registry.json.
const fs=require('node:fs'),path=require('node:path');
const file=path.join(__dirname,'../capabilities/registry.json'),r=JSON.parse(fs.readFileSync(file,'utf8'));
const count=s=>r.actions.filter(a=>a.status===s).length;
const lines=['# Talby capability registry','',`Generated from \`registry.json\` (updated ${r.updated}). ${r.actions.length} actions.`,'',
  '| Status | Count |','|---|---|',...r.statuses.map(s=>`| ${s} | ${count(s)} |`),'',
  ...Object.entries(r.definitions).map(([k,v])=>`- **${k}**: ${v}`),''];
for(const cat of [...new Set(r.actions.map(a=>a.category))]){
  lines.push(`## ${cat}`,'','| # | Action | Level | Status | Example | Notes |','|---|---|---|---|---|---|');
  for(const a of r.actions.filter(a=>a.category===cat))lines.push(`| ${a.id} | ${a.name} | ${a.difficulty} | ${a.status} | ${[...a.examples.en,...(a.examples.el||[])].join(' / ').replace(/\|/g,'\\|')} | ${(a.limitations||'').replace(/\|/g,'\\|')}${a.evidence.length?' Evidence: '+a.evidence.join(', '):''} |`);
  lines.push('');
}
fs.writeFileSync(path.join(__dirname,'../capabilities/CAPABILITIES.md'),lines.join('\n'));
console.log(r.statuses.map(s=>s+': '+count(s)).join(', '));
