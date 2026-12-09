'use strict';
// The tray turtle "warms" before the next thing (authentic Talby, innovation 19): the same icon, its
// colours blended toward amber, alpha untouched so the outline stays crisp. Works on Electron's BGRA bitmap.
function warmBitmap(bgra,{r=242,g=163,b=58,amount=0.55}={}){
  const out=Buffer.from(bgra);
  for(let i=0;i+3<out.length;i+=4){if(!out[i+3])continue;out[i]=Math.round(out[i]*(1-amount)+b*amount);out[i+1]=Math.round(out[i+1]*(1-amount)+g*amount);out[i+2]=Math.round(out[i+2]*(1-amount)+r*amount);}
  return out;
}
module.exports={warmBitmap};
