'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const sb=require('../src/core/spoken-bookmarks.cjs');
const {parseIntent}=require('../src/core/intent.cjs');
test('“Remember this” and “Where was that … thing?” route to spoken bookmarks; everyday “where is” questions do not',()=>{
  assert.deepEqual(parseIntent('Remember this'),{type:'help',topic:'bookmark-save'});
  assert.deepEqual(parseIntent('Remember this as pricing'),{type:'help',topic:'bookmark-save',name:'pricing'});
  assert.deepEqual(parseIntent('Where was that pricing thing?'),{type:'help',topic:'bookmark-find',query:'pricing'});
  assert.equal(parseIntent('Where did I put the invoice').topic,'bookmark-find');
  assert.deepEqual(parseIntent('Show my saved places'),{type:'help',topic:'bookmark-list'});
  assert.notEqual(parseIntent('Where is my phone').topic,'bookmark-find');assert.equal(parseIntent('Where is the nearest pharmacy').type,'search');
  assert.equal(parseIntent('Save this').type,'keys');assert.equal(parseIntent('Find my saved design references').type,'bookmark-search');
});
test('a saved place keeps the thing’s own name, the app, and a browser page’s address from local history',()=>{
  const win={title:'Pricing 2027 – Google Sheets - Google Chrome',app:'chrome'};
  const url=sb.pageFor(win.title,[{url:'https://docs.google.com/x',title:'Pricing 2027 – Google Sheets',at:5},{url:'https://old',title:'Pricing 2027 – Google Sheets',at:1},{url:'https://other',title:'Inbox',at:9}]);
  assert.equal(url,'https://docs.google.com/x');
  const b=sb.makeBookmark({window:win,url,now:1000});assert.deepEqual(b,{title:'Pricing 2027 – Google Sheets',app:'Chrome',proc:'chrome',url:'https://docs.google.com/x',at:1000});
  assert.equal(sb.coreTitle('Report.docx - Word'),'Report.docx');
  assert.throws(()=>sb.makeBookmark({window:null}),/couldn’t tell which window/);
  assert.equal(sb.makeBookmark({window:win,url:'javascript:alert(1)'}).url,undefined);
});
test('finding is by the person’s own words, newest best match first; saving the same thing twice keeps one',()=>{
  let list=[];list=sb.addBookmark(list,{title:'Pricing 2027 – Google Sheets',app:'Chrome',at:1});list=sb.addBookmark(list,{title:'Holiday photos',app:'File Explorer',at:2});list=sb.addBookmark(list,{title:'Pricing 2027 – Google Sheets',app:'Chrome',at:3});
  assert.equal(list.length,2);assert.equal(sb.findBookmarks(list,'pricing')[0].at,3);assert.equal(sb.findBookmarks(list,'that photo thing')[0].title,'Holiday photos');assert.deepEqual(sb.findBookmarks(list,'tax'),[]);
  assert.equal(sb.cleanBookmarks([{title:'x',app:'y',at:1,url:'file:///c'}]).length,0);
  assert.match(sb.describe({title:'Holiday photos',app:'File Explorer',at:0},2*3600000),/^“Holiday photos” in File Explorer, saved 2 h ago$/);
});
