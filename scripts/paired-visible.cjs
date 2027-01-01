'use strict';
// The Electron executable can load a CJS entry through its own bootstrap.
const {app}=require('electron');
const {trial}=require('./paired-desktop.cjs');
if(!process.argv.includes('--external'))throw Error('Use --external');
app.whenReady().then(()=>trial()).then(code=>app.exit(code)).catch(()=>app.exit(2));
