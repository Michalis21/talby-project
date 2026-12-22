'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {quickAnswer}=require('../src/core/quick-answers.cjs');
const {parseClock,secondsUntil,parseClockReminder,stopwatchStep,validStopwatchState,humanDuration}=require('../src/core/everyday-commands.cjs');
const {parseIntent,validatePlanStep}=require('../src/core/intent.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {validateAction,validateActionResult}=require('../src/core/action-registry.cjs');

const now=new Date('2026-11-28T11:00:00Z'); // 13:00 in Athens
const q=(t,o={})=>quickAnswer(t,{now,timeZone:'Europe/Athens',pick:n=>0,...o})?.result??null;

test('percentages',()=>{
  assert.equal(q('What is the percentage increase from 80 to 100?'),'From 80 to 100 is a 25% increase.');
  assert.equal(q('percentage change from 200 to 150'),'From 200 to 150 is a 25% decrease.');
  assert.equal(q('What is 15% of 200'),'15% of 200 is 30.');
  assert.equal(q('30 is what percent of 120'),'30 is 25% of 120.');
  assert.equal(q('Ποια είναι η ποσοστιαία αύξηση από 50 σε 75'),'Από 50 σε 75: αύξηση 50%.');
  assert.match(q('percentage increase from 0 to 5'),/undefined/);
});

test('unit conversions keep the spelling the user used',()=>{
  assert.equal(q('Convert 12 inches to centimeters'),'12 inches = 30.48 centimeters');
  assert.equal(q('how many km is 26.2 miles'),'26.2 miles = 42.1648 km');
  assert.equal(q('100 fahrenheit to celsius'),'100°F = 37.78°C');
  assert.equal(q('Μετάτρεψε 5 κιλά σε λίβρες'),'5 κιλά = 11,0231 λίβρες');
  assert.equal(q('how many centimeters are in 2 feet'),'2 feet = 60.96 centimeters');
  assert.match(q('5 kg to miles'),/measure different things/);
  assert.equal(q('convert 5 blorps to zorps'),null);
});

test('date arithmetic',()=>{
  assert.equal(q('What date is 45 days from today?'),'Tuesday, 12 January 2027.');
  assert.equal(q('what day was 10 days ago'),'Wednesday, 18 November 2026.');
  assert.equal(q('what date is 2 weeks from now'),'Saturday, 12 December 2026.');
  assert.equal(q('how many days until christmas'),'27 days until Friday, 25 December 2026.');
  assert.equal(q('what day of the week is 25 december 2026'),'Friday, 25 December 2026.');
  assert.equal(q('what day is 2027-02-30'),null);
  assert.match(q('Πόσες μέρες μέχρι τα Χριστούγεννα'),/^27 μέρες μέχρι/);
  assert.equal(q("what's the date today"),'Today is Saturday, 28 November 2026.');
});

test('world clock',()=>{
  assert.equal(q('What time is it in New York?'),"It's 06:00 in New York.");
  assert.equal(q('what time is it in tokyo'),"It's 20:00 in Tokyo.");
  assert.equal(q('Τι ώρα είναι στο Τόκιο'),'Τόκιο: 20:00.');
  assert.equal(q('what time is it'),"It's 13:00.");
  assert.equal(q('time in auckland'),"It's 00:00 in Auckland (tomorrow).");
  assert.equal(q('what is the time in narnia'),null);
});

test('random choices use the injected picker and the user spelling',()=>{
  assert.equal(q('Pick one of these randomly: Pizza, Sushi, Tacos.',{pick:n=>n-1}),'I picked: Tacos.');
  assert.equal(q('Διάλεξε τυχαία: πίτσα ή σουβλάκι'),'Διάλεξα: πίτσα.');
  assert.equal(q('flip a coin'),'Heads.');
  assert.equal(q('roll two dice'),'1, 1 (total 2).');
  assert.equal(q('pick a random number between 1 and 10',{pick:n=>n-1}),'10.');
  assert.equal(q('pick one'),null);
});

test('quick answers are routed locally, not to a model',()=>{
  for(const t of ['Convert 12 inches to centimeters','What time is it in Tokyo?','What date is 45 days from today?','Flip a coin'])assert.equal(interpretRequest(t).type,'calculation',t);
  assert.equal(interpretRequest('Explain how time zones work').type,'ai');
});

test('clock times and next occurrence',()=>{
  assert.deepEqual(parseClock('6 pm'),{hour:18,minute:0,fixed:true});
  assert.deepEqual(parseClock('18:30'),{hour:18,minute:30,fixed:true});
  assert.deepEqual(parseClock('6 το απογευμα'),{hour:18,minute:0,fixed:true});
  assert.equal(parseClock('25:00'),null);assert.equal(parseClock('13 pm'),null);
  const local=new Date(2026,10,28,13,0,0);
  assert.equal(secondsUntil(parseClock('6'),local).seconds,5*3600); // bare 6 → 18:00 is next
  assert.equal(secondsUntil(parseClock('9 am'),local).seconds,20*3600);
  assert.equal(secondsUntil(parseClock('9 am'),local,1).seconds,20*3600);
  const r=parseClockReminder('remind me to call anna at 6 pm',local,'Remind me to call Anna at 6 PM');
  assert.deepEqual(r,{type:'timer',seconds:5*3600,label:'call Anna (18:00)'});
  assert.equal(parseClockReminder('remind me to call anna at 99',local).type,'clarify');
  assert.equal(parseClockReminder('remind me to call anna in 5 minutes',local),null);
});

test('focus sessions, several timers and the help fix',()=>{
  assert.deepEqual(parseIntent('Start a 25-minute focus session'),{type:'timer',seconds:1500,label:'Focus session'});
  assert.deepEqual(parseIntent('Help me focus on this assignment for 40 minutes'),{type:'timer',seconds:2400,label:'Focus session: this assignment'});
  assert.deepEqual(parseIntent('Set one timer for 10 minutes and another for 25'),{type:'plan',steps:[{type:'timer',seconds:600},{type:'timer',seconds:1500}]});
  assert.deepEqual(parseIntent('Set a timer for 1 hour and 20 minutes'),{type:'timer',seconds:4800});
  assert.equal(parseIntent('Help me').type,'help');
  assert.equal(parseIntent('Help me write a cover letter').type,'ai');
});

test('stopwatch actions and state',()=>{
  assert.deepEqual(parseIntent('Start a stopwatch'),{type:'stopwatch',op:'start'});
  assert.deepEqual(parseIntent('Ξεκίνα το stopwatch'),{type:'stopwatch',op:'start'});
  assert.deepEqual(validatePlanStep({type:'stopwatch',op:'lap'}),{type:'stopwatch',op:'lap'});
  assert.throws(()=>validateAction({type:'stopwatch',op:'explode'}));
  validateActionResult('stopwatch',{message:'x',kind:'stopwatch',evidence:{state:'verified',method:'local-state'}},{type:'stopwatch',op:'start'});
  let s=null,t=1000;const step=op=>{const r=stopwatchStep(s,op,t);s=r.state;return r.message;};
  assert.equal(step('status'),'The stopwatch isn’t running. Say “start a stopwatch”.');
  assert.equal(step('start'),'Stopwatch started.');t+=65000;
  assert.equal(step('lap'),'Lap 1: 1:05.');t+=3600000;
  assert.equal(step('stop'),'Stopwatch stopped at 1:01:05.');
  assert.equal(step('start'),'Stopwatch resumed at 1:01:05.');
  assert.equal(step('reset'),'Stopwatch reset.');
  assert.equal(validStopwatchState({running:'yes'}),null);
  assert.equal(humanDuration(24223),'6 h 43 min');assert.equal(humanDuration(45),'45 s');
});

test('everyday "what day is it" phrasings answer instantly without a model',()=>{
  for(const t of ['what day is it','what day is it today',"what's today",'which day is it','what day of the week is it',"what's today's date","today's date",'what is the day today','τι μερα ειναι','τι μερα ειναι σημερα'])
    assert.match(q(t)??'',/Saturday|Σάββατο/,t);
  assert.equal(q('what day is it in tokyo'),null);
});

test('Countdowns, spelling, tips and splitting a bill answer instantly',()=>{
  assert.equal(q('how long until christmas'),'27 days until Friday, 25 December 2026. That’s 3 weeks and 6 days.');
  assert.equal(q('how many sleeps till christmas eve'),'26 sleeps until Thursday, 24 December 2026.');
  assert.equal(q('how many days until friday'),'6 days until Friday, 4 December 2026.');
  assert.equal(q('days until next monday'),'2 days until Monday, 30 November 2026.');
  assert.equal(q('how spell'),null);
  assert.equal(q('how do you spell necessary'),'N-E-C-E-S-S-A-R-Y (necessary).');
  assert.equal(q('Spell Mississippi'),'M-I-S-S-I-S-S-I-P-P-I (Mississippi).');
  assert.equal(q('what\'s the tip on $45'),'Tip on 45: 15% is 6.75 (51.75 total), 18% is 8.10 (53.10), 20% is 9 (54).');
  assert.equal(q('what\'s a 15% tip on a $82.50 bill'),'A 15% tip on 82.50 is 12.38, so 94.88 in total.');
  assert.equal(q('tip on 45 at 18%'),'An 18% tip on 45 is 8.10, so 53.10 in total.');
  assert.equal(q('what\'s 15% of 80'),'15% of 80 is 12.');
  assert.equal(q('split 120 between 4 people'),'120 split 4 ways is 30 each.');
  assert.equal(q('split the bill of 100 three ways'),'100 split 3 ways is 33.34 each. (Rounded up, that covers 100.02.)');
  assert.equal(q('split 50 between 1 people'),null);
  assert.deepEqual(parseIntent('unmute my mic'),{type:'listen'});assert.deepEqual(parseIntent('turn on the microphone'),{type:'listen'});
});

test('Curly apostrophes from phones and keyboards are understood like plain ones',()=>{
  for(const [curly,type] of [['What’s my screen resolution?','system'],['What’s on my shopping list','task'],['What’s playing right now?','now-playing'],['I’m feeling lucky: Rust','search'],['What’s currently copied?','clipboard']])assert.equal(parseIntent(curly).type,type,curly);
  assert.equal(parseIntent('Write a poem about Mike’s cat').type,'ai');
});

test('Calendar facts, time differences, the moon and passwords are worked out on this PC',()=>{
  const at=new Date('2026-12-09T12:00:00Z'),r=t=>quickAnswer(t,{now:at,timeZone:'Europe/Athens'})?.result??null;
  assert.equal(r('what week number is it'),'It’s week 50 of 2026 (ISO week).');
  assert.equal(r('is it a leap year'),'No, 2026 isn’t a leap year. The next one is 2028.');
  assert.equal(r('is 2000 a leap year'),'Yes, 2000 is a leap year: February has 29 days.');
  assert.equal(r('is 2100 a leap year'),'No, 2100 isn’t a leap year. The next one is 2104.');
  assert.equal(r('how many days in february'),'February 2026 has 28 days. (It has 29 in leap years; the next is 2028.)');
  assert.equal(r('how many days in april 2027'),'April 2027 has 30 days.');
  assert.equal(r('how many days left in the year'),'2026 has 365 days, and 23 are left including today.');
  assert.equal(r('what\'s the date next friday'),'Friday, 11 December 2026.');
  assert.equal(r('what\'s the time difference with new york'),'New York is 7 hours behind you: it’s 07:00 there.');
  assert.equal(r('how many hours ahead is tokyo'),'Tokyo is 7 hours ahead of you: it’s 21:00 there.');
  assert.equal(r('what\'s the moon phase'),'Tonight it’s a new moon, about 0% lit. The next full moon is Thursday, 24 December 2026.');
  assert.match(r('is it a full moon tonight'),/^No\. Tonight it’s a new moon/);
  assert.match(quickAnswer('is it a full moon tonight',{now:new Date('2026-12-24T20:00:00Z')}).result,/^Yes\. Tonight it’s a full moon, about 100% lit\.$/);
  const pw=r('generate a password').split('\n')[0];assert.equal(pw.length,16);for(const set of [/[A-Z]/,/[a-z]/,/[2-9]/,/[!@#$%&*?\-_=+]/])assert.match(pw,set);
  assert.notEqual(r('generate a password'),r('generate a password'));
  assert.equal(r('give me a strong password with 30 characters').split('\n')[0].length,30);
  assert.equal(r('make a password with 4 characters').split('\n')[0].length,12);
  assert.equal(interpretRequest('read me a joke').type,'ai');
});

test('Shop and school maths, more units and time-of-day sums answer without a model',()=>{
  const at=new Date('2026-12-09T12:00:00Z'),r=t=>quickAnswer(t,{now:at,timeZone:'Europe/Athens'})?.result??null;
  assert.equal(r('what\'s 5 feet 10 in cm'),'5 ft 10 in = 177.8 cm');
  assert.equal(r('how tall is 180 cm in feet'),'180 cm = 5.9055 feet (5 ft 10.9 in)');
  assert.equal(r('how many tablespoons in a cup'),'1 cup = 16 tablespoons');
  assert.equal(r('how many seconds in a day'),'1 day = 86,400 seconds');
  assert.equal(r('how many weeks in a year'),'A year has 52 weeks and 1 day (52 weeks and 2 days in a leap year).');
  assert.equal(r('what\'s 25 percent off 80'),'25% off 80 is 60 (you save 20).');
  assert.equal(r('add 24% vat to 100'),'100 plus 24% is 124 (24 added).');
  assert.equal(r('what percentage is 30 of 120'),'30 is 25% of 120.');
  assert.equal(r('what\'s 15% of 80'),'15% of 80 is 12.');
  assert.equal(r('round 3.14159 to 2 decimals'),'3.14159 rounded is 3.14.');
  assert.equal(r('round 1234 to the nearest hundred'),'1234 rounded is 1200.');
  assert.equal(r('is 17 a prime number'),'Yes, 17 is a prime number.');
  assert.equal(r('is 91 prime'),'No, 91 isn’t prime: it divides by 7 (7 × 13).');
  assert.equal(r('what\'s 7 factorial'),'7! = 5,040');
  assert.equal(r('convert 255 to binary'),'255 = 11111111 (binary)');
  assert.equal(r('what\'s 0xff in decimal'),'0xff = 255');
  assert.equal(r('roman numerals for 2026'),'2026 in Roman numerals is MMXXVI.');
  assert.equal(r('What is MMXXVI?'),'MMXXVI is 2026.');
  assert.equal(r('What is IIII?'),null);
  assert.match(r('what\'s my bmi if i weigh 70 kg and am 175 cm'),/^That’s a BMI of 22\.9, in the WHO’s healthy range/);
  assert.match(r('bmi 180 cm 90 kg'),/27\.8, which the WHO classes as overweight/);
  assert.equal(r('what year is it'),'It’s 2026.');
  assert.match(r('how old am i if i was born in 1990'),/^You turn 36 in 2026, so you’re 35 or 36 now/);
  assert.equal(r('how old am i if i was born on 15 march 1990'),'You’re 36.');
  assert.equal(r('how old am i if i was born on 9 december 1990'),'You’re 36. Happy birthday!');
  assert.equal(r('how many days since january 1'),'342 days since Thursday, 1 January 2026.');
  assert.equal(r('what time will it be in 3 hours'),'It will be 17:00.');
  assert.equal(r('what time will it be in 2 hours and 30 minutes'),'It will be 16:30.');
  assert.equal(r('what\'s 12 hours from now'),'It will be 02:00 on Thursday 10 December.');
  assert.equal(r('what time was it 5 hours ago'),'It was 09:00.');
});

test('time-of-day countdowns, fractions and yes/no answer on the device',()=>{
  const at=new Date(2026,11,9,14,59,0);const r=t=>quickAnswer(t,{now:at,pick:()=>1})?.result;
  assert.equal(r('how many minutes until midnight'),'541 minutes until midnight.');
  assert.match(r('how many hours until 5pm'),/^2 hours and 1 minute until /);
  assert.match(r('how long until 5:30 pm?'),/^2 hours and 31 minutes until /);
  assert.equal(r('how long until noon'),'21 hours and 1 minute until noon.');
  assert.match(r('how long until 3'),/^1 minute until /); // 3 without am/pm means the next 3 o’clock
  assert.equal(r('how long until 25:00'),undefined);
  assert.equal(r('what’s 3/4 as a percentage'),'3/4 is 75%.');
  assert.equal(r('what is 1/8 as a decimal'),'1/8 is 0.125.');
  assert.equal(r('1/0 as a percentage'),'You can’t divide by zero.');
  assert.equal(r('what is 0.25 as a fraction'),'0.25 is 1/4.');
  assert.equal(r('what’s 1.5 as a fraction'),'1.5 is 3/2 (1 1/2).');
  assert.equal(r('what is 40% as a fraction'),'40% is 2/5.');
  assert.equal(r('yes or no'),'Yes.');
  assert.equal(quickAnswer('yes or no',{now:at,pick:()=>0}).result,'No.');
});
