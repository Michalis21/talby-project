'use strict';
// Tolby while your PC is off (Premium, opt-in). Dots run on a cloud computer; Tolby stays local-first and adds a small,
// read-only cloud runner for the two jobs that are worth running when the PC sleeps:
//   - page and price watches ("tell me when it drops below 80"), and
//   - a morning brief question answered by the cloud AI within the Premium allowance (when an answer function is wired).
// The runner can only READ a public https page or answer a question. It cannot send, buy, change or control anything, and it
// never sees your files, screen, clipboard or calendar. What it finds waits in an inbox until Talby opens, then shows in the shore log.
// What it stores per job: the address or question you chose, the last page fingerprint and a short text excerpt for comparison.
const dns=require('node:dns').promises,net=require('node:net');
const {fail}=require('./policy.cjs');
const {pageText,compareWatch,checkPrice,checkMention}=require('../src/core/scheduled.cjs');
const LIMITS=Object.freeze({jobs:8,everyMin:3600000,everyDefault:6*3600000,everyMax:7*24*3600000,inbox:50,inboxDays:30,bytes:512*1024,timeout:8000,excerpt:2000,perTick:20});
const clip=(s,n)=>String(s??'').replace(/[\r\n\t]+/g,' ').replace(/\s+/g,' ').trim().slice(0,n);

// Public addresses only. A watch must never be a way to reach the server's own network or a cloud metadata address.
function privateAddress(ip){
  if(net.isIPv4(ip)){const [a,b]=ip.split('.').map(Number);return a===0||a===10||a===127||(a===100&&b>=64&&b<=127)||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||(a===192&&b===168)||(a===192&&b===0)||(a===198&&(b===18||b===19))||a>=224;}
  if(net.isIPv6(ip)){const s=ip.toLowerCase();if(s==='::1'||s==='::')return true;if(s.startsWith('::ffff:'))return privateAddress(s.slice(7));return /^f[cd]/.test(s)||/^fe[89ab]/.test(s)||s.startsWith('ff');}
  return true;
}
async function assertPublicHttps(raw,lookup=dns.lookup){
  let u;try{u=new URL(raw);}catch{fail(400,'url','Use a full https address.');}
  if(u.protocol!=='https:'||u.username||u.password||(u.port&&u.port!=='443'))fail(400,'url','Only plain https addresses (port 443, no password in the address) can be watched.');
  const host=u.hostname.replace(/^\[|\]$/g,'');
  if(net.isIP(host)){if(privateAddress(host))fail(400,'url','That address is not a public website.');return u;}
  if(!/^[a-z0-9.-]+$/i.test(host)||!host.includes('.')||/\.(?:local|internal|localhost|lan|home|corp)$/i.test(host))fail(400,'url','That address is not a public website.');
  let addrs;try{addrs=await lookup(host,{all:true});}catch{fail(400,'url','That website could not be found.');}
  if(!addrs.length||addrs.some(a=>privateAddress(a.address)))fail(400,'url','That address is not a public website.');
  return u;
}
// Fetch one public page: manual redirects (each hop re-checked), a size cap and a timeout.
async function fetchPublicText(raw,{fetchImpl=fetch,lookup=dns.lookup,signal}={}){
  let url=raw;
  for(let hop=0;hop<4;hop++){
    const u=await assertPublicHttps(url,lookup),abort=AbortSignal.timeout(LIMITS.timeout);
    const res=await fetchImpl(u.href,{redirect:'manual',signal:signal?AbortSignal.any([signal,abort]):abort,headers:{'user-agent':'TolbyWatch/1','accept':'text/html,text/plain;q=0.9'}});
    if([301,302,303,307,308].includes(res.status)){const next=res.headers.get('location');if(!next)fail(502,'watch','The page redirected nowhere.');url=new URL(next,u).href;continue;}
    if(!res.ok)fail(502,'watch','The page answered '+res.status+'.');
    const type=String(res.headers.get('content-type')||'');if(!/text\/|html|json|xml/i.test(type))fail(502,'watch','That page is not text.');
    const reader=res.body?.getReader?.();let bytes=0,chunks=[];
    if(reader){for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>LIMITS.bytes){await reader.cancel();break;}chunks.push(Buffer.from(value));}}
    else chunks=[Buffer.from(await res.text()).subarray(0,LIMITS.bytes)];
    return Buffer.concat(chunks).toString('utf8');
  }
  fail(502,'watch','Too many redirects.');
}

