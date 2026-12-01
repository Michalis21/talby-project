'use strict';

const assert=require('node:assert/strict'),test=require('node:test');
const {parseIntent}=require('../src/core/intent.cjs');
const {validateAction,actionReview}=require('../src/core/action-registry.cjs');
const {makeBrief,reconcileTables}=require('../src/core/folder-workflows.cjs');
const {reportHTML}=require('../src/core/files.cjs');
const file=(relative,text)=>({relative,text});

test('briefs and reconciliation are direct commands in English and Greek',()=>{
  for(const [text,expected] of [
    ['Can you create a weekly brief from Project?',{type:'folder-brief',folder:'Project',purpose:'weekly'}],
    ['Draft a meeting brief from "Client notes".',{type:'folder-brief',folder:'Client notes',purpose:'meeting'}],
    ['Build an action checklist from Project',{type:'folder-brief',folder:'Project',purpose:'checklist'}],
    ['Φτιάξε εβδομαδιαία αναφορά από τον φάκελο Έργο',{type:'folder-brief',folder:'Έργο',purpose:'weekly'}],
    ['Φτιάξε εβδομαδία αναφορά από τον Φάκελο έργο.',{type:'folder-brief',folder:'έργο',purpose:'weekly'}],
    ['Reconcile budget.csv and actual.csv by ID in Project',{type:'folder-reconcile',folder:'Project',key:'ID',left:'budget.csv',right:'actual.csv'}],
    ['reconcilebudget.csv and actual.tsv by id in project',{type:'folder-reconcile',folder:'project',key:'id',left:'budget.csv',right:'actual.tsv'}],
    ['Reconcile budget dot C S V and actual dot T S V by ID in Project',{type:'folder-reconcile',folder:'Project',key:'ID',left:'budget.csv',right:'actual.tsv'}],
    ['Compare "previous report.csv" with "this/report.tsv" using column "Order ID" in "Ops".',{type:'folder-reconcile',folder:'Ops',key:'Order ID',left:'previous report.csv',right:'this/report.tsv'}],
    ['Σύγκρινε budget.csv και actual.csv με βάση ID στον φάκελο Έργο',{type:'folder-reconcile',folder:'Έργο',key:'ID',left:'budget.csv',right:'actual.csv'}]
  ])assert.deepEqual(validateAction(parseIntent(text)),expected,text);
  assert.equal(parseIntent('Reconcile the spreadsheets').type,'clarify');
  assert.equal(parseIntent('Reconcile "../private.csv" and actual.csv by ID in Project').type,'clarify');
  assert.equal(parseIntent('Reconcile budget.csv and budget.CSV by ID in Project').type,'clarify');
  assert.equal(parseIntent('Explain how to reconcile budget.csv and actual.csv by ID in Project').type,'ai');
  assert.match(actionReview(parseIntent('Reconcile budget.csv and actual.csv by ID in Project')).data,/budget.csv and actual.csv/);
});

test('briefs quote source lines, skip fenced examples, and retain action status',()=>{
  const files=[
    file('kickoff.md','# Kickoff\r\n## Decisions\r\n- Use the smaller launch group.\r\n## Blockers\r\n- Approval pending.\r\n```text\r\nActions: Hidden sample\r\n```\r\n## Actions\r\n- [ ] Ask Ana to review.\r\n- [x] Existing action.'),
    file('status.txt','Updates: Shipped version 0.9 <test>\nGeneral context goes here.')
  ];
  const report=makeBrief(files,'meeting');
  assert.equal(report.title,'Meeting brief');
  assert.equal(report.sourceCount,2);
  assert.equal(report.excerptCount,6);
  assert.equal(report.sections[0].lines[0],'Use the smaller launch group. [kickoff.md · line 3]');
  assert.deepEqual(report.sections.find(s=>s.heading==='Action items').lines,[
    'Ask Ana to review. [kickoff.md · line 10]','Done · Existing action. [kickoff.md · line 11]'
  ]);
  assert.equal(makeBrief(files,'checklist').sections[0].lines.length,1);
  const html=reportHTML({name:report.title,sections:report.sections});
  assert.match(html,/<h2>Decisions<\/h2>/);
  assert.match(html,/0\.9 &lt;test&gt;/);
  assert.doesNotMatch(html,/Hidden sample/);
  assert.throws(()=>makeBrief([file('empty.md','# Decisions\n\n')],'weekly'),/no usable note text/);
});

test('reconciliation matches keys despite column order and reports exact textual changes',()=>{
  const report=reconcileTables(
    file('budget.csv','ID,Amount,Note,Old\nA01,100,"a,b",old\nA02,200,ready,old\nA03,300,ready,old'),
    file('actual.tsv','Note\tAmount\tID\tNew\na,b\t100\t A01 \tnew\nready\t220\tA02\tnew\nready\t400\tA04\tnew'),'id'
  );
  assert.deepEqual(report.totals,{matched:1,changed:1,onlyLeft:1,onlyRight:1});
  assert.deepEqual(report.sections[1].lines,['A02 · Amount: “200” → “220”']);
  assert.deepEqual(report.sections[2].lines,['A03']);
  assert.deepEqual(report.sections[3].lines,['A04']);
  assert.match(report.sections[4].lines.join(' '),/Old.*New/);
  const empty=reconcileTables(file('empty.csv','ID,Amount'),file('actual.csv','ID,Amount\nA01,100'),'ID');
  assert.equal(empty.totals.onlyRight,1);
  assert.equal(reconcileTables(file('left.csv','ID,Amount\né,100'),file('right.csv','ID,Amount\né,100'),'ID').totals.matched,1);
});

test('ambiguous keys, column collisions, and malformed rows stop reconciliation',()=>{
  const right=file('actual.csv','ID,Amount\n1,100');
  for(const [input,message] of [
    ['ID,Amount\n1,5\n 1 ,100',/budget.csv.*appears more than once/],
    ['Key,Amount\n1,5',/budget.csv.*key column is missing/],
    ['ID,id,Amount\n1,1,5',/budget.csv.*appears more than once/],
    ['ID,Amount\n,5',/budget.csv.*empty key/],
    ['ID,Amount\n1,5,10',/budget.csv.*expected 2/],
    ['ID,Other\n1,5',/at least one shared column/],
    ['ID,\n1,5',/every column a header/]
  ])assert.throws(()=>reconcileTables(file('budget.csv',input),right,'ID'),message);
});
