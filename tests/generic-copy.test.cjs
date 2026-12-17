'use strict';
// Release rule (authentic Talby plan, 9 Dec): no sentence a person sees may be one another app could
// show unchanged. This sweep fails on stock assistant phrases anywhere in the UI, the main process's
// replies or the core copy. Code comments are skipped; vendored code is not Talby's copy.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const BANNED=[
  /type your message/i,/what would make today/i,/how can i (?:help|assist)/i,/ask me anything/i,/i['’]?m here to help/i,
  /let['’]?s get started/i,/\bunlock (?:your|the power)/i,/supercharge/i,/\bseamless(?:ly)?\b/i,/\beffortless(?:ly)?\b/i,
  /ai[- ]powered/i,/powered by ai/i,/game[- ]?changer/i,/\boops\b/i,/something went wrong/i,/great question/i,
  /happy to help/i,/feel free to/i,/real connections/i,/your (?:personal )?ai (?:assistant|companion)/i,/at your fingertips/i,
  /next[- ]level/i,/\brevolutioni[sz]e\b/i,/like magic/i,/✨|🚀/u
];
function files(dir,ext){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(d=>d.isDirectory()?(d.name==='vendor'?[]:files(path.join(dir,d.name),ext)):ext.test(d.name)?[path.join(dir,d.name)]:[]);}
const stripComments=text=>text.replace(/\/\*[\s\S]*?\*\//g,'').replace(/(^|[^:'"`\\])\/\/[^\n]*/g,'$1').replace(/<!--[\s\S]*?-->/g,'');
test('no stock assistant phrases in anything Talby shows',()=>{
  const targets=[...files(path.join(root,'src/ui'),/\.(?:js|html)$/),...files(path.join(root,'src/core'),/\.cjs$/),path.join(root,'src/main.cjs')];
  const hits=[];
  // Words people say to Talby ("oops, undo that") are recognised, not shown: the undo pattern may contain them.
  const allowed=new Set(['src/core/undo-journal.cjs: “oops”','src/core/transparency.cjs: “oops”']);
  for(const file of targets){const text=stripComments(fs.readFileSync(file,'utf8'));for(const re of BANNED){const m=text.match(re);const hit=`${path.relative(root,file).split(path.sep).join("/")}: “${m?.[0]}”`;if(m&&!allowed.has(hit))hits.push(hit);}}
  assert.deepEqual(hits,[],'Generic copy found:\n'+hits.join('\n'));
});
test('the opening screen and message box take their words from personal-context, not stock lines',()=>{
  const app=fs.readFileSync(path.join(root,'src/ui/app.js'),'utf8');
  assert.doesNotMatch(app,/const openingLines=/);assert.match(app,/moments\.composerHint/);assert.match(app,/moments\.greeting/);
});
