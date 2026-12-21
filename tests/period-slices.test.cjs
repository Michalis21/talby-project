const test=require('node:test'),assert=require('node:assert/strict');
const {periodFor,paidSlice}=require('../server/policy.cjs');
const D=(s)=>Date.parse(s+'T00:00:00Z');
const user=(from,until)=>({plan:'premium',paid_from:D(from),paid_until:D(until)});
test('monthly subscription is one slice with the original key (existing grants respected)',()=>{
  const u=user('2026-01-15','2026-02-15');
  for(const now of [D('2026-01-15'),D('2026-02-01'),D('2026-02-14')]){const p=periodFor(u,now);assert.equal(p.key,'paid:'+u.paid_from);assert.equal(p.end,u.paid_until);}
});
test('yearly subscription gets a fresh allowance every month, not one for twelve',()=>{
  const u=user('2026-01-15','2027-01-15'),keys=new Set();
  for(let m=0;m<12;m++){const now=Date.UTC(2026,m,20);keys.add(periodFor(u,now).key);}
  assert.equal(keys.size,12);
  assert.equal(periodFor(u,D('2026-01-20')).key,'paid:'+u.paid_from);
  assert.equal(periodFor(u,D('2026-03-16')).key,`paid:${u.paid_from}:m2`);
  const p=periodFor(u,D('2026-03-16'));assert.equal(p.start,D('2026-03-15'));assert.equal(p.end,D('2026-04-15'));
});
test('January 31 anchor clamps to month end and the last slice ends at paid_until',()=>{
  const u=user('2026-01-31','2027-01-31');
  assert.equal(paidSlice(u.paid_from,u.paid_until,D('2026-03-01')).start,D('2026-02-28'));
  assert.equal(paidSlice(u.paid_from,u.paid_until,D('2027-01-10')).end,u.paid_until);
});
test('a monthly period a few days longer than a calendar month does not mint a tiny extra slice',()=>{
  const u=user('2026-01-31','2026-03-03'); // Stripe period slightly over a month
  const a=periodFor(u,D('2026-03-01'));assert.equal(a.key,'paid:'+u.paid_from);assert.equal(a.end,u.paid_until);
  const b=periodFor(u,D('2026-03-02'));assert.equal(b.key,a.key);
});
test('free and expired users stay on the day key',()=>{
  assert.match(periodFor({plan:'free',paid_from:0,paid_until:0},D('2026-05-05')).key,/^day:/);
  assert.match(periodFor(user('2026-01-01','2026-02-01'),D('2026-03-01')).key,/^day:/);
});
