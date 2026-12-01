'use strict';
// Offline variant: the portable exe with the standard speech model inside (about 0.5 GB larger),
// for PCs that set Talby up without internet. The normal builds download the model on first use,
// with a progress message, from a pinned revision checked against its SHA-256.
const base=require('./package.json').build;
module.exports={...base,
  extraResources:[...base.extraResources,{from:'.voice-model',to:'audio-model'}],
  portable:{...base.portable,artifactName:'Talby-${version}-Windows-offline.exe'}};
