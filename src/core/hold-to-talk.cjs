'use strict';
// Hold to talk for the dictation and Write shortcuts. A quick tap keeps tap-to-start and
// tap-or-pause-to-finish. When the shortcut's letter key is still down a moment after the
// press, the capture is held (pauses no longer end it) and letting go finishes it.
// The key state comes from TalbySystemHost's read-only key-wait action; a helper without
// it fails the call, which leaves tap behaviour unchanged.

const HOLD_MS=600,MAX_HOLD_MS=150000;

// 'CommandOrControl+Shift+D' -> 0x44. Letter keys only.
function shortcutKey(binding){const key=String(binding||'').split('+').pop();return /^[A-Z]$/.test(key)?key.charCodeAt(0):null;}

// isCurrent(): the same capture is still recording. onHold(): switch the capture to held,
// return false if that was not possible. onRelease(): finish the capture.
// Resolves 'unavailable', 'tap' or 'hold'. Helper errors reject; callers ignore them.
async function watchHold({host,key,isCurrent,onHold,onRelease,holdMs=HOLD_MS,maxHoldMs=MAX_HOLD_MS}){
  if(!key||!host?.available)return 'unavailable';
  const first=await host.call({action:'key-wait',key,timeoutMs:holdMs},{timeout:holdMs+5000});
  if(first?.released!==false||!isCurrent())return 'tap';
  if(onHold()===false)return 'tap';
  await host.call({action:'key-wait',key,timeoutMs:maxHoldMs},{timeout:maxHoldMs+5000});
  if(isCurrent())onRelease();
  return 'hold';
}

module.exports={watchHold,shortcutKey,HOLD_MS};
