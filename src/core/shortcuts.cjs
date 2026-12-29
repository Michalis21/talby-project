'use strict';
// The keyboard shortcuts of common apps and websites (CAT-A589): one press instead of a hunt through menus.
// Nothing here sends, deletes or closes. Every combo must be one Talby can press (a test checks each).
const BROWSER=/chrome|msedge|edge|firefox|brave|opera|vivaldi/i;
const SETS=[
  {title:/youtube/i,app:BROWSER,keys:{'shift+n':'next video','shift+p':'previous video'}},
  {app:BROWSER,keys:{'ctrl+t':'new tab','ctrl+shift+t':'bring back a closed tab','ctrl+l':'address bar','ctrl+f':'find on the page','f5':'reload','alt+left':'go back','ctrl+plus':'zoom in','ctrl+minus':'zoom out','ctrl+0':'normal size','ctrl+p':'print','ctrl+j':'downloads','ctrl+h':'history','f11':'full screen'}},
  {app:/explorer/i,keys:{'ctrl+shift+n':'new folder','f2':'rename','ctrl+c':'copy','ctrl+x':'cut','ctrl+v':'paste','ctrl+z':'undo','ctrl+a':'select all','alt+up':'up one folder','ctrl+f':'search','f5':'refresh'}},
  {app:/winword|word/i,keys:{'ctrl+s':'save','f12':'save as','ctrl+b':'bold','ctrl+i':'italic','ctrl+u':'underline','ctrl+e':'centre','ctrl+l':'align left','ctrl+f':'find','ctrl+z':'undo','ctrl+p':'print'}},
  {app:/excel/i,keys:{'ctrl+s':'save','f2':'edit the cell','ctrl+shift+l':'filter','ctrl+home':'first cell','ctrl+f':'find','ctrl+z':'undo','ctrl+p':'print'}},
  {app:/notepad|code|sublime|wordpad/i,keys:{'ctrl+s':'save','ctrl+f':'find','ctrl+h':'replace','ctrl+z':'undo','ctrl+y':'redo','ctrl+a':'select all','ctrl+p':'print','ctrl+plus':'zoom in','ctrl+minus':'zoom out'}},
  {app:/spotify/i,keys:{space:'play or pause','ctrl+right':'next song','ctrl+left':'previous song','ctrl+l':'search','ctrl+up':'louder','ctrl+down':'quieter'}},
  {app:/discord|slack/i,keys:{'ctrl+k':'jump to a chat or channel'}},
  {app:/teams/i,keys:{'ctrl+e':'search'}},
  {app:/outlook|olk/i,keys:{'ctrl+n':'new email','ctrl+r':'reply','ctrl+e':'search'}},
];
// The most specific set wins, so a YouTube tab gets its video keys and the browser's.
function shortcutsFor(window){
  if(!window)return [];
  const app=String(window.app||''),title=String(window.title||''),out=new Map();
  for(const set of SETS)if(set.app.test(app)&&(!set.title||set.title.test(title))){for(const [combo,what] of Object.entries(set.keys))if(!out.has(combo))out.set(combo,what);if(!set.title)break;}
  return [...out];
}
// The planner hears only of the ones the request is about: a long list sent it hunting by keyboard.
const SMALL=new Set(['the','new','and','one','for','this','closed','page']);
const phrasing=new Map([
  ['save',/\b(?:keep|preserve|store) (?:my |the |this )?(?:work|document|changes|file)\b/i],
  ['undo',/\b(?:take back|reverse|revert) (?:what i|my last|the last|that)\b/i],
  ['select all',/\b(?:select|highlight) (?:absolutely )?(?:everything|all)\b/i],
  ['reload',/\b(?:refresh|load (?:it|this|the page) again)\b/i],
]);
const about=(what,goal)=>phrasing.get(what)?.test(goal)||what.split(' ').some(w=>w.length>2&&!SMALL.has(w)&&new RegExp(`\\b${w}`,'i').test(goal));
const shortcutLine=(window,goal)=>shortcutsFor(window).filter(([,what])=>goal===undefined||about(what,String(goal))).map(([combo,what])=>`${combo} ${what}`).join('; ');
const said=combo=>combo.split('+').map(p=>p.length===1?p.toUpperCase():p[0].toUpperCase()+p.slice(1)).join('+');
module.exports={shortcutsFor,shortcutLine,said,SETS};
