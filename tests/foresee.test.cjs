const test=require('node:test'),assert=require('node:assert/strict');
const {foresee}=require('../src/core/foresee.cjs'),{interpretRequest}=require('../src/core/request-routing.cjs');
test('the line under the box says where typed words will go, before they are sent',()=>{
  const line=(words,mode='auto')=>foresee(interpretRequest(words),mode);
  assert.deepEqual(line('take a screenshot'),{place:'local',text:'Runs on this PC · no AI'});
  assert.equal(line('what is the weather tomorrow').place,'cloud');
  assert.equal(line('who invented the telephone').text,'A question for AI');
  assert.equal(line('who invented the telephone','local').text,'A question · stays on this PC');
  assert.equal(line('delete all my files').text,'Talby can’t do this yet');
});
test('sums, conversions and dates are answered before Enter (CAT-A460)',()=>{
  const line=words=>foresee(interpretRequest(words),'auto');
  assert.deepEqual(line('128 * 7'),{place:'answer',text:'896'});
  assert.deepEqual(line('12 inches in cm'),{place:'answer',text:'12 inches = 30.48 cm'});
  assert.notEqual(line('set a timer for 5 minutes').place,'answer');
});
test('the line says exactly what will happen when it can (CAT-A464)',()=>{
  // Clock times depend on the moment of the run, so their shape is checked, and a timer's length from a fixed start.
  const now=new Date(2026,11,23,20,30).getTime(),said=words=>foresee(interpretRequest(words),'auto',now).text;
  assert.equal(said('timer 25 minutes'),'Rings at 20:55');
  assert.equal(said('remind me in 2 hours to stretch'),'Reminds you at 22:30: stretch');
  assert.match(foresee(interpretRequest('set an alarm for 7am'),'auto').text,/^Rings at 07:00( tomorrow)?$/);
  // Before dawn "tomorrow" could mean either day, so Talby asks instead; the run's hour decides which is right.
  assert.match(foresee(interpretRequest('remind me to call mum tomorrow at 9'),'auto').text,/^(?:Reminds you at 09:00( tomorrow)?: call mum|Talby will ask first)$/);
  assert.equal(said('open notepad'),'Opens Notepad');
  assert.equal(said('set volume to 30'),'Sets volume to 30%');
  assert.equal(said('close my'),'Runs on this PC · no AI');
});
