'use strict';
// "What's this?" (authentic Talby, innovations 3 and 18): "this" means what is under the mouse pointer.
// The desktop helper reads that element through UI Automation (never a password field, never a screenshot);
// a button or label is described on the PC at once, longer text is explained by the person's AI route.
function fold(s){return String(s||'').toLowerCase().replace(/[’‘]/g,"'").replace(/[?.!]+$/,'').replace(/\s+/g,' ').trim();}
function parsePointerAsk(text){
  const t=fold(text).replace(/^(?:hey |ok |okay )?talby[,!]?\s*/,'');
  if(/^(?:read this(?: to me| for me)?|read (?:what'?s|what is) under (?:my|the) (?:mouse|pointer|cursor)|read this (?:error|message|word|line))$/.test(t))return {type:'help',topic:'point',ask:'read'};
  if(/^(?:what(?:'s| is) this|what(?:'s| is) this (?:error|message|button|icon|word|thing|setting|option|warning|popup|box)|what does this (?:mean|say|do|button do|error mean|message mean|icon do|setting do|option do|word mean)|explain this(?: error| message| warning| setting| word| error message| popup)?|what am i pointing at|what(?:'s| is) under (?:my|the) (?:mouse|pointer|cursor))$/.test(t))
    return {type:'help',topic:'point',ask:(t.startsWith('explain')||t.endsWith('mean'))?'explain':'what'};
  return null;
}
const KIND={Button:'button',Hyperlink:'link',MenuItem:'menu item',CheckBox:'checkbox',RadioButton:'option',ComboBox:'drop-down',Edit:'text box',Text:'text',TabItem:'tab',ListItem:'list item',TreeItem:'item',Image:'picture',Slider:'slider',SplitButton:'button',Document:'document',Window:'window',TitleBar:'title bar',ToolBar:'toolbar',MenuBar:'menu bar',Pane:'area',Group:'group',StatusBar:'status bar',DataItem:'cell',Header:'header',HeaderItem:'column header',ScrollBar:'scroll bar',Spinner:'number box',ToolTip:'tip'};
function appName(window){const a=String(window?.app||'').replace(/\.exe$/i,'');return {chrome:'Chrome',msedge:'Edge',winword:'Word',excel:'Excel',powerpnt:'PowerPoint',notepad:'Notepad',explorer:'File Explorer',code:'VS Code'}[a.toLowerCase()]||(a?a[0].toUpperCase()+a.slice(1):'this app');}
// Returns {answer} to show at once, or {ask} to send to the AI route, or {read} to speak.
function pointerAnswer(intent,{window,element},{talbyPid}={}){
  if(window&&talbyPid&&window.pid===talbyPid)return {answer:'That’s Talby itself. Point at something in another app, then ask again (press your Talby shortcut so the mouse stays put).'};
  const e=element||{},name=(e.name||'').trim(),value=(e.value||'').trim(),help=(e.help||'').trim(),kind=KIND[e.kind]||'',app=appName(window);
  const text=value.length>name.length?value:name;
  if(!text&&!help)return {answer:`There’s no readable text under the mouse in ${app}${kind?` (it’s ${/^[aeiou]/.test(kind)?'an':'a'} ${kind})`:''}. Point at a word, button or message, then ask again.`};
  if(intent.ask==='read')return {read:text||help,answer:`Reading what’s under the mouse in ${app}: “${clip(text||help,160)}”`};
  const long=text.length>60||/\b(?:error|failed|exception|denied|not found|invalid|warning|0x[0-9a-f]{4,}|cannot|can't|unable)\b/i.test(text);
  if(!long&&intent.ask!=='explain'){
    const label=kind?`the “${name||text}” ${kind}`:`“${name||text}”`;
    return {answer:`That’s ${label} in ${app}${e.parent&&e.parent!==name?`, inside “${clip(e.parent,40)}”`:''}.`+(help?` ${app} describes it as: ${clip(help,200)}`:'')};
  }
  return {ask:`Explain in plain words, in two or three short sentences, what this means and what to do about it. It is ${kind?`${/^[aeiou]/.test(kind)?'an':'a'} ${kind}`:'text'} in ${app}${e.parent?` (inside “${clip(e.parent,60)}”)`:''}:\n"""${clip(text,900)}"""`+(help?`\nIts tooltip says: ${clip(help,200)}`:'')};
}
function clip(s,n){s=String(s||'').replace(/\s+/g,' ').trim();return s.length>n?s.slice(0,n-1)+'…':s;}
module.exports={parsePointerAsk,pointerAnswer};
