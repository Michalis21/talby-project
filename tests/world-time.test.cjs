'use strict';
// CAT-A376 (time between places) and CAT-A377 (phone calls and emergencies answered honestly).
const test=require('node:test'),assert=require('node:assert/strict');
const {quickAnswer}=require('../src/core/quick-answers.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {phoneCall}=require('../src/core/phone-calls.cjs');
const winter=new Date('2026-12-22T12:20:00Z'),at=(t,now=winter,timeZone='Europe/Athens')=>quickAnswer(t,{now,timeZone})?.result??null;

test('a time in one place is said in another, whichever way it is asked',()=>{
  for(const [t,want] of Object.entries({
    '10 am London time in Athens':'10:00 in London is 12:00 in Athens.',
    '10 a.m. London time in Athens.':'10:00 in London is 12:00 in Athens.',
    'What’s 3pm New York time here?':'15:00 in New York is 22:00 here.',
    'what is 5pm EST in London':'17:00 Eastern time is 22:00 in London.',
    'convert 3pm PST to CET':'15:00 Pacific time is 00:00 Central European time, the next day.',
    'when is it 9am in Sydney':'09:00 in Sydney is 00:00 here.',
    "when it's 9 in Tokyo what time is it in London":'09:00 in Tokyo is 00:00 in London.',
    "what time is it in Tokyo when it's 9 here":'09:00 here is 16:00 in Tokyo.',
    'noon in Paris':'12:00 in Paris is 13:00 here.',
    '11:30 pm New York time in Athens':'23:30 in New York is 06:30 in Athens, the next day.'
  }))assert.equal(at(t),want,t);
});
test('summer time is right on the day, including the weeks when only one side has changed',()=>{
  // The US moves its clocks on 8 March 2027, Europe on 28 March: for three weeks New York is 6 hours behind Athens, not 7.
  assert.equal(at('3pm New York time here',new Date('2027-03-20T10:00:00Z')),'15:00 in New York is 21:00 here.');
  assert.equal(at('3pm New York time here',new Date('2027-04-20T10:00:00Z')),'15:00 in New York is 22:00 here.');
  assert.equal(at('what time is it in India'),'It\'s 17:50 in India.');
});
test('several places, countries with several clocks, and differences',()=>{
  assert.equal(at('what time is it in New York and Tokyo'),'It’s 07:20 in New York and 21:20 in Tokyo.');
  assert.equal(at('what time is it in America'),'It’s 07:20 in New York and 04:20 in Los Angeles.');
  assert.equal(at('what time is it in Japan'),'It’s 21:20 in Japan.');
  assert.equal(at('time difference between London and Tokyo'),'Tokyo is 9 hours ahead of London.');
  assert.equal(at('time difference between Greece and the UK'),'The UK is 2 hours behind Greece.');
  assert.equal(at('how far behind is New York from London'),'New York is 5 hours behind London.');
  assert.equal(at('time difference between India and London'),'London is 5½ hours behind India.');
});
test('"is it too late to call" looks at their clock',()=>{
  assert.equal(at('can I call London now'),'Good time: it’s 12:20 in London.');
  assert.equal(at('is it too late to call New York?'),'Probably too early: it’s 07:20 in New York. From 16:00 your time it’s 09:00 there.');
  assert.match(at('should I call LA'),/^Better not, it’s the middle of the night: it’s 04:20 in LA\. From 19:00/);
  assert.match(at('is it ok to call Sydney'),/^Probably too late: it’s 23:20 in Sydney\. From 00:00/);
  assert.equal(at('when can I call Tokyo'),'It’s 21:20 there now. Tokyo is good to call from 02:00 to 14:00 your time.');
});
test('sentences that only look like it are left alone',()=>{
  for(const t of ['meeting at 3pm in London','what time is the match','what time is love','3 pm in the kitchen','can I call dad','what time does the shop close in London','25 pm in London','10 in London'])assert.equal(at(t),null,t);
  assert.equal(interpretRequest('remind me at 11:30 pm to call London').type,'timer');
  assert.equal(at('what day is the 24th'),'Thursday, 24 December 2026.');assert.equal(at('what day is the 14th'),'Thursday, 14 January 2027.');assert.equal(at('what day is the 31st of next month'),'Sunday, 31 January 2027.');
});

test('an emergency gets the right number at once and is never sent to an AI',()=>{
  for(const t of ['Call an ambulance','Call 911!','Help, call the police!','I need an ambulance','please call the fire brigade now','call nine one one']){
    assert.equal(phoneCall(t,{timeZone:'Europe/Athens'})?.result,'I can’t make phone calls. Call 112 from a phone right now.',t);
    const r=interpretRequest(t);assert.equal(r.type,'calculation',t);assert.match(r.result,/^I can’t make phone calls\. Call /,t);
  }
  assert.match(phoneCall('call an ambulance',{timeZone:'Europe/London'}).result,/Call 999/);assert.match(phoneCall('call an ambulance',{timeZone:'America/Chicago'}).result,/Call 911/);
  assert.match(phoneCall('call an ambulance',{timeZone:'Asia/Tokyo'}).result,/112 in Europe.*999 in the UK.*911/,'a place it does not know gets the list, not a guess');
  assert.equal(phoneCall('what is the emergency number',{timeZone:'Europe/Athens'}).result,'Call 112.');
});
test('Talby never sounds as if it is calling someone',()=>{
  assert.equal(phoneCall('call mum').result,'I can’t ring mum myself. Say “Open WhatsApp” and you can call from there.');
  assert.equal(phoneCall('video call george on teams').result,'I can’t ring George myself. Say “Open Teams” and you can call from there.');
  assert.match(interpretRequest('Ring the dentist').result,/^I can’t ring the dentist myself/);
  for(const t of ['call Tolby Iggy','call yourself Max','call me Mike','call it a day','call off the search','call of duty','call center near me','ring light','phone settings','call me back','get the police report','circle the save button','remind me to call mum at 5'])assert.equal(phoneCall(t),null,t);
});
