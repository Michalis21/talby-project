'use strict';
// Hands off (borrowed from Skydive's "user input always wins", on Windows and with no cloud): while Talby runs a
// multi-step job you can take over. Moving the mouse pauses the job at the next safe step, and pressing Escape twice
// stops it. Pure logic; main.cjs feeds it the cursor position and the Escape key and acts on the verdict.
const MOVE_PX=80,ESC_WINDOW_MS=900,SAMPLES=2;
class HandsOff{
  constructor({now=Date.now,movePx=MOVE_PX}={}){this.now=now;this.movePx=movePx;this.reset();}
  reset(){this.base=null;this.over=0;this.lastEsc=0;}
  // Talby moved the cursor itself (a click it was asked to make): that is not a takeover.
  ack(point){this.base=point?{x:point.x,y:point.y}:null;this.over=0;}
  // Two samples in a row at least movePx from where the job started: a person moved the mouse, not a flicker.
  sample(point){
    if(!point)return null;if(!this.base){this.base={x:point.x,y:point.y};return null;}
    const far=Math.hypot(point.x-this.base.x,point.y-this.base.y)>=this.movePx;
    this.over=far?this.over+1:0;if(this.over>=SAMPLES){this.over=0;this.base={x:point.x,y:point.y};return 'takeover';}return null;
  }
  // First Escape warns, a second within 0.9 s stops. Returns 'warn' | 'stop'.
  escape(){const t=this.now();if(this.lastEsc&&t-this.lastEsc<=ESC_WINDOW_MS){this.lastEsc=0;return 'stop';}this.lastEsc=t;return 'warn';}
}
module.exports={HandsOff,MOVE_PX,ESC_WINDOW_MS};
