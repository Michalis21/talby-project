const test=require('node:test'),assert=require('node:assert/strict');
const {famousName}=require('../src/core/famous-names.cjs'),{fixMisheard}=require('../src/core/misheard.cjs');

test('names people ask to play are heard the way they sound',()=>{
  // The first ones are what the speech model really wrote for "Coldplay" in 15 accents.
  for(const heard of ['coldly','cold day','Goldly','Coldway','Cool Play','Code Lay','Old Lay','cold play'])assert.equal(famousName('Open Spotify and play '+heard+'.'),'Open Spotify and play Coldplay.');
  for(const [heard,name] of [['tailor swift','Taylor Swift'],['add sheeran','Ed Sheeran'],['Billy eyelash','Billie Eilish'],['M&M','Eminem'],['the weekend','The Weeknd'],['the beetles','The Beatles'],['dual leaper','Dua Lipa'],['post my loan','Post Malone']])
    assert.equal(famousName('Play '+heard+' on Spotify'),'Play '+name+' on Spotify');
  assert.equal(fixMisheard('Play coldly.'),'Play Coldplay.');
});

test('songs, shows and ordinary words stay as they were said',()=>{
  for(const title of ['Yellow','Hello','Halo','Imagine','Cold Water','Cold as Ice','Goldfinger','Dreams','Black Parade','Bad Habits','Material Girl','Stranger Things','Peppa Pig','white noise','rain sounds','chess','Africa','Oasis','Abba','Queen','some music','the next song','my playlist','something by Adele','it again'])
    assert.equal(famousName('Play '+title),'Play '+title);
  for(const text of ['It was a cold day at the office','Remind me to buy tickets for Coldplay','Search for cold play','Put the volume to ten',''])assert.equal(famousName(text),text);
});
