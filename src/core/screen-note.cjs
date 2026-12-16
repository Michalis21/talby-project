'use strict';
// "Write on my screen" (CAT-A269, Skydive-style on-screen annotation, made voice-first): a note appears next to the mouse
// pointer in the colour you ask for. Notes never take clicks, never leave the PC, and vanish by voice or on their own.
const COLORS={red:'#c62828',green:'#1b7f4b',blue:'#1565c0',yellow:'#f9c200',orange:'#e65100',purple:'#6a1b9a',pink:'#d81b60',black:'#111111',white:'#ffffff'};
const MAX_NOTES=5,MAX_TEXT=80,LIFETIME_MS=120000;
const clean=t=>String(t||'').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();
function parseNote(text){
  const t=clean(text).replace(/^(?:hey |ok |okay )?(?:talby|tolby)[,!]?\s*/,'').replace(/[.!]+$/,'');
  if(/^(?:clear|remove|erase|hide|wipe|delete)(?: all)?(?: (?:my|the))?(?: on-?screen| screen)? (?:notes?|annotations?|writing)$/.test(t)||/^(?:clear|wipe) (?:the |my )?screen$/.test(t))return {type:'help',topic:'note',op:'clear'};
  const colorWords=Object.keys(COLORS).join('|');
  let body,color;
  let m=t.match(/^(?:write|put|add|pin|leave|type)(?: me)? (?:an? )?(?:(\w+) )?note (?:on|to|onto) (?:my |the )?screen\s*(?:saying|that says)?\s*[:,-]?\s*(.+)$/)
    ||t.match(/^(?:write|put|add|pin|leave) (?:an? )?(?:(\w+) )?note here\s*(?:saying|that says|[:,-])\s*(.+)$/);
  if(m){color=COLORS[m[1]]?m[1]:undefined;body=m[2];}
  else{m=t.match(/^(?:write|put|add|draw|show|pin|leave) (.+?) (?:on|to|onto) (?:my |the )?screen(?: in (?:the )?(?:colou?r )?(\w+))?$/);if(!m)return null;body=m[1];if(COLORS[m[2]])color=m[2];}
  const tail=body.match(new RegExp('^(.*?)\\s+in (?:the )?(?:colou?r )?('+colorWords+')$'));
  if(tail){body=tail[1];color=tail[2];}
  const tail2=body.match(new RegExp('^(.*?)\\s+(?:on|to|onto) (?:my |the )?screen in (?:the )?(?:colou?r )?('+colorWords+')$'));
  if(tail2){body=tail2[1];color=tail2[2];}
  body=body.replace(/^["“']|["”']$/g,'').trim();
  if(!body||/^(?:an? )?note$/.test(body))return null;
  return {type:'help',topic:'note',op:'add',text:body.slice(0,MAX_TEXT),color:color&&COLORS[color]?color:'yellow'};
}
function noteHTML(text,color='yellow'){
  const bg=COLORS[color]||COLORS.yellow,dark=['yellow','white'].includes(color),fg=dark?'#1d1d1d':'#ffffff';
  const esc=String(text).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'">
<style>body{margin:0;overflow:hidden;font:600 17px/1.25 "Segoe UI",sans-serif;pointer-events:none}
p{margin:6px;padding:9px 14px;border-radius:12px 12px 12px 3px;background:${bg};color:${fg};border:2px solid ${dark?'#1d1d1d':'#fff'};box-shadow:0 6px 18px #0004;animation:in 220ms cubic-bezier(.2,1.2,.4,1)}
@keyframes in{from{transform:translateY(8px) scale(.92);opacity:0}}@media(prefers-reduced-motion:reduce){p{animation:none}}
@media(forced-colors:active){p{background:Canvas;color:CanvasText;border-color:CanvasText}}</style><p>${esc}</p>`;
}
const size=text=>({width:Math.min(460,Math.max(120,String(text).length*11+44)),height:String(text).length>38?84:52});
module.exports={parseNote,noteHTML,noteSize:size,COLORS,MAX_NOTES,LIFETIME_MS};
