'use strict';
function remaining(timer,now=Date.now()){return timer.paused?Math.max(0,timer.remainingMs):Math.max(0,timer.due-now);}
function controlTimer(timers,{id,action,minutes=1},now=Date.now()){
  if(typeof id!=='string'||!['pause','resume','extend','cancel'].includes(action))throw new Error('Invalid timer control.');
  if(!Number.isInteger(minutes)||minutes<1||minutes>240)throw new Error('Add between 1 minute and 4 hours.');const timer=timers.find(t=>t.id===id&&!t.fired);if(!timer)throw new Error('This timer has already finished.');
  if(action==='cancel')return timers.filter(t=>t.id!==id);
  if(action==='pause'&&!timer.paused){timer.remainingMs=remaining(timer,now);timer.paused=true;}
  if(action==='resume'&&timer.paused){timer.due=now+remaining(timer,now);timer.paused=false;delete timer.remainingMs;}
  if(action==='extend'){const add=minutes*60000,left=remaining(timer,now);if(left+add>86400000)throw new Error('A timer can have up to 24 hours remaining.');if(timer.paused)timer.remainingMs=left+add;else timer.due+=add;timer.seconds=Math.min(86400,timer.seconds+minutes*60);}
  return timers;
}

function updateTimerRecords(database,timers,{save,read}){
  const before=database.timers;
  database.timers=timers;
  try{save();}
  catch(error){
    database.timers=before;
    error.notStarted=true;
    throw error;
  }
  try{
    const written=read();
    if(!Array.isArray(written)||JSON.stringify(written)!==JSON.stringify(timers))throw new Error('mismatch');
  }catch{
    throw Object.assign(new Error('Talby saved the timer data but could not read it back. Check Timers & Actions before retrying.'),{code:'PERSISTENCE_UNAVAILABLE',mayHaveRun:true});
  }
}
module.exports={remaining,controlTimer,updateTimerRecords};
