'use strict';
// Pausing for a situation (CAT-A388) and starting the same player again afterwards, never another one.
const {mediaSession,appName,APP_TARGETS}=require('./media-session.cjs');
// A call in the browser can show up as something that plays. It must never be paused.
const CALL=/\b(?:meet|zoom|teams|webex|whereby|jitsi|skype|meeting|call)\b/i;
const targetOf=id=>Object.keys(APP_TARGETS).find(key=>new RegExp(APP_TARGETS[key],'i').test(id))||null;
function situationMedia({signal,session=mediaSession}={}){
  let id='';
  const status=async()=>(await session('status',{signal})).sessions||[];
  return {
    nameOf:appName,
    playing:async()=>{
      const on=(await status()).filter(s=>s.status==='Playing');
      // With a call and music in one browser, Windows can't pause just the music.
      const calls=on.filter(s=>CALL.test(s.title+' '+s.artist)).map(s=>s.app);
      id=on.find(s=>targetOf(s.app)&&!calls.includes(s.app))?.app||'';return id;},
    pause:async()=>(await session('pause',{app:targetOf(id),signal})).outcome==='paused',
    resume:async app=>{const target=targetOf(app);if(!target||!(await status()).some(s=>s.app===app&&s.status==='Paused'))return false;return (await session('play',{app:target,signal})).outcome==='playing';}
  };
}
module.exports={situationMedia};
