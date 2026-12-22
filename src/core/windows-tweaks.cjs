'use strict';
// "My mouse is too fast", "My taskbar disappeared", "My screen is upside down", "Show file extensions" (CAT-A419).
// Signature: say what is wrong, not the name of a setting. Talby looks first: it only changes what really is set that way,
// and when the setting is fine it says so, with the likelier cause. One change, read back from Windows, and "Undo" puts it back.
const NAMES={
  'mouse-speed':[1,20],'mouse-swap':[0,1],'sticky-keys':[0,2],'taskbar-hide':[0,1],'taskbar-left':[0,1],'desktop-icons':[0,1],'file-endings':[0,1],'hidden-files':[0,1],'screen-turn':[0,3]
};
const SCREEN=/^\\\\\.\\DISPLAY\d{1,3}$/;
const LEAD=/^(?:(?:hey |ok |okay )?talby[,:]? )?(?:(?:can|could|would) you )?(?:please )?(?:help[,!.]? )?/,TAIL=/(?:,? (?:please|thanks|again|for me|now|right now))*[.!?]*$/;
const MY='(?:my |the |this )?',MOUSE='(?:mouse(?: (?:pointer|cursor))?|(?:mouse )?pointer|cursor|touch ?pad|track ?pad)',BAR='(?:task ?bar|bar at the bottom)',ICONS='(?:desktop )?(?:icons|shortcuts)(?: (?:on|from) (?:my |the )?desktop)?';
const GONE="(?:(?:has |have |is |are |'s |just )*(?:disappeared|gone|vanished|missing|hidden|not (?:there|showing)|(?:keeps?|keep on) (?:hiding|disappearing|vanishing))|hides?(?: itself)?|won't show(?: up)?|doesn't show(?: up)?|disappears)";
const re=s=>new RegExp(`^(?:${s})$`),set=(name,value,more={})=>({type:'system',control:'tweak',name,value,...more}),fix=(name,value)=>set(name,value,{fix:true});
const READ=[
  // The size of the change is one that can be felt; "a bit more" goes on from there.
  [re(`${MY}${MOUSE} (?:is|moves|goes|feels|'s) (?:(?:way |far |much |a bit |a little )?too|really|so|very|super) (?:fast|quick|sensitive)|(?:slow (?:down )?${MY}${MOUSE}(?: down)?|(?:make|set|turn) ${MY}${MOUSE} (?:move |go |speed )?(?:a bit |a little |much )?(?:slower|down|less sensitive)|(?:lower|reduce|decrease) ${MY}${MOUSE} (?:speed|sensitivity))`),s=>({type:'system',control:'tweak',name:'mouse-speed',delta:/a bit|a little/.test(s)?-2:/much|way|far/.test(s)?-5:-3})],
  [re(`${MY}${MOUSE} (?:is|moves|goes|feels|'s) (?:(?:way |far |much |a bit |a little )?too|really|so|very|super) slow|(?:speed up ${MY}${MOUSE}|speed ${MY}${MOUSE} up|(?:make|set|turn) ${MY}${MOUSE} (?:move |go |speed )?(?:a bit |a little |much )?(?:faster|quicker|up|more sensitive)|(?:raise|increase) ${MY}${MOUSE} (?:speed|sensitivity))`),s=>({type:'system',control:'tweak',name:'mouse-speed',delta:/a bit|a little/.test(s)?2:/much|way|far/.test(s)?5:3})],
  [re(`(?:(?:put|set|reset) ${MY}${MOUSE} speed (?:back )?to (?:normal|default|the default)|reset ${MY}${MOUSE} speed)`),()=>set('mouse-speed',10)],
  [re(`(?:swap|switch|reverse) ${MY}mouse buttons|(?:i'm|i am) left[ -]handed|(?:make|set|use) ${MY}mouse (?:to |for |be )*left[ -]handed`),s=>/swap|switch|reverse/.test(s)?{type:'system',control:'tweak',name:'mouse-swap',flip:true}:set('mouse-swap',1)],
  [re(`(?:i'm|i am) right[ -]handed|(?:make|set|use) ${MY}mouse (?:to |for |be )*right[ -]handed|${MY}(?:mouse|left|right)(?: mouse)? (?:buttons?|clicks?) (?:are|is|got|have been|were)? ?(?:swapped|reversed|backwards|mixed up|the wrong way(?: a?round)?)|${MY}left(?: mouse)? (?:click|button) (?:does|opens|acts like|is) (?:a |the )?(?:right(?: click)?|menus?|right button)`),()=>fix('mouse-swap',0)],
  [re("(?:sticky keys (?:keeps? |keep on |won't stop )?(?:popping|pops|coming|showing|comes|shows|appearing|opening)(?: up| on)?|(?:turn off|switch off|disable|stop|get rid of|no more) (?:the )?sticky keys(?: (?:popup|pop up|message|question|box|window|thing|beep))?|(?:turn|switch) (?:the )?sticky keys off|sticky keys is (?:annoying|driving me crazy|on))"),()=>set('sticky-keys',0)],
  [re('(?:turn on|switch on|enable|use) sticky keys|(?:turn|switch) sticky keys on'),()=>set('sticky-keys',2)],
  [re(`${MY}${BAR} ${GONE}|where(?:'s| is| did) ${MY}${BAR}(?: go(?:ne)?)?|i (?:lost|can't (?:see|find)) ${MY}${BAR}|(?:show|bring back|unhide|get back|keep|pin|always show|stop hiding) ${MY}${BAR}(?: (?:back|visible|there|always|on(?: the)? screen))*|(?:stop|don't let) ${MY}${BAR} (?:from )?(?:hiding|hide)(?: itself)?`),()=>fix('taskbar-hide',0)],
  [re(`(?:auto(?:matically)?[ -]?)?hide ${MY}${BAR}(?: automatically)?|make ${MY}${BAR} (?:hide|disappear)(?: automatically)?`),()=>set('taskbar-hide',1)],
  [re(`(?:move|put|align|set) ${MY}(?:start(?: menu| button)?|task ?bar(?: icons| buttons)?) (?:back )?(?:to |on |in )?(?:the )?(left|cent(?:er|re)|middle)(?: side| corner)?|(?:make|get) ${MY}start (?:menu|button) (?:back )?(?:to |on )?(?:the )?(left|cent(?:er|re)|middle)|${MY}start (?:menu|button) (?:should be |back )?on the (left)`),(s,m)=>set('taskbar-left',(m[1]||m[2]||m[3])==='left'?1:0)],
  [re(`${MY}${ICONS.replace('(?:desktop )?','desktop ')} ${GONE}|(?:show|bring back|get back|unhide|restore) ${MY}desktop icons|(?:everything|all) on ${MY}desktop ${GONE}|${MY}desktop is empty|where (?:are|did) ${MY}desktop icons(?: go)?`),()=>fix('desktop-icons',1)],
  [re(`(?:hide|clear|remove) ${MY}(?:desktop icons|icons (?:on|from) (?:my |the )?desktop)`),()=>set('desktop-icons',0)],
  [re("(?:show|turn on|enable|display) (?:me )?(?:the |my )?(?:file ?(?:name )?)?(?:extensions?|endings?)(?: (?:of|on|for) (?:my |the )?files)?|(?:i )?(?:can't|don't) see (?:the )?(?:file )?(?:extensions?|endings?)"),()=>set('file-endings',1)],
  [re('(?:hide|turn off|disable) (?:the |my )?(?:file ?(?:name )?)?(?:extensions?|endings?)(?: (?:of|on|for) (?:my |the )?files)?'),()=>set('file-endings',0)],
  [re('(?:show|see|reveal|unhide|display|turn on|enable) (?:me )?(?:the |my |all )*hidden (?:files|folders|items)(?: and folders)?'),()=>set('hidden-files',1)],
  [re("(?:hide|stop showing|don't show|turn off|disable) (?:me )?(?:the |my |all )*hidden (?:files|folders|items)(?: and folders)?"),()=>set('hidden-files',0)],
  [re(`${MY}(?:screen|display|monitor|picture|desktop) (?:is|got|went|turned|has gone|has turned|'s) (?:(?:stuck|suddenly|all) )*(?:upside down|sideways|rotated|turned|flipped|on its side|the wrong way (?:up|a?round))|(?:turn|flip|rotate|put) ${MY}(?:screen|display|picture) (?:back(?: up)?|upright|(?:the )?right way up|back to normal|(?:back )?straight)|(?:fix|undo) ${MY}(?:screen|display) rotation|(?:everything|it all) is upside down`),()=>fix('screen-turn',0)]
];
function parseTweak(text){
  if(typeof text!=='string'||text.length>90)return null;
  const s=text.toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().replace(LEAD,'').replace(TAIL,'');
  for(const [pattern,read] of READ){const m=pattern.exec(s);if(m)return read(s,m);}
  return null;
}
function validateTweak(step){
  const range=Object.hasOwn(NAMES,step.name)&&NAMES[step.name],keys=Object.keys(step).filter(k=>!['type','control','name'].includes(k));
  const value=step.value===undefined?null:Number.isInteger(step.value)&&range&&step.value>=range[0]&&step.value<=range[1];
  const delta=step.delta===undefined?null:step.name==='mouse-speed'&&Number.isInteger(step.delta)&&step.delta!==0&&Math.abs(step.delta)<=10;
  const flip=step.flip===undefined?null:step.flip===true&&step.name==='mouse-swap';
  if(!range||keys.some(k=>!['value','delta','flip','fix','device'].includes(k))||value===false||delta===false||flip===false||[value,delta,flip].filter(Boolean).length!==1||step.fix!==undefined&&step.fix!==true||step.device!==undefined&&(step.name!=='screen-turn'||!SCREEN.test(step.device)))throw new Error('Talby can’t change that Windows setting.');
  return {type:'system',control:'tweak',name:step.name,...(value?{value:step.value}:delta?{delta:step.delta}:{flip:true}),...(step.fix?{fix:true}:{}),...(step.device?{device:step.device}:{})};
}
const DONE={
  'mouse-swap':['The left mouse button clicks and the right one opens menus.','The mouse is set for the left hand: the right button clicks now, and the left one opens menus. Say “Undo” if you didn’t want that.'],
  'sticky-keys':['Sticky Keys is off, and pressing Shift five times won’t bring it up any more.','Sticky Keys is off. Pressing Shift five times still asks about it.','Sticky Keys is on: press Ctrl, Alt or Shift once and it holds for the next key.'],
  'taskbar-hide':['Your taskbar stays on the screen now.','Your taskbar hides now. Move the mouse to the bottom of the screen to see it.'],
  'taskbar-left':['Start is in the middle of the taskbar now.','Start is on the left now, where it used to be.'],
  'desktop-icons':['Your desktop icons are hidden. The files are still there: say “Open my desktop” to see them.','Your desktop icons are back.'],
  'file-endings':['File endings are hidden again.','You see file endings now, like .docx and .jpg.'],
  'hidden-files':['Hidden files are hidden again.','You see hidden files and folders now. They look paler than the others.'],
  'screen-turn':['Your screen is the right way up again.','Your screen is turned to the side.','Your screen is upside down.','Your screen is turned to the other side.']
};
// Nothing was wrong with that setting: the likelier cause, in one sentence.
const FINE={
  'mouse-swap':'Your mouse buttons are already the usual way round: left clicks, right opens menus. If it feels wrong, the mouse’s own app may have changed them.',
  'taskbar-hide':'Your taskbar isn’t set to hide, so something is covering it. If an app fills the whole screen, press F11 or Esc.',
  'desktop-icons':'Your desktop icons are switched on. If one is missing, it may have been deleted: look in the Recycle Bin.',
  'screen-turn':'Windows shows this screen the right way up. If the picture is still turned, look in the monitor’s own menu.'
};
const ALREADY={'sticky-keys':['Sticky Keys was already off, with its Shift shortcut.','That was already so.','Sticky Keys was already on.'],'taskbar-hide':['Your taskbar already stays on the screen.','Your taskbar already hides.'],'taskbar-left':['Start is already in the middle.','Start is already on the left.'],'desktop-icons':['Your desktop icons are already hidden.','Your desktop icons are already showing.'],'file-endings':['File endings are already hidden.','File endings are already showing.'],'hidden-files':['Hidden files are already hidden.','Hidden files are already showing.'],'mouse-swap':['Your mouse buttons are already the usual way round.','Your mouse is already set for the left hand.'],'screen-turn':['Your screen is already the right way up.','','','']};
function speedMessage(value,before){
  if(value===before)return value===1||value===20?`Your mouse is already at its ${value===1?'slowest':'fastest'}.`:`Your mouse speed is already ${value} of 20.`;
  return `Your mouse is ${value>before?'faster':'slower'} now: ${value} of 20${value===10?', the usual speed':''}. ${value===1||value===20?`That is as ${value===1?'slow':'fast'} as Windows goes.`:'Say “A bit more”, or “Undo”.'}`;
}
async function runTweak(a,{host,signal}){
  const evidence={state:'verified',method:'system-read-back'},ask=(more={})=>host.call({action:'setting',name:a.name,...(a.device?{device:a.device}:{}),...more},{signal});
  let value=a.value;if(a.flip)value=(await ask())?.value===1?0:1;
  const data=await ask(value===undefined?{delta:a.delta}:{value});
  const now=data?.value,was=data?.before;if(!Number.isInteger(now)||!Number.isInteger(was)||value!==undefined&&now!==value)throw new Error('Windows did not confirm the change.');
  const message=a.name==='mouse-speed'?speedMessage(now,was):now===was?a.fix&&FINE[a.name]||ALREADY[a.name][now]:DONE[a.name][now];
  return {message,kind:'system',evidence,...(now!==was?{undo:{type:'system',control:'tweak',name:a.name,value:was,...(a.name==='screen-turn'&&SCREEN.test(data.device||'')?{device:data.device}:{})}}:{})};
}
const describeTweak=a=>({'mouse-speed':a.value!==undefined?`Set the mouse speed to ${a.value} of 20`:`Make the mouse ${a.delta>0?'faster':'slower'}`,'mouse-swap':'Change which mouse button clicks','sticky-keys':a.value===2?'Turn on Sticky Keys':'Turn off Sticky Keys and its shortcut','taskbar-hide':a.value?'Hide the taskbar until you need it':'Keep the taskbar on the screen','taskbar-left':a.value?'Move Start to the left':'Move Start to the middle','desktop-icons':a.value?'Show the desktop icons':'Hide the desktop icons','file-endings':a.value?'Show file endings':'Hide file endings','hidden-files':a.value?'Show hidden files':'Hide hidden files','screen-turn':'Turn the picture the right way up'})[a.name];
module.exports={NAMES,parseTweak,validateTweak,runTweak,describeTweak,speedMessage};
