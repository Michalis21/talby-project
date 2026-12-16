const test=require('node:test'),assert=require('node:assert/strict');
const {parseNote,noteHTML,noteSize}=require('../src/core/screen-note.cjs');
test('parses writing a note in a colour',()=>{
  assert.deepEqual(parseNote('Write check the totals on my screen in red'),{type:'help',topic:'note',op:'add',text:'check the totals',color:'red'});
  assert.equal(parseNote('Put a note on the screen: call Anna').text,'call anna');
  const g=parseNote('Write a green note here: ship it');assert.equal(g.color,'green');assert.equal(g.text,'ship it');
  assert.equal(parseNote('Write look here on screen').color,'yellow');
});
test('parses clearing and ignores other requests',()=>{
  assert.equal(parseNote('Clear my screen notes').op,'clear');assert.equal(parseNote('clear the screen').op,'clear');
  assert.equal(parseNote('Write an email to Anna'),null);assert.equal(parseNote('Take a note'),null);
});
test('escapes html and caps text',()=>{
  assert.match(noteHTML('<b>x</b>','red'),/&lt;b&gt;x&lt;\/b&gt;/);assert.ok(parseNote('write '+'a'.repeat(300)+' on screen').text.length<=80);
  assert.ok(noteSize('hi').width>=120);
});
test('guide pace parses and scales animations (CAT-A270)',()=>{
  const g=require('../src/core/control-guide.cjs');
  assert.equal(g.parseGuideSpeed('Show me slower').speed,'slow');assert.equal(g.parseGuideSpeed('Tolby, show me faster.').speed,'fast');
  assert.equal(g.parseGuideSpeed('speed up the guide').speed,'fast');assert.equal(g.parseGuideSpeed('show me the files'),null);
  const area={x:0,y:0,width:800,height:600},r=[{x:100,y:100,width:100,height:40}],items=[{name:'Save',kind:'Button'}];
  assert.match(g.overlayHTML(area,items,r,{highlight:true,settings:{guideSpeed:'slow'}}),/draw 682ms/);
  assert.match(g.overlayHTML(area,items,r,{highlight:true,settings:{}}),/draw 310ms/);
});
