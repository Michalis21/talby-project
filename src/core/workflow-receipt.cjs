'use strict';
const {appKey,appMatchesProcess}=require('./app-catalog.cjs');

// Evaluate only two explicit integer operands. Never execute user text.
function parse(goal){
  const m=/^(?:please )?in calculator,? (?:switch to (scientific|standard)(?: mode)?(?:,| and) )?calculate (\d{1,6}) (plus|minus|times|multiplied by|divided by|[+*/-]) (\d{1,6}),? (?:and then|then|and) (?:open|launch) ([a-z ]{2,40})[.!]?$/i.exec(goal.trim());
  if(!m)return null;
  const [,mode,left,op,right,name]=m,a=Number(left),b=Number(right),target=appKey(name);
  const value=({plus:a+b,'+':a+b,minus:a-b,'-':a-b,times:a*b,'multiplied by':a*b,'*':a*b,'divided by':a/b,'/':a/b})[op.toLowerCase()];
  if(!target||target==='calculator'||!Number.isSafeInteger(value))return null;
  return {mode:mode?.toLowerCase(),value,target,left,right,operator:op.toLowerCase(),name};
}

function matchesMode(plan,window,labels){
  if(!window?.handle||!window.pid||!appMatchesProcess('calculator',window.app)||!labels)return false;
  const lines=labels.split(/\r?\n/).map(x=>x.trim());
  const header=plan.mode==='scientific'?/^(scientific (?:calculator )?mode|επιστημονική λειτουργία αριθμομηχανής)$/iu:
    /^(standard (?:calculator )?mode|τυπική λειτουργία αριθμομηχανής)$/iu;
  return !plan.mode||lines.some(x=>header.test(x));
}
function calculatorProof(plan,window,labels){
  if(!matchesMode(plan,window,labels))return false;
  const lines=labels.split(/\r?\n/).map(x=>x.trim());
  const displays=lines.map(x=>/^(?:Display is|Η οθόνη δείχνει)\s+(.+)$/iu.exec(x)?.[1]).filter(Boolean);
  if(displays.length!==1)return false;
  const raw=displays[0].replace('−','-');
  if(Math.abs(plan.value)>=1000&&raw===plan.value.toLocaleString('en-US'))return true;
  // Reject ambiguous decimal/group separators outside scientific notation.
  if(!/^-?\d+(?:[.,]\d+)?e[+-]?\d+$/i.test(raw)&&! /^-?\d+$/.test(raw))return false;
  return Number(raw.replace(',','.'))===plan.value;
}
// Use the real keypad when every required key is uniquely identifiable.
// In particular, Enter can repeat the focused button instead of pressing Equals.
function keypad(plan,screen,labels){
  if(!matchesMode(plan,screen.window,labels))return null;
  const digits=['zero|μηδέν','one|ένα','two|δύο','three|τρία','four|τέσσερα','five|πέντε','six|έξι','seven|εφτά|επτά','eight|οχτώ|οκτώ','nine|εννέα'];
  const op=/^(plus|\+)$/.test(plan.operator)?'plus|συν':/^(minus|-)$/.test(plan.operator)?'minus|πλην':
    /^(times|multiplied by|\*)$/.test(plan.operator)?'multiply by|πολλαπλασιασμός επί':'divide by|διαίρεση διά του';
  const keys=s=>[...s].map(d=>d+'|'+digits[d]);
  // Escape belongs to Talby's stop shortcut. Calculator toggles CE to C after clearing an entry.
  const steps=[];
  for(const name of [...keys(plan.left),op,...keys(plan.right),'equals|ισούται με']){
    const matches=screen.items.filter(x=>x.kind==='Button'&&x.ref&&name.split('|').includes(x.name.trim().toLowerCase()));
    if(matches.length!==1)return null;
    const {name:label,ref,kind}=matches[0];
    steps.push({do:'click',want:{name:label,ref,kind}});
  }
  return [...steps,{do:'open',name:plan.name}];
}
function clearKey(items,entry){
  const pattern=entry?/^(clear entry|απαλοιφή καταχώρησης)$/iu:/^(clear|απαλοιφή)$/iu;
  const found=items.filter(x=>x.kind==='Button'&&x.ref&&pattern.test(x.name.trim()));
  if(found.length!==1)return null;
  const {name,ref,kind}=found[0];
  return {do:'click',want:{name,ref,kind}};
}
module.exports={parse,calculatorProof,keypad,clearKey};
