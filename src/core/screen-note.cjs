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
  // Modern glass chip: a frosted dark card, a glowing colour pip, a hairline light edge and a small tail that points at the spot.
  const c=COLORS[color]||COLORS.yellow;
  const esc=String(text).replace(/[&<>"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'">
<style>*{box-sizing:border-box}body{margin:0;overflow:hidden;font:600 16px/1.3 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;pointer-events:none}
.n{position:absolute;inset:8px 8px 10px 14px;display:flex;align-items:center;gap:11px;padding:0 16px 0 13px;border-radius:16px;color:#f7faf9;
background:linear-gradient(160deg,#26302fee,#101716f2);border:1px solid #ffffff30;box-shadow:0 10px 28px #0006,0 2px 6px #0004,inset 0 1px 0 #ffffff26;animation:in 360ms cubic-bezier(.2,1.25,.35,1)}
.n:before{content:"";position:absolute;left:-7px;top:14px;width:12px;height:12px;background:#26302f;border-left:1px solid #ffffff30;border-bottom:1px solid #ffffff30;transform:rotate(45deg);border-radius:0 0 0 3px}
i{flex:none;width:12px;height:12px;border-radius:50%;background:${c};box-shadow:0 0 0 3px ${c}33,0 0 14px ${c}aa}
span{overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;letter-spacing:.005em}
@keyframes in{from{transform:translateY(10px) scale(.9);opacity:0;filter:blur(4px)}}
@media(prefers-reduced-motion:reduce){.n{animation:none}}
@media(forced-colors:active){.n{background:Canvas;color:CanvasText;border-color:CanvasText}i{background:Highlight;box-shadow:none}.n:before{background:Canvas;border-color:CanvasText}}</style>
<div class="n"><i></i><span>${esc}</span></div>`;
}
const size=text=>({width:Math.min(480,Math.max(150,String(text).length*10+78)),height:String(text).length>40?86:62});
module.exports={parseNote,noteHTML,noteSize:size,COLORS,MAX_NOTES,LIFETIME_MS};
