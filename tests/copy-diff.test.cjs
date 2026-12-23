const test=require('node:test'),assert=require('node:assert');
const {describeChanges}=require('../src/core/copy-diff.cjs');
const {ClipboardHistory,runClipHistory}=require('../src/core/clipboard-history.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');

test('changed, added and removed words are named, figures first',()=>{
  const said=describeChanges('You can cancel for free within 14 days of the order.','You can not cancel within 30 days of the order.');
  assert.match(said,/^3 changes from the older copy to the newer:\n• “14” → “30”/);
  assert.match(said,/added “not” after “can”/);assert.match(said,/removed “for free” after “cancel”/);
  assert.match(describeChanges('a b','a  b'),/same, word for word/);
  assert.match(describeChanges('one two three four five six seven eight','red blue green white black pink grey gold'),/two different texts/);
});

test('the phrases compare the two newest copies',async()=>{
  for(const said of ['compare the last two things I copied','What changed between the two things I copied?','compare my last two copies','compare what I copied with the one before'])
    assert.deepEqual(interpretRequest(said),{type:'clip-history',op:'compare'},said);
  const history=new ClipboardHistory({read:async()=>''});await history.start();
  await assert.rejects(runClipHistory({type:'clip-history',op:'compare'},{history}),/Copy the old version/);
  history.items=[{text:'pay 55',at:2},{text:'pay 40',at:1}];
  assert.match((await runClipHistory({type:'clip-history',op:'compare'},{history})).message,/“40” → “55”/);
});
