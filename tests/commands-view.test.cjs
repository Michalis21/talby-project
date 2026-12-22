'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {GROUPS,START,sort,pick}=require('../src/ui/commands-view.js'),{rank}=require('../src/ui/finder.js'),commands=require('../src/ui/commands.json');
const skills=[{title:'Screen X-ray',example:'X-ray my screen',permission:'On this PC'}],rows=sort(commands,skills);
test('every command has exactly one place, chosen on purpose',()=>{
  const placed=GROUPS.flatMap(([,,ids])=>ids);assert.equal(new Set(placed).size,placed.length);
  assert.deepEqual([...new Set(commands.map(c=>c.id))].filter(id=>!placed.includes(id)),[]);
  assert.deepEqual(placed.filter(id=>!commands.some(c=>c.id===id)),[]);
  assert.equal(rows.length,commands.length+1);assert.equal(GROUPS.reduce((sum,[id])=>sum+pick(rows,id).length,0),rows.length);
  assert.equal(pick(rows,'start').length,START.length);
});
test('no group is a wall of commands',()=>{for(const [id,label] of GROUPS)assert.ok(pick(rows,id).length<=17,label+' '+pick(rows,id).length);});
test('search finds a command by what the person wants, with a slip forgiven',()=>{
  for(const [query,id] of [['timr','timer'],['weather','weather'],['screenshot','screenshot'],['music','media'],['volume','system'],['remind me','reminder'],['shut down','power']])assert.ok(rank(query,rows,14).slice(0,4).some(row=>row.id===id),`${query} → ${rank(query,rows,4).map(row=>row.id)}`);
  assert.equal(rank('zzqx',rows,14).length,0);
});
