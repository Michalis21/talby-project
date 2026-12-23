'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixMisheard}=require('../src/core/misheard.cjs');

const INSTALLED=['Adobe Photoshop 2025','Mozilla Firefox','Obsidian','Blender 4.2','GIMP 3.0','Discord','Steam','Roblox Player','Adobe Premiere Pro 2025','Ableton Live 12 Suite','PyCharm Community Edition 2024.3','Microsoft Word','Loom','Kodi'];

test('an installed app is found by the sound of the name people actually say',()=>{
  for(const [heard,app] of [['obsidion','Obsidian'],['blander','Blender'],['gimb','GIMP'],['disgord','Discord'],['stim','Steam'],['roblocks','Roblox'],['primier pro','Premiere Pro'],['able ton','Ableton'],['pie charm','PyCharm']])
    assert.equal(fixMisheard(`Open ${heard}.`,{installed:INSTALLED}),`Open ${app}.`);
});

test('ordinary things are not turned into apps',()=>{
  for(const said of ['Open the blinds.','Open the code.','Open room.','Close the door.','Open wolt.','Open the game.'])
    assert.equal(fixMisheard(said,{installed:INSTALLED}),said);
});
