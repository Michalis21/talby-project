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

test('the name is repaired wherever it sits in the request',()=>{
  for(const [said,meant] of [['Can you open disgord for me.','Can you open Discord for me.'],['Um, open disgord.','Um, open Discord.'],['Open disgord and obsidion.','Open Discord and Obsidian.'],
    ['Could you close blander please.','Could you close Blender please.'],['Is disgord open?','Is Discord open.']])
    assert.equal(fixMisheard(said,{installed:INSTALLED}),meant);
});

test('the second half of a request is only read as a name after an opening word',()=>{
  for(const said of ['Open Discord and type hello.','Turn the lights down.','Put the code on the left.','Is the game running?'])
    assert.equal(fixMisheard(said,{installed:INSTALLED}),said);
});

test('an app volume and the PC volume are understood however they are worded',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs'),read=t=>{const a=interpretRequest(t,{messages:[]});return a.app?a.app+' '+a.control:a.control;};
  for(const [said,meant] of [['Turn the Discord volume down','discord app-volume'],['Turn disgord volume down','discord app-volume'],['Turn down the Discord volume','discord app-volume'],['Turn Spotify volume up','spotify app-volume'],
    ['Turn my computer volume up','volume-up'],['Turn down the system volume','volume-down'],['Lower the master volume','volume-down'],['Turn the music volume down','volume-down'],['Set the system volume to 30%','volume-set']])
    assert.equal(read(said),meant,said);
});

test('everyday wordings for louder, quieter and dimmer need no AI',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs'),read=t=>{const a=interpretRequest(t,{messages:[]});return [a.control,a.step??a.level].filter(v=>v!==undefined).join(' ');};
  for(const [said,meant] of [['Make it a bit louder','volume-up 5'],['Make the music a little quieter','volume-down 5'],['Can you lower the sound a little','volume-down 5'],['Put the volume on 40','volume-set 40'],['Make my screen less bright','brightness-down']])
    assert.equal(read(said),meant,said);
});

test('a misheard reminder is still understood in the small hours',t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date(2026,11,23,3,0).getTime()});
  assert.match(fixMisheard('Mind me to call the dentist tomorrow at nine.',{installed:[]}),/^Remind me to call the dentist tomorrow at nine/i);
});

test('a reminder for “tomorrow” with no time is set at any hour, and says when',t=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs');
  t.mock.timers.enable({apis:['Date']});
  for(let hour=0;hour<24;hour++){t.mock.timers.setTime(new Date(2026,11,23,hour,27).getTime());
    for(const said of ['Remind me about this tomorrow','Remind me to call Alex tomorrow']){const got=interpretRequest(said,{messages:[]});assert.equal(got.type,'timer',hour+' '+said);assert.match(got.label,/09:00\)$/);}}
});

test('“that’s not what I said” shows what was heard and how to fix it',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs'),{wrongMessage}=require('../src/core/voice-heard.cjs');
  for(const said of ['That is not what I said.',"That's not what I meant",'You heard me wrong','You misheard me','I didn’t say that'])assert.equal(interpretRequest(said,{messages:[]}).topic,'voice-wrong',said);
  const chats=[{id:'c',messages:[{role:'user',source:'voice',text:'Open the blinds',time:1},{role:'user',source:'voice',text:'You heard me wrong',time:2}]}];
  assert.match(wrongMessage(chats,'You heard me wrong'),/I heard: “Open the blinds”\./);
  assert.match(wrongMessage([],'You heard me wrong'),/Say it once more\.$/);
});
