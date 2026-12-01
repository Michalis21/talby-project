'use strict';
// Prints a native smoke report (smoke-report.json) as a readable list for CI logs and the job summary.
// Usage: node scripts/smoke-summary.cjs <path to smoke-report.json>
const fs=require('node:fs');
const file=process.argv[2];
if(!file||!fs.existsSync(file)){console.log('No smoke report was written.');process.exit(1);}
const report=JSON.parse(fs.readFileSync(file,'utf8'));
const checks=report.checks||[],failed=checks.filter(c=>!c.passed),errors=report.errors||[];
const lines=[`## Native smoke: ${failed.length||errors.length?'FAIL':'PASS'}`,'',`Version ${report.version||'?'} · ${checks.length-failed.length}/${checks.length} checks passed · ${errors.length} errors`,''];
for(const c of checks)lines.push(`- ${c.passed?'✅':'❌'} ${c.name}${Number.isFinite(c.elapsedMs)?` (${c.elapsedMs} ms)`:''}`);
if(errors.length)lines.push('','### Errors',...errors.map(e=>'- '+String(e).slice(0,500)));
const text=lines.join('\n');
console.log(text);
if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,text+'\n');
process.exitCode=failed.length||errors.length?1:0;
