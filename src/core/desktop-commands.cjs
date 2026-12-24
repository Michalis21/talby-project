'use strict';
const {appKey}=require('./app-catalog.cjs');
const {rx}=require('./rx.cjs');
const fold=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[.!?]+$/,'').trim();
const index=value=>/current|τρεχον/.test(value)?'current':Number(value);
// Number words are built once, not on every request.
const SPOKEN_EN=['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen'];const SPOKEN_EL=['μηδεν','ενα','δυο','τρια','τεσσερα','πεντε','εξι','επτα','οκτω','εννεα','δεκα','εντεκα','δωδεκα','δεκατρια','δεκατεσσερα','δεκαπεντε','δεκαεξι','δεκαεπτα','δεκαοκτω','δεκαεννεα'];const SPOKEN_WORDS={...Object.fromEntries(SPOKEN_EN.map((w,i)=>[w,i])),...Object.fromEntries(SPOKEN_EL.map((w,i)=>[w,i])),twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90,εικοσι:20,τριαντα:30,σαραντα:40,πενηντα:50,εξηντα:60,εβδομηντα:70,ογδοντα:80,ενενηντα:90};
function spokenNumbers(text){const words=SPOKEN_WORDS;const result=[];for(const token of text.replace(/-/g,' ').split(/\s+/)){if(Object.hasOwn(words,token)){const n=words[token],previous=result.at(-1);if(n>0&&n<10&&typeof previous==='number'&&previous>=20&&previous%10===0)result[result.length-1]=previous+n;else result.push(n);}else result.push(token);}return result.join(' ');}
function parseDesktopCommand(raw){
  const original=fold(raw).replace(/^hey[,\s]+(?=(?:split|divide)\s)/,'')
    .replace(/^(split|divide) (my |the )?desktop\b/,'$1 $2screen')
    .replace(/\s+and (?:they(?:'re| are)|both (?:apps|windows) are) (?:also |already )?open(?:\s+(?:so you can do (?:this|it)|now))?$/,'');
  const text=spokenNumbers(original);let m;
  const name='(google chrome|chrome|notepad|σημειωματαριο|calculator|αριθμομηχανη|spotify|σποτιφαι|σποτιφι|powerpoint|word|excel|file explorer|explorer|edge|microsoft edge)';
  const side='(?: (?:side of (?:the |my )?screen|screen|side|half|half of (?:the |my )?screen))?';
  // “Snap Chrome left” needs no “to the”.
  const trailing=original.match(rx('^snap (?:the )?'+name+' (left|right)'+side+'$'))||
    original.match(rx('^(?:open|move|put|place|snap) (?:the )?'+name+' (?:on|to|at) (?:the )?(left|right)'+side+'$'))||
    original.match(rx('^(?:move|put|place|snap) (?:the )?window titled (.{1,120}?) (?:on|to|at) (?:the )?(left|right)'+side+'$'))||
    original.match(rx('^(?:ανοιξε|βαλε|μετακινησε) (?:(?:το|τον|την) )?'+name+' (?:στα )?(αριστερα|δεξια)(?: (?:της |στην )οθονης?)?$'));
  const leading=original.match(rx('^(?:(?:i want )?you )?(?:on|to|at) (?:the )?(left|right)'+side+' (?:to )?open (?:the )?'+name+'$'));
  if(trailing||leading){
    const position=trailing?.[2]||leading[1],name=trailing?.[1]||leading[2];
    return {type:'clarify',message:'Connect the requested window so Talby can position it.',clarification:{
      kind:'desktop-position',requested:{name,position:({αριστερα:'left',δεξια:'right'})[position]||position}
    }};
  }
  const named=original.match(/^(?:split|divide) (?:my |the )?screen (?:between|with) (.{1,120}?) and (.{1,120})$/)||original.match(/^(?:χωρισε|χωρησε) (?:την |τη )?οθονη μεταξυ (.{1,120}?) και (.{1,120})$/)||original.match(/^(?:split|divide) (?:my |the )?screen in (.{1,120}?) on (?:the )?(?:one|left) side and on (?:the )?other side i want (.{1,120})$/)||
    original.match(/^(?:split|divide) (?:my |the )?screen (?:in|into) (?:two|2|half) and (?:in|on) (?:the )?(?:one|first|left) (?:window|side) (?:keep|put|place) (.{1,120}?) and (?:in|on) (?:the )?(?:other|second|right) (?:window|side) (?:keep|put|place) (.{1,120})$/);
  // V3: everyday ways to ask for two apps side by side ("Put Word and Excel side by side",
  // "Word on the left and Chrome on the right") use the same named split as "split my screen between".
  const pair=named||original.match(/^(?:(?:open|put|show|place|arrange|snap|have|i want|give me) )?(?:the |my )?(.{1,60}?) and (?:the |my )?(.{1,60}?) (?:side by side|next to each other|beside each other)(?: on (?:the|my) screen)?$/)||
    original.match(/^(?:(?:put|place|move|snap|show) )?(?:the |my )?(.{1,60}?) (?:on|to|at) the left(?: side)?,? and (?:the |my )?(.{1,60}?) (?:on|to|at) the right(?: side)?$/)||
    original.match(/^(?:snap|put|move) (?:the |my )?(.{1,60}?) left,? and (?:the |my )?(.{1,60}?) right$/);
  // The shortest forms also read like sums and shopping ("split the bill and the tip"), so both must be apps Talby knows.
  const short=!pair&&original.match(/^(?:split|(?:put|place|snap)(?= .+ (?:next to|beside) )) (?:the |my )?(.{1,40}?) (?:and|next to|beside) (?:the |my )?(.{1,40}?)$/);
  if(short&&appKey(short[1])&&appKey(short[2]))return {type:'clarify',message:'I need access to the windows before arranging them.',clarification:{kind:'desktop-split',requested:{left:short[1],right:short[2]}}};
  if(!named&&pair&&![pair[1],pair[2]].some(v=>/\bwindows?\b|^(?:screen|it|this|that)$/.test(v.trim()))){const bare=v=>v.replace(/^(?:the|my)\s+/,'').trim();return {type:'clarify',message:'I need access to the windows before arranging them.',clarification:{kind:'desktop-split',requested:{left:bare(pair[1]),right:bare(pair[2])}}};}
  if(named){const bare=v=>v.replace(/^(?:the|my|το|τον|την|τη|του|της)\s+/,'').trim();return {type:'clarify',message:'I need access to the windows before arranging them.',clarification:{kind:'desktop-split',requested:{left:bare(named[1]),right:bare(named[2])}}};}
  if(/^(?:split|divide) (?:my |the )?screen (?:in half|in (?:two|2)|into (?:two|2))(?: and keep (?:my |the )?current task on the left)?$|^(?:χωρισε|χωρησε) (?:μου )?(?:την |τη )?οθονη (?:στα (?:δυο|2)|στη μεση)$/.test(text))return {type:'clarify',message:'Which two connected windows should I place side by side?',clarification:{kind:'desktop-split',currentLeft:/current task/.test(text)}};
  if(/^(?:show|list)(?: my| the)? (?:connected |desktop )windows$|^δειξε(?: μου)? τα συνδεδεμενα παραθυρα$/.test(text))return {type:'desktop-windows'};
  const en='(?:(?:the )?current window|window (\\d{1,2}))',el='(?:το τρεχον παραθυρο|το παραθυρο (\\d{1,2}))';
  if(m=text.match(rx('^(?:inspect|check) ('+en+')$'))||text.match(rx('^(?:ελεγξε|εμφανισε) ('+el+')$')))return {type:'desktop-inspect',index:index(m[2]||m[1])};
  // Window contents (accessibility text) and one numbered control at a time.
  if(m=text.match(rx('^(?:read|scan|look at|what(?:\'s| is) (?:in|on)) ('+en+')$'))||text.match(rx('^(?:διαβασε|σαρωσε) ('+el+')$')))return {type:'desktop-read',index:index(m[2]||m[1])};
  const control='(?:control|item|button|element|field|option|στοιχειο|κουμπι|πεδιο) (\\d{1,3})';
  const where='(?: (?:in|on|of) ('+en+')| (?:στο|του) (τρεχον παραθυρο|παραθυρο (\\d{1,2})))';
  const actOp={click:'click',press:'click',πατησε:'click',toggle:'toggle',check:'toggle',uncheck:'toggle',select:'select',choose:'select',επελεξε:'select',expand:'expand',open:'expand',collapse:'expand',αναπτυξε:'expand'};
  if(m=text.replace(/^(?:please )?/,'').match(rx('^(click|press|toggle|check|uncheck|select|choose|expand|collapse|πατησε|επελεξε|αναπτυξε)(?: on)? (?:the )?(?:το )?'+control+where+'$'))){
    return {type:'desktop-act',op:actOp[m[1]],element:Number(m[2]),index:index(m[4]||m[3]||m[6]||m[5])};
  }
  if(m=raw.trim().replace(/[.!]+$/,'').match(/^(?:type|enter|write|γραψε) ["“](.{1,2000})["”] (?:in(?:to)?|on|στο) (?:the )?(?:το )?(?:control|item|field|element|box|στοιχειο|πεδιο) (\d{1,3}) (?:in|on|of|στο|του) (?:the )?(?:το )?(current window|window (\d{1,2})|τρεχον παραθυρο|παραθυρο (\d{1,2}))$/i)){
    return {type:'desktop-act',op:'type',text:m[1],element:Number(m[2]),index:index(fold(m[4]||m[5]||m[3]))};
  }
  if(m=text.match(rx('^(?:focus|activate|bring up) ('+en+')$'))||text.match(/^εστιασε (?:στο |το )?(τρεχον παραθυρο|παραθυρο (\d{1,2}))$/))return {type:'desktop-focus',index:index(m[2]||m[1])};
  if(m=text.match(rx('^(?:move|put|place) ('+en+') (?:on |to )?(?:the )?(left|right|center)(?: (?:half|side))?$'))||text.match(rx('^(?:μετακινησε|βαλε) ('+el+') (?:στα |στο )?(αριστερα|δεξια|κεντρο)$')))return {type:'desktop-position',index:index(m[2]||m[1]),position:({αριστερα:'left',δεξια:'right',κεντρο:'center'})[m[3]]||m[3]};
  if(m=text.match(rx('^maximi[sz]e ('+en+')$'))||text.match(rx('^μεγιστοποιησε ('+el+')$')))return {type:'desktop-position',index:index(m[2]||m[1]),position:'maximize'};
  if(m=text.match(/^split windows (\d{1,2}) and (\d{1,2})$|^χωρισε τα παραθυρα (\d{1,2}) και (\d{1,2})$/))return {type:'desktop-split',left:Number(m[1]||m[3]),right:Number(m[2]||m[4])};
  if(m=text.match(/^(?:put|place|move) (current window|window (\d{1,2})) (?:on |to )?(?:the )?left and window (\d{1,2}) (?:on |to )?(?:the )?right$/))return {type:'desktop-split',left:index(m[2]||m[1]),right:Number(m[3])};
  // Naming both sides is a split request, even without the word “split”.
  const article=value=>value.replace(/^(?:the|my|το|τον|την|τη|του|της)\s+/,'').trim();
  const sideOf=v=>({αριστερα:'left',δεξια:'right'})[v]||v;
  const sides=original.match(/^(?:put|place|move|open|snap) (.{1,60}?) (?:on|to|at) (?:the )?(left|right)(?: side(?: of (?:the |my )?screen)?)? and (.{1,60}?) (?:on|to|at) (?:the )?(left|right)(?: side(?: of (?:the |my )?screen)?)?$/)||
    original.match(/^(?:βαλε|μετακινησε|ανοιξε) (.{1,60}?) (?:στα )?(αριστερα|δεξια) και (.{1,60}?) (?:στα )?(αριστερα|δεξια)$/);
  if(sides&&sideOf(sides[2])!==sideOf(sides[4])&&!/^(?:current window|window \d{1,2})$/.test(article(sides[1]))){
    const first=article(sides[1]),second=article(sides[3]),firstLeft=sideOf(sides[2])==='left';
    return {type:'clarify',message:'I need access to the windows before arranging them.',clarification:{kind:'desktop-split',requested:{left:firstLeft?first:second,right:firstLeft?second:first}}};
  }
  // A screen-arrangement imperative must never fall through to tool-less chat.
  if(/^(?:split|divide) (?:(?:my|the) )?(?:screen|windows)\b|^(?:χωρισε|χωρησε) (?:την |τη |τα )?(?:οθονη|παραθυρα)/.test(original))return {type:'clarify',message:'Which two connected windows should I place side by side?',clarification:{kind:'desktop-split'}};
  return null;
}
function validateDesktopStep(step){
  if(!['desktop-windows','desktop-inspect','desktop-read','desktop-act','desktop-focus','desktop-position','desktop-split'].includes(step.type))return null;
  const out={type:step.type},check=i=>{if(i!=='current'&&(!Number.isInteger(i)||i<1||i>99))throw new Error('Choose a connected window number between 1 and 99.');return i;};
  if(['desktop-inspect','desktop-read','desktop-act','desktop-focus','desktop-position'].includes(step.type))out.index=check(step.index);
  if(step.type==='desktop-act'){
    if(!['click','toggle','select','expand','type'].includes(step.op))throw new Error('Choose click, toggle, select, expand or type.');out.op=step.op;
    if(!Number.isInteger(step.element)||step.element<1||step.element>150)throw new Error('Choose a control number between 1 and 150 from the last window reading.');out.element=step.element;
    if(step.op==='type'){if(typeof step.text!=='string'||!step.text||step.text.length>2000)throw new Error('Say the text to type, up to 2,000 characters.');out.text=step.text;}
  }
  if(step.type==='desktop-position'){if(!['left','right','center','maximize'].includes(step.position))throw new Error('Choose left, right, center or maximize.');out.position=step.position;}
  if(step.type==='desktop-split'){out.left=check(step.left);out.right=check(step.right);if(out.left===out.right)throw new Error('Choose two different connected windows.');}
  return out;
}
module.exports={parseDesktopCommand,validateDesktopStep,spokenNumbers};
