'use strict';
// Real Windows proof for the quick screen reader (CAT-A324): the same window, read through a plain bitmap and through a PNG, must give the
// same words, and each part is timed. The reader is also timed cold, and after it was woken by the first words of a request.
const wait=ms=>new Promise(done=>setTimeout(done,ms));
async function run({assert,front,capture}){
  const {windowsOcr,warmOcr,closeOcr}=require('../core/screen-text.cjs'),window=await front(),mid=list=>[...list].sort((a,b)=>a-b)[list.length>>1];
  const read=async png=>{const t0=performance.now(),shot=await capture(window,{png}),t1=performance.now();
    try{const {results:[one]=[]}=await windowsOcr([shot.file],{words:true});return {take:Math.round(t1-t0),read:Math.round(performance.now()-t1),size:one?.width+'x'+one?.height,words:(one?.lines||[]).map(l=>l.words.map(w=>w.text).join(' ')).join(' / ')};}finally{await shot.cleanup();}};
  const plain=[],packed=[];
  for(let i=0;i<4;i++){await wait(2500);plain.push(await read(false));await wait(2500);packed.push(await read(true));}
  closeOcr();const cold=await read(false);closeOcr();warmOcr();await wait(2500);const woken=await read(false);
  const menu=x=>/File Edit[^/]*/.exec(x.words)?.[0].trim()||'';
  const show=list=>`take ${mid(list.map(x=>x.take))} ms, read ${mid(list.map(x=>x.read))} ms`;
  assert(`A window is read through a plain bitmap, with the same words as a PNG (CAT-A324) · bitmap: ${show(plain)} · PNG: ${show(packed)} · picture ${plain[0].size} · “${plain[0].words.slice(0,60)}”`,
    // The menu line is compared: the blinking cursor and the mouse stand in the typed text and change it from picture to picture.
    plain.every((x,i)=>menu(x)!==''&&menu(x)===menu(packed[i])&&x.size===packed[i].size));
  assert(`The screen reader is awake before it is needed (CAT-A324) · reading cold ${cold.read} ms, woken ${woken.read} ms`,menu(woken)!==''&&menu(woken)===menu(cold)&&woken.read<cold.read);
}
module.exports={run};
