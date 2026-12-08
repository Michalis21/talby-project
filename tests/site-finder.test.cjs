'use strict';
// "Open the website where I manage my projects": bookmarks are read locally and a site opens only when one clearly fits.
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path');
const {parseIntent}=require('../src/core/intent.cjs');
const {readBookmarks,rank,runSiteFind,validateSiteFindStep}=require('../src/core/site-finder.cjs');
const {validateActionResult}=require('../src/core/action-registry.cjs');

test('described sites are recognised without taking over named sites and apps',()=>{
  assert.deepEqual(parseIntent('Open the website where I manage my projects.'),{type:'site-find',description:'i manage my projects'});
  assert.deepEqual(parseIntent('open the site I use for invoices'),{type:'site-find',description:'invoices'});
  assert.deepEqual(parseIntent('Open my project management site'),{type:'site-find',description:'project management'});
  assert.equal(parseIntent('Go to the page where I check my grades').type,'site-find');
  for(const text of ['Open YouTube','Open trello.com','Open the website','Open Spotify','Open my email'])assert.notEqual(parseIntent(text).type,'site-find',text);
  assert.throws(()=>validateSiteFindStep({type:'site-find',description:'x'.repeat(121)}),/Describe the website/);
  assert.throws(()=>validateSiteFindStep({type:'site-find',description:'projects',url:'https://evil.example'}),/Describe the website/);
});

const BOOKMARKS=[
  {title:'Board - Talby launch | Trello',url:'https://trello.com/b/abc/talby',folder:'Work',browser:'Chrome'},
  {title:'Inbox (3) - Gmail',url:'https://mail.google.com/mail/u/0/',folder:'',browser:'Chrome'},
  {title:'GitHub',url:'https://github.com/',folder:'Dev',browser:'Edge'},
  {title:'Moodle - My courses',url:'https://moodle.uni.gr/my',folder:'',browser:'Chrome'},
  {title:'Asana - My tasks',url:'https://app.asana.com/0/home',folder:'Work',browser:'Chrome'},
  {title:'Asana project two',url:'https://app.asana.com/0/123',folder:'Work',browser:'Chrome'}
];

test('bookmarks are ranked by purpose and words, one entry per site',()=>{
  assert.deepEqual(rank('check my grades',BOOKMARKS).matches.map(m=>m.host),['moodle.uni.gr']);
  assert.deepEqual(rank('read my mail',BOOKMARKS).matches.map(m=>m.host),['mail.google.com']);
  const projects=rank('manage my projects',BOOKMARKS).matches.map(m=>m.host);
  assert.deepEqual(projects.sort(),['app.asana.com','trello.com']);
  assert.deepEqual(rank('bake bread',BOOKMARKS).matches,[]);
});

test('one clear fit opens; several are listed; none names common choices and opens nothing',async()=>{
  const opened=[];const open=async url=>{opened.push(url);};
  const one=await runSiteFind({type:'site-find',description:'check my grades'},{bookmarks:async()=>BOOKMARKS,open});
  assert.deepEqual(opened,['https://moodle.uni.gr/my']);assert.match(one.message,/^Opened Moodle - My courses \(moodle\.uni\.gr\) from your Chrome bookmarks\./);
  validateActionResult('site-find',one,{type:'site-find',description:'check my grades'});
  const several=await runSiteFind({type:'site-find',description:'manage my projects'},{bookmarks:async()=>BOOKMARKS,open});
  assert.equal(opened.length,1,'a close call opens nothing');assert.match(several.message,/A few of your bookmarks fit/);assert.match(several.message,/1\. .+\n2\. /);
  validateActionResult('site-find',several,{type:'site-find',description:'manage my projects'});
  const none=await runSiteFind({type:'site-find',description:'manage my projects'},{bookmarks:async()=>[],open});
  assert.equal(opened.length,1);assert.match(none.message,/didn’t find a bookmark/);assert.match(none.message,/Trello, Asana, Notion/);assert.match(none.message,/found none/);
});

