'use strict';
// A small in-memory record of how long Talby's own work took, so speed is measured on the real PC rather than guessed.
// It stores only a kind of request, the route it took and durations. Never the words of a request or an answer,
// and nothing is sent anywhere. It lives until Talby closes.
const KINDS=new Set(['ai','app','timer','system','browser','folder','plan','clarify','blocked','calculation','local','other']);
const ROUTES=new Set(['local','cloud','free','none']);
const num=value=>Number.isFinite(value)&&value>=0&&value<3600000?Math.round(value):null;
const percentile=(sorted,p)=>sorted.length?sorted[Math.min(sorted.length-1,Math.floor(p*sorted.length))]:null;

class LatencyLog{
  constructor({limit=300}={}){this.limit=limit;this.rows=[];}
  record({kind,route='none',source='text',ms,firstWordMs=null,outcome='success'}={}){
    const total=num(ms);if(total===null)return false;
    this.rows.push({kind:KINDS.has(kind)?kind:'other',route:ROUTES.has(route)?route:'none',source:source==='voice'?'voice':'text',
      ms:total,firstWordMs:num(firstWordMs),ok:outcome==='success'||outcome==='answered'||outcome==='verified'});
    if(this.rows.length>this.limit)this.rows.splice(0,this.rows.length-this.limit);
    return true;
  }
  // Groups by what the person asked for (answers also by where they were written).
  summary(){
    const groups=new Map();
    for(const row of this.rows){
      const key=row.kind==='ai'?'answer · '+row.route:row.kind;
      if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row);
    }
    return [...groups.entries()].map(([name,rows])=>{
      const times=rows.map(r=>r.ms).sort((a,b)=>a-b),words=rows.map(r=>r.firstWordMs).filter(v=>v!==null).sort((a,b)=>a-b);
      return {name,count:rows.length,p50Ms:percentile(times,.5),p95Ms:percentile(times,.95),maxMs:times.at(-1),
        firstWordP50Ms:words.length?percentile(words,.5):null,slowOverTwoSeconds:times.filter(t=>t>2000).length};
    }).sort((a,b)=>b.count-a.count);
  }
  clear(){this.rows=[];}
}
module.exports={LatencyLog};
