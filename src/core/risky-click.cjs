'use strict';
// "Click Send" / "Click Delete": a click that cannot be taken back is confirmed first, like Skydive's pause before send or delete.
// Only the name of the control matters; everything else clicks straight away. "Go ahead" then runs exactly that request.
const RISKY=/^(?:send|send now|send message|send email|send all|delete|delete all|delete forever|permanently delete|remove|remove all|erase|discard|submit|submit order|place order|pay|pay now|buy|buy now|purchase|confirm purchase|confirm order|publish|post|reply all|empty trash|empty recycle bin|format|uninstall)$/;
const fold=t=>String(t||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[“”"'‘’.,:;!?…]+/g,' ').replace(/\s+/g,' ').trim();
function riskyName(name){return RISKY.test(fold(name));}
function confirmMessage(name){const n=String(name||'').trim().slice(0,40);return `“${n}” can’t be taken back once it’s pressed, so I haven’t clicked it. Say “Go ahead” and I’ll click it, or just carry on to leave it alone.`;}
module.exports={riskyName,confirmMessage};
