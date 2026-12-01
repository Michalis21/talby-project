'use strict';
// Dictation never deletes the speaker's own words because a phrase looked like a command.
const test=require('node:test');
const assert=require('node:assert/strict');
const {cleanDictation}=require('../src/core/dictation.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const clean=(t,o)=>cleanDictation(t,o).text;

test('retraction phrases inside ordinary sentences stay text',()=>{
  for(const t of ['Please delete that file from the server','Forget that I said anything about it','I told him to forget that.','Can you delete that?','Please delete that.','Delete the last sentence of the contract'])
    assert.equal(clean(t),t,t);
  assert.equal(clean('scratch that idea, we go with plan B'),'Scratch that idea, we go with plan B');
  assert.equal(clean('Θέλω να σβήσε το αρχείο',{language:'el'}),'Θέλω να σβήσε το αρχείο');
});

test('real retractions still work, and a short fix after a comma replaces only the mistake',()=>{
  assert.equal(clean('I will be there at five. Scratch that. I will be there at six.'),'I will be there at six.');
  assert.equal(clean('The numbers look bad scratch that. The numbers look great.'),'The numbers look great.');
  assert.equal(clean('Hello there. Delete that.'),'');
  assert.equal(clean('I will be there at five, scratch that, six'),'I will be there at six');
  assert.equal(clean('I will be there at five, scratch that, at six pm.'),'I will be there at six pm.');
  assert.equal(clean('Buy milk, delete that, eggs. Then call mom.'),'Buy eggs. Then call mom.');
  assert.equal(clean('Call Anna, scratch that, I will email her instead and cc the whole team.'),'I will email her instead and cc the whole team.');
  assert.equal(clean('Θα έρθω στις πέντε. Σβήσε το. Στις έξι.',{language:'el'}),'Στις έξι.');
});

test('emphasis is not a correction, and ordinals inside phrases are not lists',()=>{
  assert.equal(clean('Thanks so much, I mean really'),'Thanks so much, I mean really');
  assert.equal(clean('Send it to Anna, sorry, to Maria'),'Send it to Maria');
  assert.equal(clean('The meeting is on Thursday, actually Friday'),'The meeting is on Friday');
  assert.equal(clean('It is the first time we try this. second, we need budget'),'It is the first time we try this. Second, we need budget');
  assert.equal(clean('at first it was hard, second it got easier'),'At first it was hard, second it got easier');
  assert.equal(clean('my goals are first finish the report second call Anna'),'My goals are:\n1. Finish the report\n2. Call Anna');
  assert.equal(clean('First, buy milk. Second, call mom.'),'1. Buy milk.\n2. Call mom.');
});

test('"open a new tab" opens a page in the default browser',()=>{
  for(const t of ['open a new tab','new tab','open another new tab','άνοιξε νέα καρτέλα'])
    assert.deepEqual(interpretRequest(t),{type:'website',target:'google',url:'https://www.google.com/'},t);
});

test('punctuation words used as nouns stay words; spoken marks still work',()=>{
  for(const t of ['The trial period ends on Friday','Our grace period is over','The cooling off period lasts two weeks','He had colon surgery last year','Her exclamation point made me laugh','My period started today','The free trial period'])
    assert.equal(clean(t),t,t);
  assert.equal(clean('It costs 5 dollars period'),'It costs 5 dollars.');
  assert.equal(clean('hello period how are you'),'Hello. How are you');
  assert.equal(clean('I agree period end of story'),'I agree. End of story');
  assert.equal(clean('wait colon here is the list'),'Wait: here is the list');
  assert.equal(clean('part one new paragraph part two'),'Part one\n\nPart two');
  assert.equal(clean('γεια σου κόμμα τι κάνεις ερωτηματικό',{language:'el'}),'Γεια σου, τι κάνεις;');
});

test('dictionary names survive split recognition and sentence capitals',()=>{
  const dictionary=['ChatGPT','GitHub','iPhone','eBay','R2D2','Talby'];
  const d=t=>cleanDictation(t,{dictionary}).text;
  assert.equal(d('ask chat g p t'),'Ask ChatGPT');
  assert.equal(d('push it to git hub'),'Push it to GitHub');
  assert.equal(d('i phone is great. iphone again'),'iPhone is great. iPhone again');
  assert.equal(d('ebay sells it'),'eBay sells it');
  assert.equal(d('r2 d2 is cute'),'R2D2 is cute');
  assert.equal(d('you can chat about it'),'You can chat about it');
  assert.equal(cleanDictation('apple is great',{dictionary:['apple']}).text,'Apple is great');
});

test('abbreviations, numbers and bullets: corrections swap only the mistake',()=>{
  assert.equal(clean('The ER was busy'),'The ER was busy');
  assert.equal(clean('Um the uh report is er done'),'The report is done');
  assert.equal(clean('Er, okay'),'Okay');
  assert.equal(clean('I bought 3, no, 4 apples'),'I bought 4 apples');
  assert.equal(clean('Send it to Anna, sorry, to Maria'),'Send it to Maria');
  assert.equal(clean('The bullet point was wrong'),'The bullet point was wrong');
  assert.equal(clean('bullet point milk bullet point eggs'),'- Milk\n- Eggs');
  assert.equal(clean('shopping list bullet milk bullet eggs'),'Shopping list:\n- Milk\n- Eggs');
  assert.equal(clean('Θέλω γάλα, όχι, τυρί',{language:'el'}),'Θέλω τυρί');
});
