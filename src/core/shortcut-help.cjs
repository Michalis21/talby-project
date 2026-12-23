'use strict';
// "What's the shortcut for paste?" answered on this PC, with the words that make Talby press it.
// [asked as, Windows keys, Mac keys, what to say to have Talby do it]
const KNOWN=[
  [/^copy(?: (?:it|something|text|that))?$/,'Ctrl+C','⌘C','Copy that'],
  [/^paste(?: (?:it|something|text|that))?$/,'Ctrl+V','⌘V','Paste'],
  [/^cut(?: (?:it|something|text|that))?$/,'Ctrl+X','⌘X','Cut that'],
  [/^undo(?: (?:it|something|that))?$/,'Ctrl+Z','⌘Z','Undo that'],
  [/^redo(?: (?:it|something|that))?$/,'Ctrl+Y','⇧⌘Z','Redo'],
  [/^select (?:all|everything)$/,'Ctrl+A','⌘A','Select all'],
  [/^save(?: (?:it|a file|the file|this|my work))?$/,'Ctrl+S','⌘S','Save the file'],
  [/^print(?: (?:it|this|a page|the page))?$/,'Ctrl+P','⌘P','Print this'],
  [/^(?:find|search)(?: (?:on|in) (?:a|the|this) page| (?:for )?(?:a )?(?:word|text))?$/,'Ctrl+F','⌘F','Find on this page'],
  [/^(?:close|shut) (?:a|the|this) tab$/,'Ctrl+W','⌘W','Close this tab'],
  [/^(?:reopen|restore|get back) (?:a|the|the last|my last)?(?: closed)? tab$/,'Ctrl+Shift+T','⇧⌘T','Reopen the last closed tab'],
  [/^(?:take|grab) a screenshot$|^screenshot(?: (?:my|the) screen)?$/,'Windows+Shift+S','⇧⌘4','Take a screenshot'],
  [/^lock (?:my |the )?(?:computer|pc|screen|laptop|mac)$/,'Windows+L','⌃⌘Q','Lock the computer'],
  [/^(?:show|see|get to) (?:my |the )?desktop$/,'Windows+D','⌘F3','Show the desktop'],
  [/^(?:switch|change) (?:apps|windows|between (?:apps|windows))$/,'Alt+Tab','⌘Tab','Switch to the last app'],
  [/^zoom in$/,'Ctrl+Plus','⌘+','Zoom in'],
  [/^(?:refresh|reload)(?: (?:a|the|this) page)?$/,'F5','⌘R','Refresh the page']
];
const ASK=[/^(?:what(?:'s| is| are)|whats) the (?:keyboard )?(?:shortcut|hotkey|keys?) (?:for|to) (.+)$/,
  /^(?:what|which) (?:keys?|shortcut)(?: do i (?:press|use)| is)? (?:to|for) (.+)$/,
  /^how (?:do|can) i (.+?)(?: (?:with|using|on) (?:the |my )?keyboard)?$/];
function shortcutAnswer(s,{mac=process.platform==='darwin'}={}){
  const asked=ASK.map(p=>s.match(p)).find(Boolean)?.[1];
  if(!asked)return null;
  const hit=KNOWN.find(([p])=>p.test(asked));
  return hit?{type:'calculation',result:`Press ${mac?hit[2]:hit[1]}. Or just say “${hit[3]}” and I’ll do it for you.`}:null;
}
module.exports={shortcutAnswer,KNOWN};
