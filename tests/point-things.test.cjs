'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs'),{findThing,actionFor}=require('../src/core/point-things.cjs'),{wordIn,wordsAt}=require('../src/core/point-words.cjs');
const op=t=>interpretRequest(t,{messages:[]}).op;
const text='Call +30 210 123 4567 or 0800-555-111, write to anna.k@example.co.uk, see www.example.com/menu. Lunch is €12.50 on 2026-12-22.';
const at=w=>text.indexOf(w)+2;
test('pointing words choose what to do (CAT-A609)',()=>{
  for(const [t,want] of [['Call this number.','call'],['Text this number','text'],['WhatsApp this number','whatsapp'],['Message this number on WhatsApp','whatsapp'],['Email this address','mail'],['Email this paragraph','mail-text'],['Send that sentence by email','mail-text'],['Open this link','open'],['Go to this website','open'],['Show me this address on the map','map'],['Where is this place?','map'],['Directions to this address','route'],['Copy this phone number','copy-thing'],['How do you pronounce this word?','say']])assert.equal(op(t),want,t);
  // Said about somebody or something else, these stay what they were.
  for(const t of ['Call Anna','Email Anna that I’m late','Open YouTube','Copy this link','Directions to the airport','Copy this','Call this meeting off'])assert.notEqual(interpretRequest(t,{messages:[]}).topic,'point-words',t);
});
test('the thing is the one under the mouse, never a guess between two',()=>{
  assert.equal(findThing(text,at('+30'),'phone').text,'+30 210 123 4567');assert.equal(findThing(text,at('0800'),'phone').text,'0800-555-111');
  assert.equal(findThing(text,0,'phone'),null,'two numbers and the mouse on neither');
  assert.equal(findThing(text,0,'email').text,'anna.k@example.co.uk','the only one there');
  assert.equal(findThing(text,0,'link').text,'www.example.com/menu','without the full stop, and not the email’s own domain');
  assert.equal(findThing(text,0,'price').text,'€12.50');
  for(const no of ['on 2026-12-22 at noon','22/12/2026','1,234,567 people','2019-2024','version 1.2.3'])assert.equal(findThing(no,-1,'phone'),null,no);
  for(const no of ['end.Next one','file.txt','anna@example.com'])assert.equal(findThing(no,-1,'link'),null,no);
  assert.equal(findThing('Order 48213 shipped',-1,'number').text,'48213');
});
test('your own app opens with it filled in, and says so when it was read from a picture',()=>{
  const call=actionFor({op:'call'},{text,at:at('+30'),exact:true});
  assert.equal(call.open.url,'tel:+302101234567');assert.match(call.message,/Start the call there\.$/);assert.match(call.fallback,/copied \+30 210 123 4567/);
  assert.match(actionFor({op:'call'},{text,at:at('+30')}).message,/check it first/);
  assert.equal(actionFor({op:'text'},{text,at:at('0800'),exact:true}).open.url,'sms:0800555111');
  assert.equal(actionFor({op:'whatsapp'},{text,at:at('+30'),exact:true}).open.url,'https://wa.me/302101234567');
  assert.ok(!actionFor({op:'whatsapp'},{text,at:at('0800'),exact:true}).open,'no country code: never guessed');
  assert.equal(actionFor({op:'mail'},{text,exact:true}).open.url,'mailto:anna.k@example.co.uk');
  const mail=actionFor({op:'mail-text',unit:'paragraph'},{text:'We moved & grew. See you?\nBring 50% off.',exact:true}).open.url;
  assert.equal(mail,'mailto:?subject=We%20moved%20%26%20grew&body=We%20moved%20%26%20grew.%20See%20you%3F%0D%0ABring%2050%25%20off.');
  assert.match(actionFor({op:'mail-text',unit:'selection'},{text:'1. Apple\n2. Pear',exact:true}).open.url,/subject=1\.%20Apple&body=1\.%20Apple%0D%0A2\.%20Pear$/);
  assert.equal(actionFor({op:'copy-thing',thing:'price'},{text,exact:true}).copy,'€12.50');
  assert.deepEqual(actionFor({op:'map'},{text:'Address: 5 Hill St, Athens',exact:true}).request,{type:'search',query:'5 Hill St, Athens',site:'maps'});
  assert.match(actionFor({op:'call'},{text:'Nothing here'}).message,/don’t see a phone number/);
});
test('a web address opens only from the app’s own text; one read from a picture is searched for',()=>{
  assert.equal(actionFor({op:'open'},{text,exact:true}).open.url,'https://www.example.com/menu');
  assert.deepEqual(actionFor({op:'open'},{text}).request,{type:'search',query:'www.example.com/menu'});
  assert.ok(!actionFor({op:'open'},{text:'http://192.168.0.1/admin',exact:true}).open);
  assert.ok(!actionFor({op:'open'},{text:'https://me:secret@example.com/',exact:true}).open);
  assert.equal(actionFor({op:'open'},{text:'Read more'}).press,true,'a link by name is clicked instead');
});
test('“what can I do with this?” offers what fits the thing under the mouse, and only sentences that work (CAT-A610)',()=>{
  for(const t of ['What can I do with this?','What can I say here'])assert.equal(op(t),'offer',t);
  assert.notEqual(op('What can I do this weekend?'),'offer');
  const say=(t,at=-1)=>actionFor({op:'offer'},{text:t,at}).message;
  assert.match(say(text,at('+30')),/phone number, \+30 210 123 4567\. Say “call this number”/);assert.match(say(text,at('anna')),/email address/);assert.match(say(text,at('www')),/web address/);assert.match(say(text,at('€')),/price/);
  assert.match(say(text,at('Lunch')),/copy this sentence/,'the words are plain there, whatever stands further along');
  assert.match(say('12 Hill Street, Athens'),/on the map/);assert.match(say('Heading'),/copy this line/);assert.match(say('---'),/Point at some words/);
  const all=[say(text,at('+30')),say(text,at('anna')),say(text,at('www')),say(text,at('€')),say(text,at('Lunch')),say('12 Hill Street, Athens'),say('Heading')].join(' ');
  for(const [,phrase] of all.matchAll(/“([^”]+)”/g)){const i=interpretRequest(phrase,{messages:[]});assert.ok(['help','click'].includes(i.type)&&i.topic!=='note',phrase+' '+JSON.stringify(i));}
});
test('the place of the mouse in the words is kept, by eye and from the app',()=>{
  assert.equal(wordIn('See “Umbrella,” now',6),'Umbrella');assert.equal(wordIn('a   b',2),null);
  const words='Call Ana at 5'.split(' ').map((t,i)=>({text:t,x:i*50,y:10,width:40,height:12})),hit=wordsAt([{words}],{x:110,y:15},'line');
  assert.equal(hit.text.slice(hit.at),'at 5');
});
