'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {render,isPlain,safeLink}=require('../src/ui/rich-text.js');
// A tiny stand-in for the DOM: enough to see which nodes render() creates.
function fakeDoc(){
  const node=(tag)=>({tag,children:[],attrs:{},dataset:{},classList:{add(){},remove(){}},append(...c){this.children.push(...c);},setAttribute(k,v){this.attrs[k]=v;},replaceChildren(...c){this.children=c;},get childElementCount(){return this.children.length;},
    set textContent(v){this.children=[{text:String(v)}];},get textContent(){return this.children.map(c=>c.text??c.textContent).join('');}});
  const doc={createElement:tag=>{const n=node(tag);n.ownerDocument=doc;return n;},createTextNode:text=>({text}),createDocumentFragment:()=>node('#fragment')};
  return doc;
}
const find=(n,tag,out=[])=>{if(n.tag===tag)out.push(n);for(const c of n.children||[])find(c,tag,out);return out;};

test('labelled web links in answers become real links with their site as a hint',()=>{
  const doc=fakeDoc(),el=doc.createElement('div');el.ownerDocument=doc;
  render(el,'1. [How AI agents work](https://www.example.test/ai) — example.test · Saturday\n2. **Bold** and [News](http://news.test/x)');
  const links=find(el,'a');
  assert.equal(links.length,2);
  assert.equal(links[0].href,'https://www.example.test/ai');assert.equal(links[0].textContent,'How AI agents work');assert.equal(links[0].title,'example.test');
  assert.equal(links[0].dataset.external,'true');assert.equal(links[0].rel,'noreferrer noopener');
  assert.equal(find(el,'strong')[0].textContent,'Bold');
});

test('anything that is not a plain web address stays text',()=>{
  for(const href of ['javascript:alert(1)','file:///C:/x','https://user:pw@example.test/','https://exa mple.test/'])assert.equal(safeLink(href),null,href);
  const doc=fakeDoc(),el=doc.createElement('div');el.ownerDocument=doc;
  render(el,'See [this](javascript:alert(1)) and [that](https://user:pw@example.test/)\nok');
  assert.equal(find(el,'a').length,0);
  assert.match(el.children.map(c=>JSON.stringify(c)).join(''),/javascript:alert/);
});

test('a single line with a link is rendered rich, plain sentences stay a single text node',()=>{
  assert.equal(isPlain('Opened [Docs](https://docs.example.test/) for you.'),false);
  assert.equal(isPlain('Timer set for 5 minutes.'),true);
});

test('a list made only of news stories becomes cards with outlet, time and a check badge; mixed lists stay plain',()=>{
  const doc=fakeDoc(),el=doc.createElement('div');el.ownerDocument=doc;
  render(el,'**Latest on X** (Google News, 2 stories)\n\n1. [One](https://a.test/1) — Reuters · 1 h ago · ✓ 3 outlets\n2. [Two](https://b.test/2) — BBC · 2 days ago');
  const cls=n=>(n.className||'');const all=(n,out=[])=>{out.push(n);for(const c of n.children||[])all(c,out);return out;};
  const nodes=all(el);
  assert.equal(nodes.filter(n=>cls(n)==='story').length,2);
  assert.equal(nodes.filter(n=>cls(n)==='story-check').length,1);
  assert.equal(nodes.find(n=>cls(n)==='story-check').textContent,'✓ 3 outlets');
  assert.equal(nodes.filter(n=>cls(n)==='story-title')[1].href,'https://b.test/2');
  const mixed=doc.createElement('div');mixed.ownerDocument=doc;
  render(mixed,'1. [One](https://a.test/1) — Reuters · 1 h ago\n2. plain item');
  assert.equal(all(mixed).filter(n=>cls(n)==='story').length,0);
  const unsafe=doc.createElement('div');unsafe.ownerDocument=doc;
  render(unsafe,'1. [A](https://a.test/1) — X\n2. [B](https://u:p@b.test/2) — Y');
  assert.equal(all(unsafe).filter(n=>cls(n)==='story').length,0);
});