test('Chrome, Edge and Brave bookmarks are read from every profile, http(s) only',async()=>{
  const root='C:\\Users\\x\\AppData\\Local';
  const files={
    [path.join(root,'Google/Chrome/User Data','Default','Bookmarks')]:JSON.stringify({roots:{bookmark_bar:{type:'folder',name:'Bar',children:[{type:'url',name:'Trello',url:'https://trello.com/'},{type:'url',name:'Script',url:'javascript:alert(1)'},{type:'folder',name:'Work',children:[{type:'url',name:'Jira',url:'https://acme.atlassian.net/'}]}]}}}),
    [path.join(root,'Microsoft/Edge/User Data','Profile 2','Bookmarks')]:JSON.stringify({roots:{other:{type:'folder',children:[{type:'url',name:'Trello again',url:'https://trello.com/'},{type:'url',name:'GitHub',url:'https://github.com/'}]}}})
  };
  const dirs={[path.join(root,'Google/Chrome/User Data')]:['Default','System Profile'],[path.join(root,'Microsoft/Edge/User Data')]:['Profile 2']};
  const fs={readdir:async dir=>{if(!dirs[dir])throw new Error('missing');return dirs[dir].map(name=>({name,isDirectory:()=>true}));},readFile:async file=>{if(!(file in files))throw new Error('missing');return files[file];}};
  const found=await readBookmarks({localAppData:root,fs});
  assert.deepEqual(found.map(b=>[b.title,b.browser,b.folder]),[['Trello','Chrome','Bar'],['Jira','Chrome','Work'],['GitHub','Edge','']]);
  assert.deepEqual(await readBookmarks({localAppData:null,fs}),[]);
});

test('bookmark search lists matches by title, site and folder, and opens nothing',async()=>{
  const {runBookmarkSearch}=require('../src/core/site-finder.cjs');
  assert.deepEqual(parseIntent('Find my saved design references.'),{type:'bookmark-search',query:'design references'});
  assert.deepEqual(parseIntent('Search my bookmarks for recipes'),{type:'bookmark-search',query:'recipes'});
  assert.deepEqual(parseIntent('Show my bookmarks about AI'),{type:'bookmark-search',query:'ai'});
  // Files keep their own search.
  assert.equal(parseIntent('find my saved documents').type,'files');assert.equal(parseIntent('find my files about taxes').type,'files');
  const marks=[{title:'Dribbble - inspiration',url:'https://dribbble.com/',folder:'Design references',browser:'Chrome'},{title:'Figma files',url:'https://figma.com/files',folder:'Work',browser:'Chrome'},{title:'Pasta recipe',url:'https://food.com/pasta',folder:'Recipes',browser:'Edge'}];
  const r=await runBookmarkSearch({type:'bookmark-search',query:'design references'},{bookmarks:async()=>marks});
  assert.match(r.message,/^2 bookmarks match “design references”:\n1\. Dribbble - inspiration — dribbble\.com · Design references\n2\. Figma files — figma\.com · Work\nSay “open dribbble\.com”/);
  validateActionResult('bookmark-search',r,{type:'bookmark-search',query:'design references'});
  const none=await runBookmarkSearch({type:'bookmark-search',query:'astronomy'},{bookmarks:async()=>marks});
  assert.match(none.message,/None of your 3 bookmarks match “astronomy”/);
  const empty=await runBookmarkSearch({type:'bookmark-search',query:'recipes'},{bookmarks:async()=>[]});
  assert.match(empty.message,/found none/);
});

test('Greek descriptions map to the same purposes as English ones',()=>{
  const {rank}=require('../src/core/site-finder.cjs');
  const list=[{title:'Team board',url:'https://trello.com/b/x',folder:'Work',browser:'Chrome'},{title:'My bank',url:'https://www.revolut.com/',folder:'Home',browser:'Edge'}];
  assert.equal(rank('οργανωνω τα εργα μου',list).matches[0].title,'Team board');
  assert.equal(rank('πληρωμες',list).purpose,'money');
  assert.equal(rank('το ημερολογιο μου',[]).purpose,'calendar');
});
