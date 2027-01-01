const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest:route}=require('../src/core/request-routing.cjs');
const {cloudGoal}=require('../src/core/cloud-actions.cjs');
test('spoken navigation keeps Chrome and the requested destination',()=>{
  for(const start of ['In Chrome,','Launch Google Chrome then','Open Chrome and','Start Chrome to']){
    for(const verb of ['visit','navigate to','open','go to']){
      const r=route(start+' '+verb+' GitHub');
      assert.deepEqual([r.browser,r.target],['chrome','github']);
    }
    assert.equal(route(start+' play some chess').browser,'chrome');
  }
});
test('games avoid player prompts and preserve unrelated clauses',()=>{
  for(const title of ['chess','2048','solitaire','sudoku','minesweeper','wordle']){
    const q='play '+title;
    assert.equal(cloudGoal(q,route(q),{smart:true}),q);
    assert.equal(route(q+' online').target,title);
  }
  for(const q of ['do not open Chrome and play chess','open chrome and visit github then delete files','play chess music','play chess on youtube'])
    assert.notEqual(route(q).type,'website');
});
