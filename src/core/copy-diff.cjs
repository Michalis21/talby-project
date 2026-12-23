// "What changed between the two things I copied?": copy the old version, copy the new one, ask.
// Word by word on this PC, so a moved price or a slipped-in "not" cannot hide (CAT-A635).
const SHOWN=8;
const short=words=>{const t=words.join(' ');return t.length>80?t.slice(0,77)+'…':t;};
function changes(before,after){
  const a=String(before).split(/\s+/).filter(Boolean),b=String(after).split(/\s+/).filter(Boolean);
  // Longest run of shared words, filled from the end so the walk below reads forwards.
  const width=b.length+1,len=new Uint16Array((a.length+1)*width);
  for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--)len[i*width+j]=a[i]===b[j]?len[(i+1)*width+j+1]+1:Math.max(len[(i+1)*width+j],len[i*width+j+1]);
  const hunks=[];let i=0,j=0,hunk=null,last='';
  while(i<a.length||j<b.length){
    if(i<a.length&&j<b.length&&a[i]===b[j]){last=a[i];hunk=null;i++;j++;continue;}
    if(!hunk)hunks.push(hunk={removed:[],added:[],after:last});
    if(j>=b.length||i<a.length&&len[(i+1)*width+j]>=len[i*width+j+1])hunk.removed.push(a[i++]);else hunk.added.push(b[j++]);
  }
  return {hunks,shared:len[0],total:Math.max(a.length,b.length)};
}
function describeChanges(before,after){
  const {hunks,shared,total}=changes(before,after);
  if(!hunks.length)return 'The two copies are the same, word for word.';
  if(total>=8&&shared/total<0.3)return 'These look like two different texts, not two versions of one. Copy the old version, then the new one, and ask again.';
  const where=h=>h.after?` after “${h.after}”`:' at the start';
  const line=h=>h.removed.length&&h.added.length?`• “${short(h.removed)}” → “${short(h.added)}”`:h.added.length?`• added “${short(h.added)}”${where(h)}`:`• removed “${short(h.removed)}”${where(h)}`;
  // Changed figures first: they matter most.
  const sorted=[...hunks].sort((x,y)=>Number(/\d/.test([...y.removed,...y.added].join(' ')))-Number(/\d/.test([...x.removed,...x.added].join(' '))));
  return `${hunks.length} change${hunks.length===1?'':'s'} from the older copy to the newer:\n${sorted.slice(0,SHOWN).map(line).join('\n')}${hunks.length>SHOWN?`\n…and ${hunks.length-SHOWN} more.`:''}`;
}
module.exports={describeChanges,changes};
