'use strict';
const {DatabaseSync}=require('node:sqlite');
const {randomUUID}=require('node:crypto');
const {hash,token,periodFor,fail}=require('./policy.cjs');
const {migrate}=require('./migrations.cjs');
const {validatePlans}=require('./plan-policy.cjs');
class Store {
  constructor(file=':memory:',now=Date.now,plans){this.now=now;this.plans=validatePlans(plans);this.db=new DatabaseSync(file);this.db.exec(`
    PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, subject TEXT UNIQUE NOT NULL, email TEXT NOT NULL, plan TEXT NOT NULL DEFAULT 'free', paid_from INTEGER NOT NULL DEFAULT 0, paid_until INTEGER NOT NULL DEFAULT 0, customer TEXT UNIQUE, subscription TEXT UNIQUE, billing_hold INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),family TEXT NOT NULL,kind TEXT NOT NULL,expires INTEGER NOT NULL,used INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS flows(hash TEXT PRIMARY KEY,kind TEXT NOT NULL,payload TEXT NOT NULL,expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS requests(user_id TEXT NOT NULL REFERENCES users(id),id TEXT NOT NULL,prompt_hash TEXT NOT NULL,period TEXT NOT NULL,day TEXT NOT NULL,state TEXT NOT NULL,cost INTEGER NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(user_id,id));
    CREATE TABLE IF NOT EXISTS health(route TEXT PRIMARY KEY,until_at INTEGER NOT NULL,failures INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,type TEXT NOT NULL,received INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS rate_limits(key TEXT PRIMARY KEY,count INTEGER NOT NULL,until_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS request_period ON requests(user_id,period);
    CREATE INDEX IF NOT EXISTS request_day ON requests(day);
    CREATE INDEX IF NOT EXISTS session_family ON sessions(family);
  `);migrate(this.db,this.now());}
  transaction(fn){this.db.exec('BEGIN IMMEDIATE');try{const value=fn();this.db.exec('COMMIT');return value;}catch(e){this.db.exec('ROLLBACK');throw e;}}
  user(id){return this.db.prepare('SELECT * FROM users WHERE id=?').get(id);}
  identity(subject,email){const id=randomUUID();this.db.prepare('INSERT INTO users(id,subject,email) VALUES(?,?,?) ON CONFLICT(subject) DO UPDATE SET email=excluded.email').run(id,subject,email);return this.db.prepare('SELECT * FROM users WHERE subject=?').get(subject);}
  putFlow(kind,payload,ttl=300000){const value=token();this.db.prepare('INSERT INTO flows VALUES(?,?,?,?)').run(hash(value),kind,JSON.stringify(payload),this.now()+ttl);return value;}
  takeFlow(value,kind){return this.transaction(()=>{const row=this.db.prepare('SELECT * FROM flows WHERE hash=? AND kind=?').get(hash(value),kind);if(!row||row.expires<this.now())fail(400,'expired','This sign-in link expired. Start again.');this.db.prepare('DELETE FROM flows WHERE hash=?').run(row.hash);return JSON.parse(row.payload);});}
  issue(userId,family=randomUUID()){
    const access=token(),refresh=token(),now=this.now();
    const expiresAt=now+900000;
    this.db.prepare(`INSERT INTO sessions(hash,user_id,family,kind,expires)
      VALUES(?,?,?,'access',?), (?,?,?,'refresh',?)`).run(
      hash(access),userId,family,expiresAt,
      hash(refresh),userId,family,now+30*86400000
    );
    return {access,refresh,expiresAt};
  }
  authenticate(value){if(typeof value!=='string'||value.length>200)fail(401,'auth','Sign in to use Talby AI.');const row=this.db.prepare("SELECT * FROM sessions WHERE hash=? AND kind='access' AND used=0 AND expires>?").get(hash(value),this.now());if(!row)fail(401,'auth','Your session expired. Sign in again.');return this.user(row.user_id);}
  refresh(value){return this.transaction(()=>{
    const row=this.db.prepare("SELECT * FROM sessions WHERE hash=? AND kind='refresh'").get(hash(String(value)));
    if(!row||row.expires<=this.now())return {invalid:true};
    if(row.used){this.db.prepare('DELETE FROM sessions WHERE family=?').run(row.family);return {invalid:true};}
    this.db.prepare('UPDATE sessions SET used=1 WHERE hash=?').run(row.hash);
    this.db.prepare("DELETE FROM sessions WHERE family=? AND kind='access'").run(row.family);
    return this.issue(row.user_id,row.family);
  });}
  logout(access){const row=this.db.prepare('SELECT family FROM sessions WHERE hash=?').get(hash(access));if(row)this.db.prepare('DELETE FROM sessions WHERE family=?').run(row.family);}
  limit(key,max,windowMs){this.transaction(()=>{const row=this.db.prepare('SELECT * FROM rate_limits WHERE key=?').get(key),now=this.now();if(row&&row.until_at>now&&row.count>=max)fail(429,'rate','Too many requests. Please wait a moment.',{resetAt:row.until_at});this.db.prepare('INSERT INTO rate_limits VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET count=excluded.count,until_at=excluded.until_at').run(key,row&&row.until_at>now?row.count+1:1,row&&row.until_at>now?row.until_at:now+windowMs);});}
  usage(user){const p=periodFor(user,this.now(),this.plans),row=this.db.prepare("SELECT COALESCE(sum(CASE WHEN state IN ('reserved','done') THEN 1 ELSE 0 END),0) AS used,COALESCE(sum(cost),0) AS cost FROM requests WHERE user_id=? AND period=? AND state!='released'").get(user.id,p.key),daily=this.db.prepare("SELECT count(*) AS used FROM requests WHERE user_id=? AND day=? AND state IN ('reserved','done')").get(user.id,p.day);return {plan:p.plan,name:p.policy.name,used:row.used,limit:p.policy.periodRequests,remaining:Math.max(0,p.policy.periodRequests-row.used),dailyRemaining:Math.max(0,p.policy.dailyRequests-daily.used),resetAt:p.end,dailyResetAt:Date.parse(p.day+'T00:00:00Z')+86400000,costMicro:row.cost,cloudBudgetUsedPercent:Math.min(100,Math.floor(100*row.cost/p.policy.budgetMicro))};}
  reserve(user,id,promptHash,cost,globalBudget,freeBudget=globalBudget){return this.transaction(()=>{
    if(this.db.prepare('SELECT 1 FROM requests WHERE user_id=? AND id=?').get(user.id,id))fail(409,'duplicate','This request was already received. It will not run twice.');
    const usage=this.usage(user),p=periodFor(user,this.now(),this.plans);
    if(!usage.remaining||!usage.dailyRemaining)fail(429,'quota','Your Talby AI allowance is resting. Local actions still work.',{resetAt:Math.max(usage.remaining?0:usage.resetAt,usage.dailyRemaining?0:usage.dailyResetAt),upgrade:usage.plan==='free'});
    if(!Number.isSafeInteger(cost)||cost<1||!Number.isSafeInteger(globalBudget)||globalBudget<1||!Number.isSafeInteger(freeBudget)||freeBudget<0||freeBudget>globalBudget)throw new Error('Invalid budget reservation.');
    if(usage.costMicro+cost>p.policy.budgetMicro)fail(429,'budget','This task exceeds your remaining Talby AI allowance. Local actions still work.',{resetAt:p.end,upgrade:p.plan==='free'});
    const spent=this.db.prepare("SELECT COALESCE(sum(cost),0) AS total, COALESCE(sum(CASE WHEN period=? THEN cost ELSE 0 END),0) AS free FROM requests WHERE day=? AND state!='released'").get(`day:${p.day}`,p.day);
    if(spent.total+cost>globalBudget)fail(503,'capacity','Talby AI is at capacity. Please try later. Local actions still work.');
    if(p.plan==='free'&&spent.free+cost>freeBudget)fail(429,'free_capacity','Today’s sponsored cloud capacity has been used. Local actions and on-device AI remain available.',{resetAt:usage.dailyResetAt,upgrade:true});
    this.db.prepare('INSERT INTO requests VALUES(?,?,?,?,?,?,?,?)').run(user.id,id,promptHash,p.key,p.day,'reserved',cost,this.now());return usage;
  });}
  settle(userId,id,state,cost){
    if(!['done','failed','released'].includes(state)||!Number.isSafeInteger(cost)||cost<0)throw new Error('Invalid request settlement.');
    // Record the full exposure even if a provider reports an overrun; never hide actual spend.
    this.db.prepare("UPDATE requests SET state=?,cost=? WHERE user_id=? AND id=? AND state='reserved'").run(state,cost,userId,id);
  }
  registerPolicy(policy){this.transaction(()=>{const definition=JSON.stringify(policy),existing=this.db.prepare('SELECT definition FROM routing_policies WHERE version=?').get(policy.version);if(existing&&existing.definition!==definition)throw new Error('Routing policy versions are immutable; use a new version.');this.db.prepare('INSERT OR IGNORE INTO routing_policies VALUES(?,?,?)').run(policy.version,definition,this.now());this.db.prepare('INSERT INTO routing_audit(version,created) VALUES(?,?)').run(policy.version,this.now());});}
  startAttempt({userId,requestId,attempt,route,plan,category,policyVersion,estimated}){
    const prices=Object.fromEntries(['inputUsdPerMillion','outputUsdPerMillion','cachedInputUsdPerMillion','cacheWriteUsdPerMillion','cacheWrite1hUsdPerMillion','requiresCacheWriteUsage','verifiedAt','priceSource'].filter(key=>route[key]!==undefined).map(key=>[key,route[key]]));
    this.db.prepare('INSERT INTO provider_attempts(user_id,request_id,attempt,route,model,provider,plan,category,policy_version,state,estimated_micro,held_micro,started,price_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(userId,requestId,attempt,route.id,route.model,route.provider,plan,category,policyVersion,'started',estimated,estimated,this.now(),JSON.stringify(prices));
  }
  syncModelCatalog(catalog){this.transaction(()=>{for(const model of catalog.models){const definition=JSON.stringify(model);this.db.prepare('INSERT OR IGNORE INTO model_catalog VALUES(?,?,?,?,?)').run(model.provider,model.model,hash(definition),definition,this.now());}});}
  finishAttempt(userId,requestId,attempt,{state,cost=null,usage=null,error=null}){
    if(!['completed','failed','cancelled'].includes(state)||cost!==null&&(!Number.isSafeInteger(cost)||cost<0))throw new Error('Invalid attempt settlement.');
    const known=n=>Number.isSafeInteger(n)&&n>=0?n:null;
    this.db.prepare("UPDATE provider_attempts SET state=?,actual_micro=?,held_micro=CASE WHEN ? IS NULL THEN estimated_micro ELSE 0 END,input_tokens=?,output_tokens=?,cached_tokens=?,cache_write_tokens=?,reasoning_tokens=?,ended=?,error_kind=?,usage_json=? WHERE user_id=? AND request_id=? AND attempt=? AND state='started'").run(state,cost,cost,known(usage?.input),known(usage?.output),known(usage?.cachedInput),usage?known((usage.cacheWrite5m??0)+(usage.cacheWrite1h??0)):null,known(usage?.reasoning),this.now(),error,usage?JSON.stringify(usage):null,userId,requestId,attempt);
  }
  reconcileCost({id,userId,requestId,attempt,actualMicro}){return this.transaction(()=>{
    if(typeof id!=='string'||!/^[a-zA-Z0-9:_-]{1,120}$/.test(id)||!Number.isSafeInteger(actualMicro)||actualMicro<0)throw new Error('Invalid cost reconciliation.');
    const prior=this.db.prepare('SELECT * FROM cost_reconciliations WHERE id=?').get(id);
    if(prior){if(prior.user_id!==userId||prior.request_id!==requestId||prior.attempt!==attempt||prior.actual_micro!==actualMicro)fail(409,'reconciliation','Reconciliation identifier was already used.');return false;}
    const row=this.db.prepare('SELECT * FROM provider_attempts WHERE user_id=? AND request_id=? AND attempt=?').get(userId,requestId,attempt);
    if(!row||row.state==='started')fail(409,'reconciliation','Only finished provider attempts can be reconciled.');
    const old=row.actual_micro??row.held_micro;
    this.db.prepare('UPDATE provider_attempts SET actual_micro=?,held_micro=0 WHERE user_id=? AND request_id=? AND attempt=?').run(actualMicro,userId,requestId,attempt);
    this.db.prepare('UPDATE requests SET cost=MAX(0,cost+?) WHERE user_id=? AND id=?').run(actualMicro-old,userId,requestId);
    this.db.prepare('INSERT INTO cost_reconciliations VALUES(?,?,?,?,?,?)').run(id,userId,requestId,attempt,actualMicro,this.now());return true;
  });}
  routeStats(route,category){const rows=this.db.prepare("SELECT state,started,ended FROM provider_attempts WHERE route=? AND category=? AND state!='started' ORDER BY started DESC LIMIT 200").all(route,category);const complete=rows.filter(r=>r.state==='completed');return {samples:rows.length,completed:complete.length,latencyMs:complete.length?complete.reduce((sum,r)=>sum+r.ended-r.started,0)/complete.length:null,quality:null};}
  // GDPR access (Art. 15/20): everything the gateway keeps about one account, never other users' rows or secrets.
  exportAccount(userId){
    const user=this.user(userId);if(!user)fail(404,'account','Account not found.');
    const requests=this.db.prepare('SELECT id,period,day,state,cost AS costMicro,created FROM requests WHERE user_id=? ORDER BY created').all(userId);
    const attempts=this.db.prepare('SELECT request_id AS requestId,attempt,route,model,provider,plan,category,state,actual_micro AS actualMicro,held_micro AS heldMicro,input_tokens AS inputTokens,output_tokens AS outputTokens,cached_tokens AS cachedTokens,started,ended,error_kind AS errorKind FROM provider_attempts WHERE user_id=? ORDER BY started').all(userId);
    const sessions=this.db.prepare("SELECT count(*) AS n FROM sessions WHERE user_id=? AND expires>?").get(userId,this.now()).n;
    return {format:'talby-account-export',version:1,generatedAt:new Date(this.now()).toISOString(),
      account:{id:user.id,email:user.email,plan:user.plan,paidFrom:user.paid_from||null,paidUntil:user.paid_until||null,hasPaymentCustomer:!!user.customer,hasSubscription:!!user.subscription},
      activeSessions:sessions,requests,providerAttempts:attempts,tolbyCloud:this.tolbyCloud?this.tolbyCloud.exportData(userId):undefined,
      note:'Talby stores request metadata and costs, not your prompts or answers. Conversations stay on your device. Payment records are held by Stripe.'};
  }
  // GDPR erasure (Art. 17). Refuses while a paid subscription is still running so nobody keeps being charged for a deleted account.
  deleteAccount(userId){return this.transaction(()=>{
    const user=this.user(userId);if(!user)fail(404,'account','Account not found.');
    if(user.subscription&&user.paid_until>this.now())fail(409,'subscription_active','Cancel Premium in Account & plan first. You can delete your account once the subscription has ended.',{paidUntil:user.paid_until});
    const counts={};
    counts.providerAttempts=Number(this.db.prepare('DELETE FROM provider_attempts WHERE user_id=?').run(userId).changes);
    counts.requests=Number(this.db.prepare('DELETE FROM requests WHERE user_id=?').run(userId).changes);
    counts.sessions=Number(this.db.prepare('DELETE FROM sessions WHERE user_id=?').run(userId).changes);
    // Tolby while your PC is off (server/tolby-cloud.cjs): its tables exist only once the runner has started.
    for(const table of ['tolby_jobs','tolby_inbox']){try{counts[table]=Number(this.db.prepare(`DELETE FROM ${table} WHERE user_id=?`).run(userId).changes);}catch{}}
    this.db.prepare('DELETE FROM users WHERE id=?').run(userId);
    return {deleted:true,counts};
  });}
  financials(since=this.now()-30*86400000){
    if(!Number.isSafeInteger(since)||since<this.now()-93*86400000||since>this.now())throw new Error('Financial range must be within retained history.');
    const grouped=field=>this.db.prepare(`SELECT ${field} AS dimension,count(*) AS attempts,sum(CASE WHEN state='completed' THEN 1 ELSE 0 END) AS completed,sum(CASE WHEN state='failed' THEN 1 ELSE 0 END) AS failed,sum(CASE WHEN attempt>1 THEN 1 ELSE 0 END) AS fallbacks,avg(CASE WHEN ended IS NOT NULL THEN ended-started END) AS latency_ms,sum(estimated_micro) AS estimated_micro,sum(actual_micro) AS measured_micro,sum(held_micro) AS held_micro,sum(CASE WHEN actual_micro IS NULL THEN 1 ELSE 0 END) AS unpriced_attempts FROM provider_attempts WHERE started>=? GROUP BY ${field}`).all(since);
    return {currency:'USD',unit:'micro-USD',since,generatedAt:this.now(),byModel:grouped('route'),byCategory:grouped('category'),byPlan:grouped('plan'),revenue:null,paymentFees:null,otherVariableCosts:null,contributionMargin:null,note:'Provider response completion is not answer-quality verification. Measured costs use reported usage and configured rates, not imported invoices. Unknown charges remain held estimates. Revenue, tax, fees and infrastructure costs are not imported; profit is unknown.'};
  }
  available(route){return !(this.db.prepare('SELECT until_at FROM health WHERE route=?').get(route)?.until_at>this.now());}
  unhealthy(route,ms=30000){
    const until=Math.min(Number.MAX_SAFE_INTEGER,this.now()+Math.max(1000,ms));
    this.db.prepare('INSERT INTO health VALUES(?,?,1) ON CONFLICT(route) DO UPDATE SET until_at=MAX(health.until_at,excluded.until_at),failures=failures+1').run(route,until);
  }
  healthy(route){this.db.prepare('DELETE FROM health WHERE route=? AND until_at<=?').run(route,this.now());}
  clean(){const now=this.now();this.db.prepare("UPDATE requests SET state='failed' WHERE state='reserved' AND created<?").run(now-600000);this.db.prepare('DELETE FROM flows WHERE expires<?').run(now);this.db.prepare('DELETE FROM sessions WHERE expires<?').run(now);this.db.prepare('DELETE FROM rate_limits WHERE until_at<?').run(now);this.db.prepare('DELETE FROM requests WHERE created<?').run(now-93*86400000);this.db.prepare('DELETE FROM events WHERE received<?').run(now-180*86400000);}
  close(){this.db.close();}
}
module.exports={Store};
