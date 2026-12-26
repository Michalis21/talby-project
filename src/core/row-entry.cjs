'use strict';
// “Enter all of these from what I copied” (CAT-A663, signature). Copy rows from a spreadsheet, open any form, and Talby types
// every row in, reads each box back and presses the form's Add or Save button. Row 1 is typed first and nothing is pressed
// until “enter them all”. All of it happens on this PC: no AI, nothing sent anywhere by Talby.
const {kindOf}=require('./blind-fill.cjs');
const fold=t=>String(t||'').toLowerCase().replace(/\s+/g,' ').trim();
const MAX_ROWS=200;
const ASK=/^(?:(?:hey |ok |okay )?(?:talby|tabby)[,:]? )?(?:(?:can|could) you )?(?:please )?(?:enter|type in|type|add|fill(?: in)?|put in) (?:all (?:of )?(?:these|them|the rows|those)|every row|each row|these rows|the (?:copied )?(?:rows|list|table))(?: (?:in|into) (?:this|the) (?:form|app|page))?(?: (?:from|with) (?:what i(?: just)? copied|(?:the |my )?clipboard))?(?:,? please)?[.!]*$/i;
const GO=/^(?:(?:yes|ok|okay)[, ]+)?(?:enter|add|do) (?:them all|the rest)(?:,? please)?[.!]*$/i;
const parse=text=>{const t=String(text||'').replace(/\s+/g,' ').trim();return GO.test(t)?'go':ASK.test(t)?'start':null;};
// Only a button that keeps what was typed; never one that sends, submits, pays or orders.
const SAVES=/^(?:add|save|add (?:row|item|contact|entry|record|another|new)|save (?:and|&) (?:new|next|add another)|next record)$/i;
const PRIVATE=/password|passcode|\bpin\b|card|cvv|cvc|security code|iban|account (?:no|number)/i;
function table(text){
  const lines=String(text||'').replace(/\r/g,'').split('\n').filter(l=>l.trim()).slice(0,MAX_ROWS+1);
  if(lines.length<2)return null;
  const sep=lines[0].includes('\t')?'\t':lines[0].includes(';')?';':',';
  const cells=l=>sep==='\t'?l.split('\t').map(c=>c.trim()):[...l.matchAll(new RegExp(`(?:^|${sep})\\s*(?:"((?:[^"]|"")*)"|([^${sep}]*))`,'g'))].map(m=>(m[1]?.replace(/""/g,'"')??m[2]).trim());
  const head=cells(lines[0]),rows=lines.slice(1).map(cells);
  return head.length>1||rows.length?{head,rows}:null;
}
// Which column goes in which box, by the same names blind fill knows.
function plan(items,text){
  const data=table(text);
  if(!data)return {error:'Copy the rows first, with their headings on top (select them in your spreadsheet and copy).'};
  const boxes=items.filter(i=>i.kind==='Edit'&&i.name.trim()&&i.bounds),columns=[],used=new Set();
  data.head.forEach((name,c)=>{if(PRIVATE.test(name))return;const box=boxes.find(b=>!used.has(b)&&kindOf(b.name)===kindOf(name));if(box){used.add(box);columns.push({c,box});}});
  if(!columns.length)return {error:'None of your headings match a box on this form. The headings should be named like the boxes.'};
  const save=items.filter(i=>i.kind==='Button'&&SAVES.test(i.name.trim()));
  return {columns,rows:data.rows,save:save.length===1?save[0]:null};
}
const centre=b=>({x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)});
// One row into its boxes, each read back. Only an empty box, or one already holding this very value, is touched.
async function fillRow({window,columns,row,read,click,type}){
  for(const {c,box} of columns){
    const value=row[c]||'';if(!value)continue;
    const at=centre(box.bounds),before=await read(at);
    if(before.window?.handle!==window.handle||before.element?.kind!=='Edit')return `“${box.name}” is no longer where it was`;
    const held=before.element.value;
    if(fold(held)===fold(value))continue;
    if(held&&fold(held)!==fold(box.name))return `“${box.name}” already holds something else`;
    await click(box,window.handle);await type(value);
    if(fold((await read(at)).element?.value)!==fold(value))return `“${box.name}” didn’t read back as typed`;
  }
  return '';
}
async function run({window,plan:p,go=false,read,click,type,wait,signal,say=()=>{}}){
  const n=p.rows.length,names=p.columns.map(x=>`“${x.box.name}”`).join(', ');
  if(!go){
    const why=await fillRow({window,columns:p.columns,row:p.rows[0],read,click,type});
    if(why)return {done:0,message:`I stopped on row 1: ${why}. Nothing was saved.`};
    return {done:0,ready:Boolean(p.save),message:p.save?`Row 1 of ${n} is typed into ${names}. Have a look. Say “enter them all” and I’ll press “${p.save.name}” and do the rest.`:`Row 1 of ${n} is typed into ${names}. I don’t see an Add or Save button here, so I won’t press anything.`};
  }
  let done=0,why='';
  for(const row of p.rows){
    signal?.throwIfAborted?.();say(`Row ${done+1} of ${n}…`);
    why=await fillRow({window,columns:p.columns,row,read,click,type});if(why)break;
    await click(p.save,window.handle);await wait(150);
    // Saved means the form let the row go; if it still sits there, the form refused it and nothing more is typed.
    const first=p.columns.find(x=>row[x.c]);
    if(first&&fold((await read(centre(first.box.bounds))).element?.value)===fold(row[first.c])&&!(await wait(600),fold((await read(centre(first.box.bounds))).element?.value)!==fold(row[first.c]))){why=`the form didn’t accept it after “${p.save.name}”`;break;}
    done++;
  }
  return {done,message:why?`Saved ${done} of ${n} rows. I stopped on row ${done+1}: ${why}.`:`Saved all ${n} rows, each box read back before pressing “${p.save.name}”. No AI, and nothing left your PC.`};
}
module.exports={parse,table,plan,run,SAVES};
