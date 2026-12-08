'use strict';
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
const test=require('node:test');const assert=require('node:assert/strict');
const {parsePlanning,buildBriefing,planPrompt}=require('../src/core/planning.cjs');
const {parseIntent}=require('../src/core/intent.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {validateAction,validateActionResult,actionReview}=require('../src/core/action-registry.cjs');
const now=new Date(2026,10,28,9,0);
const tasks=[{id:'1',title:'Pay rent',done:false,createdAt:1,due:'2026-11-27'},{id:'2',title:'Call Maria',done:false,createdAt:2,due:'2026-11-28'},{id:'3',title:'Read book',done:false,createdAt:3},{id:'4',title:'Old',done:true,createdAt:4,due:'2026-11-28'}];
const reminders=[{id:'r',text:'take vitamins',rule:{freq:'daily',time:'20:00'},next:new Date(2026,10,28,20,0).getTime()},{id:'s',text:'gym',rule:{freq:'weekly',weekday:1,time:'18:00'},next:new Date(2026,11,1,18,0).getTime()}];

test('briefing and plan requests in English and Greek',()=>{
  for(const t of ['Give me my daily briefing','Brief me','What does my day look like?','Morning briefing','Πρωινή ενημέρωση','Ενημέρωσέ με για σήμερα','Τι έχω σήμερα'])assert.deepEqual(parseIntent(t),{type:'briefing'},t);
  for(const t of ['Plan my day','Organize my day','Make a plan for today','Οργάνωσε τη μέρα μου','Φτιάξε μου πρόγραμμα για σήμερα'])assert.deepEqual(parseIntent(t),{type:'plan-ask',span:'day'},t);
  for(const t of ['Plan my week','Create a realistic plan for next week.','Οργάνωσε την εβδομάδα μου'])assert.deepEqual(parseIntent(t),{type:'plan-ask',span:'week'},t);
  assert.equal(parseIntent('What do I have to do today').type,'task','the task list question keeps its meaning');
  validateAction({type:'briefing'});assert.ok(actionReview({type:'briefing'}).data);
  assert.equal(parsePlanning('plan a trip to Paris'),null);
});

test('the briefing lists real tasks, today’s reminders and timers, and says what is not connected',()=>{
  const m=buildBriefing({now,tasks,reminders,timers:[{label:'Pasta',remainingMs:240000}],weather:'Athens today: sunny, 18°C.'});
  assert.match(m,/^Saturday 28 November\.\nAthens today: sunny, 18°C\./);
  assert.match(m,/Tasks: 1 overdue, 1 due today \(3 open in total\)\.\n1\. Pay rent · due yesterday\n2\. Call Maria · due today/);
  assert.match(m,/Reminders today: 20:00 take vitamins\./);assert.doesNotMatch(m,/gym/);
  assert.match(m,/Timers running: Pasta \(4 min left\)\./);assert.match(m,/Calendar and email aren’t connected yet/);
  assert.doesNotMatch(m,/Old/,'finished tasks are left out');
  const el=buildBriefing({now,tasks:[],reminders:[],weatherNote:'Πες «Μένω στην Αθήνα» για να περιλαμβάνεται ο καιρός.',greek:true});
  assert.match(el,/^Σάββατο 28 Νοεμβρίου\./);assert.match(el,/Η λίστα εργασιών σου είναι άδεια\./);assert.match(el,/ημερολόγιο/);
  validateActionResult('briefing',{message:m,kind:'briefing',evidence:{state:'verified',method:'local-state'}},{type:'briefing'});
  // Nothing due today reads as one clean line, not two sentences glued together.
  assert.match(buildBriefing({now,tasks:[{id:'a',title:'Later thing',due:'2099-01-01'}]}),/^Tasks: nothing due today \(1 open in total\)\.$/m);
});

test('a plan request carries the real tasks and asks the AI not to invent events',()=>{
  const p=planPrompt({span:'day',now,tasks,reminders});
  assert.equal(p.type,'ai');assert.ok(p.fromTasks);assert.match(p.text,/Pay rent \(OVERDUE, was due 2026-11-27\)/);assert.match(p.text,/do not invent meetings/);assert.doesNotMatch(p.text,/Old/);
  assert.match(p.note,/calendar isn’t connected/);
  assert.match(planPrompt({span:'week',now,tasks:[]}).note,/task list is empty/);
  assert.match(planPrompt({span:'week',now,tasks,greek:true}).text,/written in Greek/);
});

test('writing requests are drafted by the AI instead of being refused',()=>{
  for(const t of ['Write a quick message explaining that I will be late.','Write a professional LinkedIn announcement.','Create an outline for this presentation.','Write an announcement for this project update.','Create a roadmap for this project.','Γράψε μια ανακοίνωση για την ομάδα','Ετοίμασε μια απάντηση στον πελάτη'])
    assert.equal(interpretRequest(t).type,'ai',t);
  assert.equal(interpretRequest('Write a note saying buy milk').type,'note');
  assert.equal(interpretRequest('Create a folder called Drafts').type,'files');
});

test('installed apps are found by their Start menu shortcuts',async t=>{
  const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
  const {runAppSearch,parseAppSearch}=require('../src/core/installed-apps.cjs');
  const temp=makeTempDir('apps');t.after(()=>removeTempDir(temp));
  const user=path.join(temp,'user'),all=path.join(temp,'all');await fs.mkdir(path.join(all,'Adobe'),{recursive:true});await fs.mkdir(user,{recursive:true});
  for(const f of [path.join(all,'Adobe','Adobe Photoshop 2025.lnk'),path.join(all,'Adobe','Uninstall Photoshop.lnk'),path.join(user,'Zoom Workplace.lnk'),path.join(user,'Spotify.lnk'),path.join(all,'Spotify.lnk')])await fs.writeFile(f,'');
  for(const [t2,q] of [['Find Photoshop on my computer.','Photoshop'],['Is Zoom installed?','Zoom'],['Έχω εγκατεστημένο το Zoom;','Zoom'],['Βρες το Photoshop στον υπολογιστή μου','Photoshop']])assert.deepEqual(parseIntent(t2),{type:'app-search',query:q},t2);
  const dirs=[user,all];
  let r=await runAppSearch({type:'app-search',query:'Photoshop'},{dirs});assert.equal(r.message,'Yes, Adobe Photoshop 2025 is installed.');validateActionResult('app-search',r,{type:'app-search',query:'Photoshop'});
  r=await runAppSearch({type:'app-search',query:'Blender'},{dirs});assert.match(r.message,/couldn’t find “Blender”/);
  r=await runAppSearch({type:'app-search',list:true},{dirs});assert.match(r.message,/^3 apps in your Start menu/);assert.doesNotMatch(r.message,/Uninstall/);
  r=await runAppSearch({type:'app-search',query:'Zoom'},{dirs:[path.join(temp,'missing')]});assert.equal(r.evidence.state,'unchanged');
  assert.equal(parseAppSearch('Find the document that mentions Zoom'),null);
});

test('a day plan states each task’s status in words, most urgent first, with local reminder times',()=>{
  const day=new Date(2026,11,2,9);
  const p=planPrompt({span:'day',now:day,tasks:[{id:'1',title:'finish the design',due:'2026-12-09'},{id:'2',title:'pay rent',due:'2026-12-01'},{id:'3',title:'call mum',due:'2026-12-02'},{id:'4',title:'read book'},{id:'5',title:'old',due:'2026-11-01',done:true}],
    reminders:[{text:'review my week',next:new Date(2026,11,6,9,30).getTime()}]}).text;
  assert.match(p,/today, Wed Dec 02 2026 \(2026-12-02\)/);
  assert.match(p,/Tasks:\n- pay rent \(OVERDUE, was due 2026-12-01\)\n- call mum \(DUE TODAY\)\n- finish the design \(due 2026-12-09, in 7 days, not due today\)\n- read book \(no due date\)\n/);
  assert.doesNotMatch(p,/old/);assert.match(p,/review my week \(next 2026-12-06 09:30\)/);
});
test('a week plan carries a draft that places every task on a weekday',()=>{
  const {planPrompt,weekDraft}=require('../src/core/planning.cjs');const now=new Date(2026,11,8,10);
  const tasks=[{id:'1',title:'Talby design review',due:'2026-12-16'},{id:'2',title:'pay rent',due:'2026-12-05'},{id:'3',title:'call Anna'},{id:'4',title:'tax forms',due:'2027-01-10'}];
  const p=planPrompt({span:'week',now,tasks});
  for(const t of tasks)assert.ok(p.planDraft.draft.includes(t.title),t.title);
  assert.match(p.text,/Every task above must appear/);assert.doesNotMatch(p.text,/not due today/);
  assert.match(weekDraft(tasks,now),/^- Monday: pay rent \(overdue\)/);assert.match(weekDraft(tasks,now),/Friday: start tax forms/);
  assert.equal(planPrompt({span:'week',now,tasks:[]}).planDraft,undefined);
  assert.match(planPrompt({span:'day',now,tasks}).text,/not due today/);
});
