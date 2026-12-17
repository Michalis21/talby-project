'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parseNewsCommand,runNews,parseFeed,cluster,feedUrl}=require('../src/core/news.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');

const rss=items=>`<?xml version="1.0"?><rss><channel><title>x</title>${items.map(i=>`<item><title>${i.t}</title><link>${i.l||'https://news.example.org/'+encodeURIComponent(i.t)}</link><pubDate>${i.d||'Wed, 16 Dec 2026 17:00:00 GMT'}</pubDate><source url="https://x">${i.s}</source></item>`).join('')}</channel></rss>`;
const NOW=Date.parse('Wed, 16 Dec 2026 18:00:00 GMT');
const ok=xml=>async()=>({ok:true,text:async()=>xml});

test('news requests are parsed, personal and vague ones are not',()=>{
  assert.deepEqual(interpretRequest('What is the latest news on OpenAI?'),{type:'news',topic:'OpenAI'});
  assert.deepEqual(interpretRequest('top news'),{type:'news',topic:''});
  assert.deepEqual(interpretRequest('What’s the latest on Nvidia'),{type:'news',topic:'Nvidia'});
  assert.deepEqual(interpretRequest('what happened in the news today'),{type:'news',topic:''});
  assert.equal(parseNewsCommand('what is the latest news about my day'),null);
  assert.equal(parseNewsCommand('what is happening'),null);
  assert.equal(parseNewsCommand('the news feed algorithm'),null);
});
test('headlines from different outlets merge into one story with an outlet count',async()=>{
  const xml=rss([
    {t:'OpenAI releases new model for developers - Reuters',s:'Reuters'},
    {t:'OpenAI releases new model for developers - The Verge',s:'The Verge',d:'Wed, 16 Dec 2026 16:30:00 GMT'},
    {t:'OpenAI new model for developers released today - BBC',s:'BBC',d:'Wed, 16 Dec 2026 16:00:00 GMT'},
    {t:'Rumour: something else entirely - Blog',s:'Blog',d:'Wed, 16 Dec 2026 12:00:00 GMT'}]);
  const items=parseFeed(xml);assert.equal(items.length,4);assert.equal(items[0].title,'OpenAI releases new model for developers');
  const stories=cluster(items);assert.equal(stories.length,2);assert.equal(stories[0].outlets.length,3);
  const r=await runNews({type:'news',topic:'OpenAI'},{fetch:ok(xml),now:NOW});
  assert.match(r.message,/^\*\*Latest on OpenAI\*\* \(Google News, 2 stories\)/);assert.match(r.message,/\[OpenAI releases new model for developers\]\(https:\/\//);
  assert.match(r.message,/✓ 3 outlets/);assert.match(r.message,/Reuters · 1 h ago/);assert.match(r.message,/one outlet so far/);
  assert.equal(r.evidence.method,'google-news-rss');
});
test('the topic is the only thing sent, and it is URL-encoded',()=>{
  assert.equal(feedUrl('a b&c'),'https://news.google.com/rss/search?q=a%20b%26c&hl=en-US&gl=US&ceid=US:en');
  assert.match(feedUrl(''),/^https:\/\/news\.google\.com\/rss\?/);
});
test('offline, empty and personal cases give a way forward',async()=>{
  await assert.rejects(runNews({type:'news',topic:'OpenAI'},{fetch:async()=>{throw new Error('offline');}}),/couldn’t reach Google News.*Search the web for OpenAI/s);
  const none=await runNews({type:'news',topic:'zzqq'},{fetch:ok(rss([])),now:NOW});assert.match(none.message,/no recent stories/);assert.equal(none.evidence.state,'unchanged');
  await assert.rejects(runNews({type:'news',topic:'my password is hunter2'},{fetch:ok(rss([]))}),/personal/);
});
test('headlines never keep markup, even nested or entity-encoded',()=>{
  const feed=t=>`<rss><channel><item><title>${t}</title><link>https://example.com/a</link><pubDate>Wed, 17 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>`;
  for(const t of['Hi <scr<script>ipt>alert(1)</scr</script>ipt> there','Hi &lt;script&gt;alert(1)&lt;/script&gt; there','Hi &lt;scr&lt;script&gt;ipt&gt;x there','Hi <![CDATA[<b>bold</b>]]> there']){
    const [item]=parseFeed(feed(t));assert.ok(item,t);assert.doesNotMatch(item.title,/[<>]/,t);assert.doesNotMatch(item.title,/<script/i,t);
  }
  assert.equal(parseFeed(feed('Fish &amp; Chips'))[0].title,'Fish & Chips');
});
