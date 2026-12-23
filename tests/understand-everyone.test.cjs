const test=require('node:test'),assert=require('node:assert/strict');
const {fixMisheard,spell}=require('../src/core/misheard.cjs');
const {alike,closest}=require('../src/core/sounds-like.cjs');
const {otherWords}=require('../src/core/other-words.cjs');
const {learnRepeat,remember,myWay,cleanMyVoice,myVoiceMessage,LIMIT}=require('../src/core/my-voice.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
// One clock for the whole file: an alarm counts the seconds until its time, so two readings could differ by one.
// Midday: before dawn “tomorrow at nine” rightly asks which morning is meant, and these tests are about other things.
test.mock.timers.enable({apis:['Date'],now:new Date(2026,11,2,12,0,0).getTime()});
const now=Date.now(),act=t=>{const {original,...i}=interpretRequest(fixMisheard(t),{now});return JSON.stringify(i,(k,v)=>typeof v==='number'&&v>1e11?Math.round(v/60000):typeof v==='string'?v.toLowerCase().replace(/[.,]+$/,''):v);};
const same=(meant,ways)=>{for(const way of ways)assert.equal(act(way),act(meant),way);};

test('however MrBeast is written down, it is the same show',()=>{
  same("Search YouTube and open MrBeast's show",["Search YouTube and open Mr. Beast's show","Search YouTube and open mister Beast's show","search you tube and open Mister Beast's show","Search YouTube and open M R Beast's show","Search U Tube and open Mr Beast's show","Third YouTube and open mister Beast's show","Search your tube and open MrBeast's show"]);
  assert.equal(spell('mister Smith'),'Mr. Smith');
});
test('one spelling for things a recogniser writes several ways',()=>{
  same('Turn the volume down to 30 percent',['Turn the volume down to thirty per cent.','turned the volume down to 30 per cent','Burn the volume down to 30%.']);
  // Heard as "to morrow", this reminder used to be set for today.
  same('Remind me to call the dentist tomorrow at nine',['Remind me to call the dentist to morrow at nine.','Mind me to call the dentist tomorrow at nine','of mind me to call the dentist tomorrow at 9']);
  same('Open Wi-Fi settings',['open why fi settings','open wi fi settings','open wee fee settings']);
  same('Take a screenshot',['take a screen shot','take a screen shut','a screenshot']);
});
test('app names are matched by how they sound',()=>{
  same('Open Notepad',['open no pad','open not pad','open note bad','open notepud','Upen note pad']);
  same('Open Spotify and play Coldplay',['open spot if I and play Coldplay','open Sparta Fi and play Coldplay','open spotty fi and play Coldplay']);
  same('Close Chrome',['close crome','clothes Chrome','lose chrome']);
  same('Maximize Notepad',['Axmize notepad','maximise note pad','Aximize Notepad']);
});
test('an app this PC really has is never mistaken for another',()=>{
  assert.equal(fixMisheard('open notepud',{installed:['Notepud Pro']}),'open notepud');
  assert.equal(fixMisheard('Open Krita.'),'Open Krita.');assert.equal(fixMisheard('Open Blender.'),'Open Blender.');assert.equal(fixMisheard('Open Shopify.'),'Open Shopify.');
  assert.match(fixMisheard('open cricket ar',{installed:['Cricut Art','Krita']}),/cric/i);
});
test('a wrong first word is repaired when the rest says it all',()=>{
  same('Set a timer for ten minutes',['at a timer for ten minutes','That a timer for 10 minutes.','Better timer for ten minutes','Set a time of 10 minutes','Then a timer for ten minutes']);
  same('Set a timer for ten minutes, no, make it fifteen',['That a timer for 10 minutes, no, make it 15','Set a timer for ten minutes now make it fifteen']);
  same('Mute the sound',['You the sound.','ute the sound','Neat the sound','Yeet the sound']);
  same('What time is it',['time is it?','wot time is it']);
  same('Search for flights to Rome',['Such for flights to Rome','sirch for flights to Rome']);
});
test('ordinary sentences and risky requests are never bent into a command',()=>{
  for(const said of ['Who is the best?','How is the volume calculated?','I love the music.',"How's the music?",'Hear the sound of rain','Never mute the sound of birds','Is there a timer for ten minutes in the oven?','You are the best','Cancel the timer for ten minutes','What is a notepad?','Was the music good?','Delete my files','shut town the computer','Wait for me','Tell me a story about Rome','Write to mister Smith']){
    const before=interpretRequest(spell(said).trim(),{now}).type,after=interpretRequest(fixMisheard(said),{now}).type;assert.equal(after,before,said+' → '+fixMisheard(said));}
  for(const said of ['delete no pad','sent an email to Anna','shot down the computer'])assert.ok(!['power','send','files'].includes(interpretRequest(fixMisheard(said),{now}).type)||interpretRequest(said,{now}).type===interpretRequest(fixMisheard(said),{now}).type,said);
});
test('the ear is tolerant of accents and strict about different names',()=>{
  for(const [a,b] of [['wideo','video'],['de browser','the browser'],['pike','bike'],['sirch','search'],['spotti phi','spotify']])assert.ok(alike(a,b)>=0.72,a);
  for(const [a,b] of [['steam','slack'],['excel','edge'],['krita','chrome'],['butterfly','spotify']])assert.ok(alike(a,b)<0.6,a);
  assert.equal(closest('zzz',['spotify','chrome']),null);assert.equal(alike('',''),0);
});
test('the same request in other people’s words',()=>{
  same('Close Chrome',['shut Chrome','shut down Chrome','kill Chrome']);
  same('Open Notepad',['gimme Notepad','fire up Notepad','open Notepad mate']);
  same('Maximize Notepad',['make Notepad full screen','make Notepad bigger']);
  same('Remind me to call Anna tomorrow at nine',['tomorrow at nine remind me to call Anna','Tomorrow at nine, remind me to call Anna']);
  same('Mute the sound',['mute it','silence the computer'.replace('the','my')]);
  same('What time is it',['got the time?','have you got the time']);
  same('Set a timer for ten minutes',['set the timer to ten minutes']);
  for(const said of ['end the war','give me a reason','get me out of here','search engines are great and google is one'])assert.notEqual(interpretRequest(said,{now}).type,'window',said);
  assert.equal(otherWords('Open Notepad'),null);
});
test('Talby learns how you say something when you say it again',()=>{
  const interpret=t=>interpretRequest(t,{now}),last={text:'open sport of eye',at:1000,failed:true};
  const pair=learnRepeat(last,'Open Spotify.',{interpret,now:9000});
  assert.deepEqual(pair,{heard:'open sport of eye',meant:'Open Spotify',at:9000});
  const list=remember([],pair);assert.equal(myWay('Open sport of eye!',list,interpret),'Open Spotify');
  assert.equal(myWay('open sport',list,interpret),null);
  assert.match(myVoiceMessage(list),/“open sport of eye” means “Open Spotify”/);assert.match(myVoiceMessage([]),/say it again/);
});
test('it learns only from a real repeat, and only harmless things',()=>{
  const interpret=t=>interpretRequest(t,{now}),at=1000;
  assert.equal(learnRepeat({text:'open sport of eye',at,failed:true},'Open Spotify',{interpret,now:at+60000}),null,'too long ago');
  assert.equal(learnRepeat({text:'tell me about whales',at},'Open Spotify',{interpret,now:2000}),null,'nothing alike');
  assert.equal(learnRepeat({text:'is spotify open?',at},'Open Spotify',{interpret,now:2000}),null,'a question');
  assert.equal(learnRepeat({text:'open Chrome',at},'Open Crone',{interpret,now:2000}),null,'the first one worked');
  assert.equal(learnRepeat({text:'shoot down the pea see',at},'Shut down the PC',{interpret,now:2000}),null,'never power');
  assert.equal(learnRepeat(null,'Open Spotify',{interpret}),null);
  // Even a pair written into the settings by hand cannot turn words into something risky.
  assert.equal(myWay('hello there',[{heard:'hello there',meant:'Shut down the PC'}],interpret),null);
  assert.equal(cleanMyVoice(Array.from({length:200},(_,i)=>({heard:'word '+i,meant:'Open Spotify'}))).length,LIMIT);
  assert.deepEqual(cleanMyVoice([{heard:'<b>',meant:''},null,{heard:'open spotify',meant:'Open Spotify'}]),[]);
});
test('times written without a colon are still times',()=>{
  same('Set an alarm for 7:30',['Set an alarm for 730.','set an alarm for 7.30','Get an alarm for 7-30']);
  same('Remind me to call Anna at 10:15',['Remind me to call Anna at 1015','remind me to call Anna at 10 15']);
  for(const [said,kept] of [['Remind me to order chairs for 730 people','730 people'],['Remind me to pay 730 euros','730 euros'],['Search for 730 days','730 days'],['remind me to stretch for 45 minutes','45 minutes'],['Remind me to call at 18005551234','18005551234']])assert.ok(spell(said).includes(kept),said);
});
test('an app name says enough when the word before it was lost',()=>{
  same('Close Spotify',['Flow Spotify','Blow Spotify.','low Spotify','clothes Spotify']);
  same('Minimize Chrome',['In a mice Chrome','in a mice crome']);
  same('Next song',['x-som','ext song','X-Sum']);
  same('Unmute the sound',['and mute the sound','Immute the sound'.replace('Immute','im mute')]);
  same('Remind me to water the plants in twenty minutes',['The mind need to water the plants in 20 minutes','the mine need to water the plants in twenty minutes']);
  for(const said of ['Hello Spotify','Twelve Spotify','I love Chrome','Is Chrome fast?','Those songs','next summer','Blow up the balloons'])assert.equal(interpretRequest(fixMisheard(said),{now}).type,interpretRequest(said,{now}).type,said);
});
test('said as a wish, still a request',()=>{
  same('turn the volume down',["it's too loud",'too loud']);same('turn the volume up',["I can't hear it",'speak up','talk louder']);same('check the sound',["I can't hear anything",'no sound','the sound is not working']);
  same('turn the brightness down',['the screen is too bright','dim the screen a little']);same('set the volume to 50%',['half volume']);
  same('set a timer for five minutes',['give me five minutes','countdown from five minutes','let me know when five minutes are up','set a pasta timer for five minutes','ping me in five minutes']);
  same('remind me in half an hour to call mum',['nudge me in half an hour to call mum']);same('remind me to call dad at five',["don't let me forget to call dad at five"]);
  same('pause',['pause that','pause it']);same('next song',['skip this','next one']);same('open Notepad',['run notepad','can you get notepad going']);
  same('play MrBeast on youtube',['watch MrBeast on YouTube']);
  for(const said of ['give me a minute','run a marathon with me','tell me when the war ended','time flies','close it','stop that'])assert.ok(!['timer','app','window','search'].includes(interpretRequest(said,{now}).type),said);
});
test('small slips of the pen around a name',()=>{
  same("Search YouTube and open MrBeast's show",["Search YouTube and OpenMrBeast's show"]);same('Open Spotify and play Coldplay',['Open, Spotify, and play Coldplay.']);
  same('Pause the music',['Host the music.','Ask the music.']);same('Close Chrome and open the calculator',['Close Crone and open the calculator.']);same('Take a screenshot',['Take the screenshot.']);
});
test('a bare number is minutes, unless it could be hours',()=>{
  same('Set a timer for 10 minutes',['set a timer for 10','timer for ten']);
  same('Remind me in 10 minutes to check the oven',['remind me in 10 to check the oven']);
  same('Set an alarm in 20 minutes',['wake me in 20']);same('add 5 minutes to the timer',['add 5 to the timer','add 5 more to my timer']);
  for(const said of ['set a timer for 2','set a timer for ten people','add 5 to 10'])assert.notEqual(interpretRequest(fixMisheard(said),{now}).type,'timer',said);
  same('close this window',['close this']);same('empty the recycle bin',['empty the bin','clean out the trash']);
});
test('a name that runs into the next word is still that name',()=>{
  same("Search YouTube and open MrBeast's show",['Search YouTube and open MrBeastsChe','Search YouTube and open MrBeasts show.','Search YouTube and open Mr. Beastshow','Search YouTube and open mister Beast show','Search you to then open Mr. Beast\u2019s show.','Searchy Tooth and Open MrBeast show.']);
  for(const said of ['Search YouTube for MrBeast burger','Play the new MrBeast video'])assert.match(fixMisheard(said),new RegExp(said.split(' ').pop(),'i'),said);
  assert.notEqual(interpretRequest(fixMisheard('watch for new videos on YouTube'),{now}).type,'site-then');
});
test('a city that came back as an everyday word is still that city',()=>{
  same('Search for flights to Rome',['Search for flights to roam.','Search for flights to roll.','Search for flights to home.','Search for flights to roll them.']);
  same('Search for flights to Paris',['search for flights to pairs']);same('Search for hotels in Barcelona',['search for hotels in bar salona']);
  assert.equal(fixMisheard('search for flights from London to roam tomorrow'),'search for flights from London to Rome tomorrow');
  // A capital letter means the recogniser knew the place; everyday words keep their meaning.
  for(const said of ['Search for flights to Nome.','Search for restaurants in town','What time is it at home','Search for hotels in my area','Search for flights to the moon','Search for apartments in nice areas'])assert.equal(fixMisheard(said),said);
});
test('more of what recognisers really wrote for short requests',()=>{
  same('Open Notepad',['Open Note, but...','or the notepad.','Up a notepad.']);same('Maximize Notepad',['MaximizeNope add.','Maximize nupel']);
  same('Set a timer for ten minutes, no, make it fifteen.',['Is that a timer for 10 minutes? No, make it 15.','Let it timer for 10 minutes. Now make it 15.']);
  same('Remind me to call the dentist tomorrow at nine',['Mining me to call the dentist tomorrow at 9.','Remind me to call the dentist immoral at 9.']);
  same('Pause the music',['cost the music']);same('Mute the sound',["You've the sound.",'Upe a sound.']);same('Close Chrome and open the calculator',['Close crawl and open the calculator.']);
  same('Open Spotify and play Coldplay',['Open, Spotify and play cold rail.','Open Spotify and play cool play.']);
  for(const said of ['Remind me to buy a tomato','Open my notes','How much does the music cost?','Open Crown Casino website'])assert.equal(fixMisheard(said),said);
});
