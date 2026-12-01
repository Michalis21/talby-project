'use strict';
// Adds Talby's "already running" handoff to electron-builder's portable NSIS
// template, before anything is unpacked. electron-builder applies nsis.include
// only to installer targets, never to portable, so the fixed template itself is
// patched. The patch is idempotent, refuses a template it does not recognise,
// and is re-applied on every build (a fresh npm install restores the original).
const fs=require('fs'),path=require('path');
const MARK='; talby-portable-handoff';
const ANCHOR_RE=/(Function \.onInit\r?\n[\s\S]*?!insertmacro check64BitAndSetRegView)(\r?\n)(FunctionEnd)/;
function templatePath(){return path.join(path.dirname(require.resolve('app-builder-lib/package.json')),'templates','nsis','portable.nsi');}
function includeFile(){return path.join(__dirname,'nsis','portable-handoff.nsh');}
function patchText(original,include){
  if(/[$"\r\n]/.test(include))throw new Error(`Talby cannot include an NSIS file from a path with $, quotes or line breaks: ${include}`);
  const eol=original.includes('\r\n')?'\r\n':'\n';
  let base=original;
  if(base.startsWith(MARK)){const end=base.indexOf(`${MARK} end`);if(end<0)throw new Error('The portable template has a broken Talby handoff header.');base=base.slice(base.indexOf('\n',end)+1).replace(/\r?\n  Call TalbyPortableHandoff(?=\r?\n)/,'');}
  const found=base.match(ANCHOR_RE);
  if(!found||base.match(new RegExp(ANCHOR_RE.source,'g')).length!==1)throw new Error('The electron-builder portable template changed. Talby will not patch an unknown template; review scripts/portable-handoff-template.cjs.');
  if(!/!include "common\.nsh"/.test(base)||!/ExecWait "\$INSTDIR\\\$\{APP_EXECUTABLE_FILENAME\} \$R0"/.test(base))throw new Error('The electron-builder portable template changed. Talby will not patch an unknown template.');
  const body=base.replace(ANCHOR_RE,(_,head,nl,tail)=>`${head}${nl}  Call TalbyPortableHandoff${nl}${tail}`);
  return `${MARK}${eol}!include "${include}"${eol}${MARK} end${eol}${body}`;
}
function apply({template=templatePath(),include=includeFile()}={}){
  if(!fs.existsSync(include))throw new Error(`Missing ${include}`);
  const before=fs.readFileSync(template,'utf8'),after=patchText(before,include);
  if(after!==before)fs.writeFileSync(template,after);
  return {template,changed:after!==before};
}
if(require.main===module){const r=apply();console.log(`Portable handoff ${r.changed?'added to':'already in'} ${r.template}`);}
module.exports={apply,patchText,templatePath,includeFile,MARK};
