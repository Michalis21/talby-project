const test=require('node:test'),assert=require('node:assert/strict');
const {topicOf,about,lookItUp}=require('../src/core/look-it-up.cjs');
test('only plain, impersonal what and who questions are looked up (CAT-A466)',()=>{
  assert.equal(topicOf('What is photosynthesis?'),'photosynthesis');
  assert.equal(topicOf("who's Ada Lovelace"),'Ada Lovelace');
  assert.equal(topicOf('tell me about the Eiffel Tower'),'Eiffel Tower');
  assert.equal(topicOf('where is the Eiffel Tower?'),'Eiffel Tower');
  assert.equal(topicOf('when was Ada Lovelace born'),'Ada Lovelace');
  assert.equal(topicOf('when was Rome founded?'),'Rome');
  for(const no of ['where is my file','when is the next holiday','what is my password','what is the time','what is the best laptop','what is 2 + 2','who are you','write me a poem','what is the difference between tea and coffee'])assert.equal(topicOf(no),'',no);
});
test('an article is used only when it is clearly about the question',async()=>{
  assert.equal(about('eiffel tower','Eiffel Tower'),true);
  assert.equal(about('mercury','Mercury poisoning'),false);
  assert.equal(about('volcanoes','Volcano'),true);
  assert.equal(about('galaxies','Galaxy'),true);
  const page=(title,extract)=>async(url)=>({ok:true,status:200,headers:{get:()=>null},json:async()=>String(url).includes('list=search')?{query:{search:[{pageid:1}]}}:{query:{pages:[{pageid:1,title,extract,fullurl:'https://en.wikipedia.org/wiki/X'}]}},text:async()=>''});
  const fetch=page('Ada Lovelace','Augusta Ada King was an English mathematician. She worked with C. Babbage. She died in 1852.');
  assert.equal(await lookItUp('Ada Lovelace',{fetch}),'Augusta Ada King was an English mathematician. She worked with C. Babbage.\n\nFrom Wikipedia: [Ada Lovelace](https://en.wikipedia.org/wiki/X)');
  assert.equal(await lookItUp('quantum gravity',{fetch}),null);
});
