// "Add up what I copied": copy a column, a receipt or a few lines of prices and Talby totals them
// on this PC, shows what it counted, and "copy that" then copies just the number (CAT-A633).
const COPIED="(?:(?:the )?(?:numbers|prices|amounts|figures) )?(?:(?:that )?i(?: just| have|'ve)? copied|(?:of|in|on|from) (?:what i(?: just| have|'ve)? copied|(?:my|the) clipboard)|what i(?: just| have|'ve)? copied|(?:the |my )?copied (?:numbers|prices|amounts|figures)|(?:my|the) clipboard)";
const ASK=new RegExp(`^(?:(?<sum>add up|sum(?: up)?|total(?: up)?)|(?:what(?:'s| is) |give me |calculate )?(?:the )?(?<kind>total|sum|average|mean|biggest|largest|highest|smallest|lowest)(?: number)?(?: of| in| from)?) (?:all )?${COPIED}$`);
const KIND={total:'Total',sum:'Total',average:'Average',mean:'Average',biggest:'Largest',largest:'Largest',highest:'Largest',smallest:'Smallest',lowest:'Smallest'};
const clean=text=>String(text||'').replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().replace(/^(?:hey |ok |okay )?talby[,:]? /i,'').replace(/(?:,? (?:please|thanks))*[.!?]*$/i,'').replace(/^(?:please|can you|could you) /i,'').toLowerCase();
const MAX=2000,SHOWN=8;

// Dates, times, list numbers ("1.", "2)") and long ids or phone numbers are not amounts.
function numbersIn(text){
  const s=String(text).replace(/\u00a0/g,' ')
    .replace(/\b\d{1,4}[\/-]\d{1,2}[\/-]\d{1,4}\b/g,' ').replace(/\b\d{1,2}[\/.]\d{1,2}[\/.]\d{2,4}\b/g,' ').replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g,' ')
    .replace(/^\s*\d{1,3}[.)](?=\s)/gm,' ').replace(/\+\d[\d ()-]{6,}\d/g,' ').replace(/\b\d{9,}\b/g,' ');
  const found=s.match(/(?<![\w.,])[-−]?\d+(?:[.,]\d+)*(?![\w]|[.,]\d)/g)||[];
  // 12,50 or 1.234,50 anywhere means a comma is the decimal mark here.
  const comma=found.some(n=>/^[-−]?\d{1,3}(?:\.\d{3})*,\d{1,2}$|^[-−]?\d+,\d{1,2}$/.test(n));
  return found.map(n=>{
    const t=n.replace('−','-'),plain=comma?t.replace(/\./g,'').replace(',','.'):t.replace(/,(?=\d{3}(?!\d))/g,'');
    const value=Number(plain);return Number.isFinite(value)?{value,places:(plain.split('.')[1]||'').length}:null;
  }).filter(Boolean);
}
const show=(value,places)=>value.toLocaleString('en-US',{minimumFractionDigits:places,maximumFractionDigits:places});

function parseSum(text,readClipboard){
  const m=ASK.exec(clean(text));if(!m)return null;
  const say=result=>({type:'calculation',result});
  if(typeof readClipboard!=='function')return say('Talby can’t read the clipboard here.');
  const copied=String(readClipboard()||'');
  if(!copied.trim())return say('Nothing is copied. Select the numbers, press Ctrl+C, then ask again.');
  const list=numbersIn(copied);
  if(!list.length)return say('I found no numbers in what you copied.');
  if(list.length>MAX)return say(`That is ${list.length.toLocaleString('en-US')} numbers. Copy up to ${MAX.toLocaleString('en-US')} at a time.`);
  const places=Math.min(4,Math.max(...list.map(n=>n.places))),scale=10**places,values=list.map(n=>n.value);
  // Added as whole units of the smallest place, so 0.10 + 0.20 is 0.30.
  const total=values.reduce((a,v)=>a+Math.round(v*scale),0)/scale,average=total/values.length;
  const kind=m.groups.sum?'Total':KIND[m.groups.kind];
  const answer={Total:show(total,places),Average:show(average,Math.max(places,Number.isInteger(average)?0:2)),Largest:show(Math.max(...values),places),Smallest:show(Math.min(...values),places)}[kind];
  const counted=list.slice(0,SHOWN).map(n=>show(n.value,n.places)).join(' · ')+(list.length>SHOWN?` · and ${list.length-SHOWN} more`:'');
  return say(`${kind} ${answer} from ${list.length} number${list.length===1?'':'s'}. Counted: ${counted}. Say “copy that” to copy the ${kind.toLowerCase()}.`);
}
// "copy that" after one of these copies the number alone.
const figureIn=answer=>/^(?:Total|Average|Largest|Smallest) (-?[\d,]+(?:\.\d+)?) from [\d,]+ numbers?\. Counted: /.exec(String(answer||''))?.[1]||null;
module.exports={parseSum,numbersIn,figureIn};
