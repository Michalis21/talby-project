'use strict';
// Renders an answer's plain text as readable blocks: paragraphs, bulleted and numbered lists,
// and **bold** runs. It only ever creates elements and text nodes, never HTML, so model
// output cannot inject markup. The full text stays available as textContent for copying.
(function(root,factory){const value=factory();if(typeof module==='object'&&module.exports)module.exports=value;else root.TalbyRich=value;})(typeof window!=='undefined'?window:globalThis,()=>{
  const BULLET=/^\s*[-*•]\s+(.*)$/u,NUMBER=/^\s*(\d{1,3})[.)]\s+(.*)$/u;
  // Returns [{type:'p',lines:[...]},{type:'ul'|'ol',items:[...],start}].
  function blocks(value){
    const out=[];let current=null;
    for(const raw of String(value||'').replace(/\r\n?/g,'\n').split('\n')){
      const line=raw.replace(/\s+$/u,'');
      if(!line.trim()){current=null;continue;}
      const bullet=line.match(BULLET),number=line.match(NUMBER);
      if(bullet||number){
        const type=bullet?'ul':'ol',text=bullet?bullet[1]:number[2];
        if(!current||current.type!==type){current={type,items:[],start:number?Number(number[1]):1};out.push(current);}
        current.items.push(text);continue;
      }
      if(current&&current.type!=='p'&&/^\s{2,}\S/u.test(raw)){current.items[current.items.length-1]+=' '+line.trim();continue;}
      if(!current||current.type!=='p'){current={type:'p',lines:[]};out.push(current);}
      current.lines.push(line);
    }
    return out;
  }
  function inline(doc,parent,text){
    const parts=String(text).split(/(\*\*[^*\n]+\*\*)/u);
    for(const part of parts){
      if(!part)continue;
      if(/^\*\*[^*\n]+\*\*$/u.test(part)){const strong=doc.createElement('strong');strong.textContent=part.slice(2,-2);parent.append(strong);}
      else parent.append(doc.createTextNode(part));
    }
  }
  // Plain sentences stay a single text node, so short answers and streaming stay cheap.
  function isPlain(value){const text=String(value||'');return !/\n/u.test(text)&&!/\*\*[^*\n]+\*\*/u.test(text)&&!BULLET.test(text)&&!NUMBER.test(text);}
  function render(element,value){
    const doc=element.ownerDocument;
    if(isPlain(value)){if(element.childElementCount||element.textContent!==String(value||''))element.textContent=String(value||'');element.classList.remove('rich');return;}
    const fragment=doc.createDocumentFragment();
    for(const block of blocks(value)){
      if(block.type==='p'){const p=doc.createElement('p');block.lines.forEach((line,i)=>{if(i)p.append(doc.createElement('br'));inline(doc,p,line);});fragment.append(p);continue;}
      const list=doc.createElement(block.type);if(block.type==='ol'&&block.start!==1)list.start=block.start;
      for(const item of block.items){const li=doc.createElement('li');inline(doc,li,item);list.append(li);}
      fragment.append(list);
    }
    element.replaceChildren(fragment);element.classList.add('rich');
  }
  return {blocks,render,isPlain};
});
