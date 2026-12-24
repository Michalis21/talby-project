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
test('a question after one fact is answered with the sentence that states it (CAT-A467)',async()=>{
  const page=(title,extract)=>async(url)=>({ok:true,status:200,headers:{get:()=>null},json:async()=>String(url).includes('list=search')?{query:{search:[{pageid:1}]}}:{query:{pages:[{pageid:1,title,extract,fullurl:'https://en.wikipedia.org/wiki/X'}]}}});
  const tower='The Eiffel Tower is a lattice tower in Paris. It is named after Gustave Eiffel. The tower is 330 metres (1,083 ft) tall. Millions visit it.';
  for(const [ask,topic] of [['how tall is the Eiffel Tower?','Eiffel Tower'],['what is the height of the Eiffel Tower','Eiffel Tower'],['who painted the Mona Lisa','Mona Lisa'],['how many people live in Athens','Athens'],['what’s the capital of France'.replace('’',"'"),'France']])assert.equal(topicOf(ask),topic);
  assert.equal(await lookItUp('Eiffel Tower',{ask:'how tall is the Eiffel Tower',fetch:page('Eiffel Tower',tower)}),'“The tower is 330 metres (1,083 ft) tall.”\n\nQuoted from Wikipedia: [Eiffel Tower](https://en.wikipedia.org/wiki/X)');
  // No sentence states it: no answer rather than a guess.
  assert.equal(await lookItUp('Eiffel Tower',{ask:'how long is the Eiffel Tower',fetch:page('Eiffel Tower',tower)}),null);
  assert.match(await lookItUp('Mona Lisa',{ask:'who painted the Mona Lisa',fetch:page('Mona Lisa','The Mona Lisa is a portrait. It was painted by Leonardo da Vinci.')}),/^“It was painted by Leonardo da Vinci\.”/);
  assert.match(await lookItUp('France',{ask:'what is the capital of France',fetch:page('France','France is a country. Its capital and largest city is Paris.')}),/capital and largest city is Paris/);
  assert.equal(topicOf('how tall is my brother'),'');
});
