'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
require('./seal-browser-resources.cjs');
const root=path.resolve(__dirname,'..'),manifest=require('../src/desktop-host-manifest.json'),expected=['native-host/TalbyDesktopHost.cs','native-host/TalbyDesktopHost.exe','native-host/app.manifest'];
if(manifest.protocol!==1||manifest.platform!=='windows-x64'||manifest.files?.length!==expected.length||expected.some(name=>!manifest.files.some(entry=>entry.path===name)))throw new Error('Invalid desktop resource manifest.');
for(const entry of manifest.files){const file=path.join(root,'desktop',entry.path),stat=fs.lstatSync(file),bytes=fs.readFileSync(file);if(!stat.isFile()||stat.isSymbolicLink()||bytes.length!==entry.bytes||crypto.createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw new Error('Rebuild the Windows desktop host before packaging changed native resources.');}
console.log(JSON.stringify({desktopFiles:manifest.files.length,protocol:manifest.protocol}));