class TolbyCloud{
  constructor({db,now=Date.now,fetchText=fetchPublicText,answer=null}){this.db=db;this.now=now;this.fetchText=fetchText;this.answer=answer;
    db.exec(`CREATE TABLE IF NOT EXISTS tolby_jobs(user_id TEXT NOT NULL,id TEXT NOT NULL,kind TEXT NOT NULL,spec TEXT NOT NULL,every_ms INTEGER NOT NULL,next INTEGER NOT NULL,state TEXT NOT NULL DEFAULT '{}',PRIMARY KEY(user_id,id));
      CREATE TABLE IF NOT EXISTS tolby_inbox(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,at INTEGER NOT NULL,title TEXT NOT NULL,text TEXT NOT NULL,why TEXT NOT NULL,seen INTEGER NOT NULL DEFAULT 0);
      CREATE INDEX IF NOT EXISTS tolby_inbox_user ON tolby_inbox(user_id,at);CREATE INDEX IF NOT EXISTS tolby_jobs_next ON tolby_jobs(next);`);}
  // Replaces the user's whole job list (the PC is the source of truth). Validates everything; stores nothing on error.
  async setJobs(userId,jobs){
    if(!Array.isArray(jobs)||jobs.length>LIMITS.jobs)fail(400,'jobs','At most '+LIMITS.jobs+' jobs can run while your PC is off.');
    const clean=[];
    for(const [i,j] of jobs.entries()){
      if(!j||typeof j!=='object')fail(400,'jobs','Invalid job.');
      const id=clip(j.id||'job'+i,40).replace(/[^\w-]/g,'');if(!id||clean.some(c=>c.id===id))fail(400,'jobs','Each job needs its own id.');
      const every=Math.min(LIMITS.everyMax,Math.max(LIMITS.everyMin,Number.isFinite(j.everyMs)?Math.floor(j.everyMs):LIMITS.everyDefault));
      if(j.kind==='watch'){
        const u=await assertPublicHttps(String(j.url||''));const when=j.when&&['below','above'].includes(j.when.op)&&Number.isFinite(j.when.value)&&j.when.value>0&&j.when.value<=1e9?{op:j.when.op,value:j.when.value}:j.when&&j.when.op==='mentions'&&typeof j.when.text==='string'&&j.when.text.trim().length>=2&&j.when.text.length<=60&&!/[\x00-\x1f]/.test(j.when.text)?{op:'mentions',text:j.when.text.trim()}:null;
        clean.push({id,kind:'watch',spec:{url:u.href.slice(0,600),label:clip(j.label||u.hostname,80),...(when?{when}:{})},every});
      }else if(j.kind==='brief'){
        const text=clip(j.text,300);if(text.length<5)fail(400,'jobs','A brief needs a question of at least 5 characters.');
        if(/\b(?:delete|remove|send|email|buy|pay|order|book|post|publish|upload|install)\b/i.test(text))fail(400,'jobs','Cloud Tolby only reads and answers; it never sends, buys or changes anything.');
        clean.push({id,kind:'brief',spec:{text,label:clip(j.label||'Morning brief',80)},every:Math.max(every,20*3600000)});
      }else fail(400,'jobs','Cloud Tolby runs page watches and brief questions only.');
    }
    const t=this.now();
    this.db.exec('BEGIN IMMEDIATE');
    try{
      const keep=new Map(this.db.prepare('SELECT id,spec,state,next FROM tolby_jobs WHERE user_id=?').all(userId).map(r=>[r.id,r]));
      this.db.prepare('DELETE FROM tolby_jobs WHERE user_id=?').run(userId);
      const ins=this.db.prepare('INSERT INTO tolby_jobs(user_id,id,kind,spec,every_ms,next,state) VALUES(?,?,?,?,?,?,?)');
      for(const c of clean){const spec=JSON.stringify(c.spec),old=keep.get(c.id),same=old&&old.spec===spec;ins.run(userId,c.id,c.kind,spec,c.every,same?old.next:t+60000,same?old.state:'{}');}
      this.db.exec('COMMIT');
    }catch(e){this.db.exec('ROLLBACK');throw e;}
    return {jobs:clean.length};
  }
  jobs(userId){return this.db.prepare('SELECT id,kind,spec,every_ms AS everyMs,next FROM tolby_jobs WHERE user_id=? ORDER BY id').all(userId).map(r=>({...r,spec:JSON.parse(r.spec)}));}
  post(userId,{title,text,why}){
    const t=this.now(),id=userId.slice(0,8)+'-'+t+'-'+Math.random().toString(36).slice(2,8);
    this.db.prepare('INSERT INTO tolby_inbox(id,user_id,at,title,text,why) VALUES(?,?,?,?,?,?)').run(id,userId,t,clip(title,100),clip(text,600),clip(why,160));
    this.db.prepare('DELETE FROM tolby_inbox WHERE user_id=? AND id NOT IN (SELECT id FROM tolby_inbox WHERE user_id=? ORDER BY at DESC LIMIT ?)').run(userId,userId,LIMITS.inbox);
  }
  inbox(userId,{unseenOnly=true}={}){return this.db.prepare('SELECT id,at,title,text,why,seen FROM tolby_inbox WHERE user_id=? '+(unseenOnly?'AND seen=0 ':'')+'ORDER BY at DESC LIMIT ?').all(userId,LIMITS.inbox);}
  ack(userId,ids){if(!Array.isArray(ids)||ids.length>LIMITS.inbox)fail(400,'ack','Invalid list.');const st=this.db.prepare('UPDATE tolby_inbox SET seen=1 WHERE user_id=? AND id=?');for(const id of ids)st.run(userId,String(id).slice(0,80));return {acknowledged:ids.length};}
  purge(userId){const a=this.db.prepare('DELETE FROM tolby_jobs WHERE user_id=?').run(userId).changes,b=this.db.prepare('DELETE FROM tolby_inbox WHERE user_id=?').run(userId).changes;return {jobs:Number(a),inbox:Number(b)};}
  exportData(userId){return {jobs:this.jobs(userId).map(j=>({id:j.id,kind:j.kind,spec:j.spec,everyMs:j.everyMs})),inbox:this.inbox(userId,{unseenOnly:false})};}
  clean(){this.db.prepare('DELETE FROM tolby_inbox WHERE at<?').run(this.now()-LIMITS.inboxDays*86400000);}
  // One pass: runs the jobs that are due (bounded). A failing job backs off instead of hammering a site.
  async tick(isPremium=()=>true){
    const t=this.now(),due=this.db.prepare('SELECT user_id,id,kind,spec,every_ms,state FROM tolby_jobs WHERE next<=? ORDER BY next LIMIT ?').all(t,LIMITS.perTick);let ran=0;
    for(const j of due){
      const spec=JSON.parse(j.spec),prev=JSON.parse(j.state||'{}');let state=prev,next=t+j.every_ms;
      try{
        if(!isPremium(j.user_id)){next=t+24*3600000;}
        else if(j.kind==='watch'){
          const html=await this.fetchText(spec.url),text=pageText(html).slice(0,LIMITS.excerpt);
          if(spec.when?.op==='mentions'){const r=checkMention(spec.when,text,prev.text!==undefined?{text:prev.text}:null);state={text:text.slice(0,LIMITS.excerpt),fails:0};
            if(r.notify)this.post(j.user_id,{title:spec.label+' mentions '+spec.when.text,text:`“${r.quote}”`,why:'A phrase watch you set; checked while your PC was off.'});}
          else if(spec.when){const r=checkPrice(spec.when,text,prev.price?{price:prev.price}:null);state={price:r.price?{amount:r.price.amount,currency:r.price.currency,label:r.price.label}:null,fails:0};
            if(r.notify)this.post(j.user_id,{title:spec.label+': price condition met',text:`${spec.label} is now ${r.price.label} (you asked about ${spec.when.op} ${spec.when.value}).`,why:'A price watch you set; checked while your PC was off.'});}
          else{const r=compareWatch(prev.hash?{hash:prev.hash,text:prev.text}:null,html);state={hash:r.hash,text:r.text.slice(0,LIMITS.excerpt),fails:0};
            if(r.changed)this.post(j.user_id,{title:spec.label+' changed',text:r.summary||'The page changed.',why:'A page watch you set; checked while your PC was off.'});}
        }else if(j.kind==='brief'){
          if(!this.answer){next=t+j.every_ms;}
          else{const out=await this.answer(j.user_id,spec.text);if(out)this.post(j.user_id,{title:spec.label,text:out,why:'A brief you scheduled; written while your PC was off.'});state={fails:0};}
        }
        ran++;
      }catch(e){const fails=(prev.fails||0)+1;state={...prev,fails};next=t+Math.min(24*3600000,j.every_ms*Math.pow(2,Math.min(fails,4)));}
      this.db.prepare('UPDATE tolby_jobs SET next=?,state=? WHERE user_id=? AND id=?').run(next,JSON.stringify(state),j.user_id,j.id);
    }
    return {due:due.length,ran};
  }
}
// The brief answer for cloud Tolby: one short answer through the same router (and the same Premium budget and daily limits) as any
// Premium question. It only ever sees the question text you saved, never anything from your PC. Returns '' on any problem so the job just backs off.
function briefAnswerFor({store,router}){
  return async(userId,text)=>{
    const user=store.user(userId);if(!user||user.plan!=='premium'||!(user.paid_until>store.now()))return '';
    const ask='Answer briefly (at most 120 words), plain text, no links or markdown. This is a scheduled morning brief and you cannot see the person\u2019s PC, calendar or files, so give only what the question can be answered from general knowledge. Question: '+String(text||'').slice(0,300);
    const result=await router.ask(user,{text:ask,id:'tolby-brief-'+userId.slice(0,12),sessionId:'tolby-cloud'});
    return String(result?.answer||'').replace(/\s+/g,' ').trim().slice(0,600);
  };
}
module.exports={briefAnswerFor,TolbyCloud,LIMITS,privateAddress,assertPublicHttps,fetchPublicText};
