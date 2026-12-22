'use strict';
// Voice stage timing (engine B01). One trace per spoken request, on one monotonic clock, from the worker's own events:
// wake → capture started → first live words → endpoint → final transcript → verified result → first audible speech.
// Only stage names and durations are kept: no words, no audio, no device names. Lives in memory until Talby closes.
const STAGES=['wake','capture','firstWords','endpoint','transcript','acted','spoken'];
const pct=(a,p)=>a.length?a[Math.min(a.length-1,Math.floor(p*a.length))]:null;
// Segments reported to the person and to benchmarks; each is [name, from, to].
const SEGMENTS=[['wakeToListening','wake','capture'],['firstWords','capture','firstWords'],['endpointToText','endpoint','transcript'],['textToResult','transcript','acted'],['resultToSpeech','acted','spoken'],['endToEnd','endpoint','acted']];
class VoiceTrace{
  constructor({now=()=>performance.now(),limit=200}={}){this.now=now;this.limit=limit;this.rows=[];this.cur=null;}
  // event: a worker event type. Unknown types are ignored.
  mark(stage,{id=null}={}){
    if(!STAGES.includes(stage))return false;
    const t=this.now();
    if(stage==='wake'||stage==='capture'&&!this.cur||this.cur?.done&&stage==='capture'){this.cur={t:{},id,done:false};}
    if(!this.cur)return false;
    if(this.cur.t[stage]===undefined)this.cur.t[stage]=t;     // first occurrence wins (later partials are revisions)
    return true;
  }
  // Closes the current trace (called when the request is fully handled, spoken or not).
  finish(outcome='ok'){
    const c=this.cur;this.cur=null;if(!c||!Object.keys(c.t).length)return null;
    const seg={};for(const [name,a,b] of SEGMENTS)if(c.t[a]!==undefined&&c.t[b]!==undefined&&c.t[b]>=c.t[a])seg[name]=Math.round(c.t[b]-c.t[a]);
    const row={seg,outcome:outcome==='ok'?'ok':'failed'};this.rows.push(row);if(this.rows.length>this.limit)this.rows.shift();return row;
  }
  summary(){
    return SEGMENTS.map(([name])=>{const v=this.rows.map(r=>r.seg[name]).filter(Number.isFinite).sort((a,b)=>a-b);
      return {name,count:v.length,p50Ms:pct(v,.5),p95Ms:pct(v,.95),maxMs:v.at(-1)??null};}).filter(s=>s.count);
  }
  clear(){this.rows=[];this.cur=null;}
}
module.exports={VoiceTrace,STAGES,SEGMENTS};
