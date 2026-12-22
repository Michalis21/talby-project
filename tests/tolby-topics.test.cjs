'use strict';
const test=require('node:test'),assert=require('node:assert');
const T=require('../src/core/tolby-topics.cjs'),S=require('../src/core/scheduled.cjs'),{parseIntent}=require('../src/core/intent.cjs'),{validateAction}=require('../src/core/action-registry.cjs');
const H=3600000,NOW=Date.UTC(2026,11,22,10);
const item=(title,source,h)=>`<item><title>${title} - ${source}</title><link>https://news.example.com/${encodeURIComponent(source+title.length)}</link><pubDate>${new Date(NOW-h*H).toUTCString()}</pubDate><source url="https://x.example.com">${source}</source></item>`;
const rss=list=>'<rss><channel>'+list.join('')+'</channel></rss>';
const NOISE=['opens a museum in Lisbon','hires a new finance chief','sells its old factory building','sponsors the winter marathon','publishes yearly safety figures','moves its office to Bristol','wins a design award in Oslo'].map((x,i)=>item('Zebrakite '+x,'Paper'+i,20+i));
const look=(list,state,now=NOW)=>T.check({topic:'Zebrakite',xml:rss(list),state,now});

test('following a topic is understood in everyday words, with a cadence, and passes the action check',()=>{
  for(const [say,topic,interval] of [['Follow news about SpaceX','SpaceX','hourly'],['Tolby, follow SpaceX','SpaceX','hourly'],['Keep an eye on the news about the Greek elections','Greek elections','hourly'],['Tell me when there’s news about Apple','Apple','hourly'],['track OpenAI in the news every day','OpenAI','daily'],['Tolby, keep me updated on the World Cup daily','World Cup','daily']]){
    const r=parseIntent(say);assert.deepEqual(r,{type:'schedule',op:'watch-topic',topic,interval},say);assert.doesNotThrow(()=>validateAction(r));}
  assert.deepEqual(parseIntent('Stop following SpaceX'),{type:'schedule',op:'stop',match:'SpaceX'});
  assert.equal(parseIntent('What are you following?').op,'list');assert.equal(parseIntent('Tolby, what’s waiting?').topic,'tolby-topic-waiting');
});
test('other requests keep their meaning, and a personal topic is refused before anything is sent',()=>{
  for(const say of ['follow this link','Tolby, follow this','follow the instructions','Track my order','Watch news on youtube','Follow @nasa on twitter'])assert.notEqual(parseIntent(say).op,'watch-topic',say);
  assert.equal(parseIntent('Watch https://a.com and tell me when it changes').op,'watch');assert.equal(parseIntent('Watch my Downloads folder').op,'watch-folder');
  assert.match(parseIntent('Follow news about my boss').message,/looks personal/);
  assert.throws(()=>S.runSchedule({type:'schedule',op:'watch-topic',topic:'my doctor',interval:'hourly'},{schedules:[]}),/personal/);
  assert.throws(()=>S.validateScheduleStep({type:'schedule',op:'watch-topic',topic:'a\u0000b',interval:'hourly'}));
});
test('a topic is saved, listed, not doubled, found by name, due at once and then every hour',()=>{
  const now=new Date(NOW),a=S.runSchedule(parseIntent('Follow news about SpaceX'),{schedules:[],now});assert.match(a.message,/more than one outlet/);
  assert.equal(S.cleanSchedules(a.schedules).length,1);assert.equal(S.runSchedule(parseIntent('Follow news about spacex'),{schedules:a.schedules,now}).unchanged,true);
  assert.match(S.runSchedule({type:'schedule',op:'list'},{schedules:a.schedules,now}).message,/1\. following news on SpaceX \(every hour\)/);
  const d=S.dueSchedules(a.schedules,now);assert.equal(d.due.length,1);assert.equal(d.schedules[0].next,NOW+H);
  assert.equal(S.runSchedule(parseIntent('Stop following SpaceX'),{schedules:a.schedules,now}).schedules.length,0);
  let list=[];for(let i=0;i<T.LIMITS.topics;i++)list=S.runSchedule({type:'schedule',op:'watch-topic',topic:'Topic number'+i,interval:'daily'},{schedules:list,now}).schedules;
  assert.throws(()=>S.runSchedule({type:'schedule',op:'watch-topic',topic:'Kites',interval:'daily'},{schedules:list,now}),/can follow 10/);
});
test('a story waits for a second source, is told once, and a retelling stays quiet',()=>{
  const start=look(NOISE,null);assert.equal(start.first,true);assert.equal(start.stories.length,0);assert.match(T.message('Zebrakite',start,{now:NOW}),/^Following Zebrakite\. Nothing that two outlets agree on yet/);
  const one=[...NOISE,item('Zebrakite recalls electric scooters after battery fires','Reuters',2)],solo=look(one,start.state);
  assert.equal(solo.stories.length,0);assert.match(solo.waiting[0].title,/recalls electric scooters/);
  const two=[...one,item('Battery fires force Zebrakite scooter recall across Europe','BBC',1)],hit=look(two,solo.state);
  assert.equal(hit.stories.length,1);assert.equal(hit.stories[0].outlets,2);assert.match(T.message('Zebrakite',hit,{now:NOW}),/^News on Zebrakite, which you follow:\n1\. \[Battery fires .*\]\(https:.*\) — BBC · 1 h ago · ✓ 2 outlets$/);
  const later=[...two,item('Zebrakite scooters recalled across Europe after battery fires','CNN',0)];assert.equal(look(later,hit.state).stories.length,0);
});
test('the same text reprinted by sister sites is one source',()=>{
  const start=look(NOISE,null),t='Zebrakite names Oslo as home of its next research centre',r=look([...NOISE,item(t,'Herald East',1),item(t,'Herald West',1),item(t,'Herald North',1)],start.state);
  assert.equal(r.stories.length,0);assert.match(T.describeWaiting([{topic:'Zebrakite',waiting:r.waiting}],{now:NOW}),/one source so far/);
});
test('a quiet topic still reaches you: one unconfirmed story a day, marked as such',()=>{
  const start=look([],null);assert.match(T.message('Zebrakite',start,{now:NOW}),/new in the last two days/);
  const a=item('Zebrakite opens a museum in Lisbon','Paper',3),b=item('Finance chief leaves Zebrakite','Gazette',2),r=look([a],start.state);
  assert.equal(r.stories.length,1);assert.match(T.message('Zebrakite',r,{now:NOW}),/one source so far/);
  const s=look([a,b],r.state);assert.equal(s.stories.length,0);assert.equal(s.waiting.length,1);
  assert.equal(look([a,b],s.state,NOW+24*H).stories.length,1,'the next day the waiting one may be told');
});
test('headlines that do not name the topic, and old ones, are ignored',()=>{
  assert.equal(T.names('Digital Nepal Framework stalls','Framework laptop'),false);assert.equal(T.names('SteamOS on the Framework Laptop 16','Framework laptop'),true);
  assert.equal(parseIntent('Follow news about AI').topic,'AI');assert.equal(T.names('New AI rules agreed in Brussels','AI'),true);assert.equal(T.names('Airline delays grow','AI'),false);
  assert.equal(look([item('Unrelated company does something','Paper',1),item('Zebrakite in the archive','Paper',90)],null).seen,0);
});
test('at most three updates a day per topic, and broken saved state never stops a check',()=>{
  const busy={...look(NOISE,null).state,count:3},r=look([...NOISE,item('Zebrakite recalls electric scooters after battery fires','Reuters',2),item('Battery fires force Zebrakite scooter recall','BBC',1)],busy);assert.equal(r.stories.length,0);
  assert.equal(T.cleanState('x'),null);const c=T.cleanState({told:[{title:'a',words:['b',3],at:1},{bad:1}],waiting:[{title:'t',link:'javascript:alert(1)'}],checkedAt:'no',count:-4});
  assert.equal(c.told.length,1);assert.deepEqual(c.told[0].words,['b']);assert.deepEqual(c.waiting,[]);assert.equal(c.checkedAt,0);assert.equal(c.count,0);
});
test('the morning brief carries what was told, can leave it out, and says truthfully what was looked up',()=>{
  const agent=require('../src/core/tolby-agent.cjs'),schedules=[{id:'a',kind:'topic',topic:'SpaceX'}],states={a:{told:[{title:'Booster caught',words:[],at:NOW,said:NOW,outlets:11},{title:'Baseline',words:[],at:NOW}]}};
  const news=T.headlines(schedules,states,{since:NOW-H});assert.equal(news.length,1);
  const text=agent.composeBrief({now:new Date(NOW),news});assert.match(text,/• News you follow: SpaceX, “Booster caught” \(11 outlets\)\./);assert.match(text,/Only the topics you follow were looked up online\.$/);
  const without=agent.composeBrief({now:new Date(NOW),news,skip:['news']});assert.doesNotMatch(without,/News you follow/);assert.match(without,/Nothing was sent anywhere\.$/);
  assert.match(agent.composeBrief({now:new Date(NOW),weather:'Athens: 14°'}),/Only your saved city was looked up online\.$/);
  assert.equal(parseIntent('Tolby, leave the news out of my brief').part,'news');
});
test('“what do you know about me?” lists followed topics with the words that remove them',()=>{
  const {describeKnows}=require('../src/core/tolby-knows.cjs');assert.match(describeKnows({topics:['SpaceX']}),/Topics you follow: SpaceX\..*Stop following SpaceX/);assert.match(describeKnows({}),/Topics you follow: none/);
});
