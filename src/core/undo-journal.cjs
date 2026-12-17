'use strict';
// One "undo that" for everything Talby changed. After each action that changed something,
// Talby keeps how to put it back: the earlier copy of a saved list or setting, the previous
// volume or brightness, the clipboard text, or the file change. "Undo that" reverses the most
// recent one from the last 30 minutes, and only if nothing changed it again in the meantime.
// Actions that can't be reversed (opening an app, pressing keys in another app) are kept too,
// so "undo that" says plainly what Talby can't undo instead of undoing something older.
// Memory only: nothing here is saved, and it is cleared when Talby closes.

const MAX_AGE_MS=30*60*1000;
const MAX_ENTRIES=10;

const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const UNDO=/^(?:(?:no|oops|never ?mind)[,.!]? )?(?:please )?(?:undo|revert|reverse|take back|cancel and undo)(?: (?:that|it|this|what you (?:just )?did|your last (?:action|change|step)|the last (?:thing|action|change|step)(?: you did)?|that change|that last (?:one|change|action)))?(?: please)?$|^(?:take that back|put (?:it|that|everything) back(?: (?:how|the way) it was)?|change it back|go back to how it was)(?: please)?$|^αναιρεσε(?: (?:το|αυτο|την τελευταια (?:ενεργεια|αλλαγη)))?$|^(?:φερε το|επανεφερε το) (?:πισω|οπως ηταν)$/;

const NUMBER={two:2,three:3,four:4,five:5,'2':2,'3':3,'4':4,'5':5};
const AGAIN=/^(?:do (?:that|it|this) again|(?:please )?(?:try|run|go) (?:that|it|this) again|retry(?: that| it)?|try again|(?:and )?again|one more time|once more|same again|repeat the last (?:command|action|step)|do the same(?: thing)? again|redo(?: that| it)?|ξανα(?: κανε το)?|κανε το ξανα)$/;
const RECENT=/^(?:what (?:did|have) (?:you|talby) (?:just )?(?:do|done)|what (?:did|have) you (?:just )?changed?|show (?:me )?(?:what you (?:just )?did|your recent (?:actions|changes)|recent actions)|what have you done (?:so far|recently))$/;
function parseUndoCommand(request){
  if(typeof request!=='string')return null;
  const t=fold(request).replace(/^(?:hey |ok |okay )?talby[,!]?\s*/,'').replace(/[.!?]+$/,'').replace(/\s+/g,' ').trim();
  if(!t||t.length>80)return null;
  if(UNDO.test(t))return {type:'undo'};
  const m=/^undo (?:the )?last (two|three|four|five|[2-5]) (?:things|changes|actions|steps)$/.exec(t);
  if(m)return {type:'undo',count:NUMBER[m[1]]};
  if(AGAIN.test(t))return {type:'undo',op:'again'};
  if(RECENT.test(t))return {type:'undo',op:'list'};
  return null;
}
function validateUndoStep(step){
  if(!step||step.type!=='undo')return null;
  if(Object.keys(step).some(k=>!['type','op','count'].includes(k)))throw new Error('“Undo that” takes no details.');
  if(step.op!==undefined&&!['again','list'].includes(step.op))throw new Error('Unknown undo request.');
  if(step.count!==undefined&&(step.op!==undefined||!Number.isInteger(step.count)||step.count<1||step.count>5))throw new Error('Talby can undo up to 5 changes at once.');
  return {type:'undo',...(step.op?{op:step.op}:{}),...(step.count?{count:step.count}:{})};
}

// Snapshot of saved fields, compared as JSON so a later change is noticed.
function snapshot(db,fields){const out={};for(const f of fields)out[f]=JSON.stringify(db[f]??null);return out;}
function changedFields(before,db,fields){
  const out={};
  for(const f of fields){const now=JSON.stringify(db[f]??null);if(now!==before[f])out[f]={before:JSON.parse(before[f]),after:now};}
  return Object.keys(out).length?out:null;
}

// A short label from the action's own reply: its first sentence, at most 90 characters.
function labelFrom(message,fallback){
  const first=String(message||'').split('\n')[0].trim();
  const sentence=(first.match(/^.*?[.!?](?=\s|$)/)||[first])[0].trim();
  const text=sentence||fallback||'the last change';
  return text.length>90?text.slice(0,89).trimEnd()+'…':text;
}

class UndoJournal{
  constructor({now=()=>Date.now()}={}){this.now=now;this.entries=[];}
  // entry: {label, run?: async () => message, undoable?: false, hint?}
  record(entry){
    if(!entry||!entry.label)return;
    this.entries.push({...entry,at:this.now()});
    if(this.entries.length>MAX_ENTRIES)this.entries.shift();
  }
  fresh(){const cut=this.now()-MAX_AGE_MS;this.entries=this.entries.filter(e=>e.at>=cut);return this.entries;}
  peek(){const list=this.fresh();return list[list.length-1]||null;}
  take(){const e=this.peek();if(e)this.entries.pop();return e;}
  recent(){return [...this.fresh()].reverse();}
  clear(){this.entries=[];}
}

module.exports={UndoJournal,parseUndoCommand,validateUndoStep,snapshot,changedFields,labelFrom,MAX_AGE_MS};
