'use strict';

const {randomUUID}=require('node:crypto');
const DAY=86400000;
const TOKEN_FIELDS=['input_tokens','cached_input_tokens','uncached_input_tokens','cache_write_tokens','output_tokens','reasoning_tokens','total_tokens'];
const CONTEXT_FIELDS=['system_instructions','conversation_history','retrieved_files','tool_definitions','tool_results','user_input','prior_model_output','other_context'];
const integer=value=>Number.isSafeInteger(value)&&value>=0?value:null;
const label=value=>typeof value==='string'&&/^[a-z0-9][a-z0-9._:/@-]{0,119}$/i.test(value)?value:null;
const uuid=value=>typeof value==='string'&&/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(value)?value:null;
const bool=value=>typeof value==='boolean'?value:null;
const oneOf=(value,values)=>values.includes(value)?value:null;
const knownSum=values=>values.length&&values.every(value=>integer(value)!==null)?integer(values.reduce((a,b)=>a+b,0)):null;

function countedUsage({input,cached,uncached,written,output,reasoning,total}={}){
  input=integer(input);cached=integer(cached);output=integer(output);
  if(input!==null&&cached!==null&&cached>input)cached=null;
  return {input_tokens:input,cached_input_tokens:cached,
    uncached_input_tokens:integer(uncached)??(input!==null&&cached!==null?input-cached:null),
    cache_write_tokens:integer(written),output_tokens:output,reasoning_tokens:integer(reasoning),
    total_tokens:integer(total)??knownSum([input,output])};
}

// Keep incomplete metrics unknown. Billing uses its existing independent meter.
function responseUsage(provider,data){
  const u=provider==='google'?data?.usageMetadata:data?.usage;
  if(!u||typeof u!=='object')return countedUsage();
  if(provider==='openai')return countedUsage({input:u.input_tokens,cached:u.input_tokens_details?.cached_tokens,output:u.output_tokens,reasoning:u.output_tokens_details?.reasoning_tokens,total:u.total_tokens});
  if(provider==='anthropic')return countedUsage({
    input:knownSum([u.input_tokens,u.cache_read_input_tokens,u.cache_creation_input_tokens]),
    cached:u.cache_read_input_tokens,written:u.cache_creation_input_tokens,output:u.output_tokens
  });
  if(provider==='google')return countedUsage({input:u.promptTokenCount,cached:u.cachedContentTokenCount,
    output:knownSum([u.candidatesTokenCount,u.thoughtsTokenCount]),reasoning:u.thoughtsTokenCount,total:u.totalTokenCount});
  return countedUsage({input:u.prompt_tokens,cached:u.prompt_tokens_details?.cached_tokens??u.prompt_cache_hit_tokens,
    output:u.completion_tokens,reasoning:u.completion_tokens_details?.reasoning_tokens,total:u.total_tokens});
}

function contextPart(strings,reference,{truncated=false,limit=null}={}){
  const bytes=strings.reduce((sum,text)=>sum+Buffer.byteLength(text),0);
  return {token_count:Math.ceil(bytes/4),character_count:strings.reduce((sum,text)=>sum+[...text].length,0),
    source_reference:reference,truncation_applied:truncated,truncation_limit:limit,
    token_count_status:bytes===0?'measured':'estimated'};
}

function textContext(system,user,history=[],{droppedUser=false,droppedAssistant=false,limit=null}={}){
  return {
    system_instructions:contextPart([system],'answer-policy'),
    conversation_history:contextPart(history.filter(m=>m.role==='user').map(m=>m.content),'retained-user-turns',{truncated:droppedUser,limit}),
    prior_model_output:contextPart(history.filter(m=>m.role==='assistant').map(m=>m.content),'retained-assistant-turns',{truncated:droppedAssistant,limit}),
    user_input:contextPart([user],'current-question'),
    retrieved_files:contextPart([],'excluded'),tool_definitions:contextPart([],'excluded'),
    tool_results:contextPart([],'excluded'),other_context:null
  };
}

function statusFor(error,signal){
  if(signal?.reason?.name==='TimeoutError'||error?.name==='TimeoutError'||error?.telemetryStatus==='timeout')return 'timeout';
  if(signal?.aborted||error?.name==='AbortError'||error?.telemetryStatus==='cancelled')return 'cancelled';
  return 'failed';
}

function usageEvent(fields,{source,environment,now=Date.now,retentionDays}){
  const id=label(fields.event_id)||randomUUID();
  const end=integer(fields.timestamp_end)??now();
  const start=integer(fields.timestamp_start);
  const context=Object.fromEntries(CONTEXT_FIELDS.map(key=>{
    const part=fields.context_breakdown?.[key];
    return [key,part?{
      token_count:integer(part.token_count),character_count:integer(part.character_count),
      source_reference:label(part.source_reference),truncation_applied:bool(part.truncation_applied),
      truncation_limit:integer(part.truncation_limit),
      token_count_status:oneOf(part.token_count_status,['measured','estimated','unavailable'])??'unavailable'
    }:null];
  }));
  return {
    event_name:'ai_request_completed',schema_version:1,event_id:id,
    record_type:oneOf(fields.record_type,['request','attempt','counter_delta','tool']),
    task_id:uuid(fields.task_id),session_id:uuid(fields.session_id),
    timestamp_start:start,timestamp_end:end,duration_ms:start!==null&&end>=start?end-start:null,
    environment,source,feature_or_workflow:label(fields.feature_or_workflow),
    request_status:oneOf(fields.request_status,['success','failed','timeout','cancelled']),
    error_code:label(fields.error_code),error_category:label(fields.error_category),call_site:label(fields.call_site),
    provider:label(fields.provider),model:label(fields.model),model_version:label(fields.model_version),
    requested_model:label(fields.requested_model),selected_model:label(fields.selected_model),
    routing_reason:label(fields.routing_reason),fallback_used:bool(fields.fallback_used),
    fallback_from_model:label(fields.fallback_from_model),fallback_to_model:label(fields.fallback_to_model),
    attempt_number:integer(fields.attempt_number),is_retry:bool(fields.is_retry),retry_reason:label(fields.retry_reason),
    parent_request_id:uuid(fields.parent_request_id),correlation_id:uuid(fields.correlation_id),context_reused:bool(fields.context_reused),
    ...Object.fromEntries(TOKEN_FIELDS.map(key=>[key,integer(fields.usage?.[key])])),
    billing_currency:oneOf(fields.billing_currency,['USD']),estimated_cost:integer(fields.estimated_cost),actual_charge:integer(fields.actual_charge),
    cost_unit:'micro-USD',pricing_model_version:label(fields.pricing_model_version),
    price_lookup_status:oneOf(fields.price_lookup_status,['measured','estimated','unavailable'])??'unavailable',
    context_breakdown:context,
    tool_call_count:integer(fields.tool_call_count),tool_name:label(fields.tool_name),
    tool_input_tokens:integer(fields.tool_input_tokens),tool_output_tokens:integer(fields.tool_output_tokens),
    tool_output_truncated:bool(fields.tool_output_truncated),tool_input_size_chars:integer(fields.tool_input_size_chars),
    tool_output_size_chars:integer(fields.tool_output_size_chars),tool_duration_ms:integer(fields.tool_duration_ms),
    agent_step_count:integer(fields.agent_step_count),agent_duration_ms:integer(fields.agent_duration_ms),
    test_suites_run:integer(fields.test_suites_run),tests_passed:integer(fields.tests_passed),tests_failed:integer(fields.tests_failed),test_duration_ms:integer(fields.test_duration_ms),
    release_gate_status:oneOf(fields.release_gate_status,['pass','fail']),permission_check_status:oneOf(fields.permission_check_status,['pass','fail']),
    action_accuracy_check_status:oneOf(fields.action_accuracy_check_status,['pass','fail']),
    replay_id:uuid(fields.replay_id),baseline_replay_id:uuid(fields.baseline_replay_id),
    redaction_applied:true,retention_days:retentionDays,deletion_policy:'age-and-operator-purge',access_level:'local-operator'
  };
}

function openUsageRecorder(file,{source,environment,now=Date.now,warn=()=>{}}){
  const retentionDays=source==='codex'?90:30;
  let db,reported=false,closed=false,nextClean=0,failures=0;
  function report(){
    failures++;
    if(!reported){reported=true;try{warn('ai_usage_unavailable');}catch{}}
  }
  try{
    const {DatabaseSync}=require('node:sqlite');
    const fs=require('node:fs');
    if(file!==':memory:'){
      try{fs.closeSync(fs.openSync(file,'ax',0o600));}catch(error){if(error.code!=='EEXIST')throw error;}
    }
    db=new DatabaseSync(file);
    db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
      CREATE TABLE IF NOT EXISTS ai_usage_events (
        event_id TEXT PRIMARY KEY, ended INTEGER NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload))
      );
      CREATE INDEX IF NOT EXISTS ai_usage_ended ON ai_usage_events(ended);`);
    const insert=db.prepare('INSERT INTO ai_usage_events VALUES(?,?,?) ON CONFLICT(event_id) DO NOTHING');
    const remove=db.prepare('DELETE FROM ai_usage_events WHERE ended<?');
    function clean(){
      if(closed)return false;
      nextClean=now()+DAY;
      try{remove.run(now()-retentionDays*DAY);return true;}catch{report();return false;}
    }
    clean();
    return {
      record(fields){
        if(closed)return false;
        try{
          if(now()>=nextClean)clean();
          const event=usageEvent(fields,{source,environment,now,retentionDays});
          if(event.timestamp_end<now()-retentionDays*DAY)return false;
          return insert.run(event.event_id,event.timestamp_end,JSON.stringify(event)).changes===1;
        }catch{report();return false;}
      },
      // Totals for the usage panel, from recorded attempts only. Costs are the
      // gateway's estimates; rows without a price are counted, never guessed.
      summary({since=0,sessionId=null}={}){
        if(closed)return null;
        try{
          const field=f=>`json_extract(payload,'$.${f}')`;
          const where=`ended>=? AND ${field('record_type')}='attempt'`+(sessionId?` AND ${field('session_id')}=?`:'');
          const args=sessionId?[since,sessionId]:[since];
          const rows=db.prepare(`SELECT ${field('provider')} AS provider,${field('model')} AS model,COUNT(*) AS attempts,
            SUM(${field('request_status')}='success') AS succeeded,
            SUM(${field('input_tokens')}) AS input,SUM(${field('output_tokens')}) AS output,
            SUM(${field('cached_input_tokens')}) AS cached,SUM(${field('cache_write_tokens')}) AS cacheWrite,
            SUM(${field('estimated_cost')}) AS estimatedMicro,COUNT(*)-COUNT(${field('estimated_cost')}) AS unpriced
            FROM ai_usage_events WHERE ${where} GROUP BY provider,model ORDER BY attempts DESC LIMIT 50`).all(...args);
          const sum=key=>rows.reduce((a,r)=>a+(Number(r[key])||0),0);
          const local=rows.filter(r=>r.provider==='on-device'),cloudRows=rows.filter(r=>r.provider!=='on-device');
          return {since,byModel:rows.map(r=>({provider:r.provider,model:r.model,attempts:r.attempts,succeeded:r.succeeded??0,
              input:r.input??0,output:r.output??0,cached:r.cached??0,cacheWrite:r.cacheWrite??0,
              estimatedMicro:r.provider==='on-device'?0:r.estimatedMicro,unpriced:r.provider==='on-device'?0:r.unpriced})),
            totals:{attempts:sum('attempts'),input:sum('input'),output:sum('output'),cached:sum('cached'),cacheWrite:sum('cacheWrite'),
              estimatedMicro:cloudRows.reduce((a,r)=>a+(Number(r.estimatedMicro)||0),0),unpricedCloudAttempts:cloudRows.reduce((a,r)=>a+r.unpriced,0)},
            local:{attempts:local.reduce((a,r)=>a+r.attempts,0)},cloud:{attempts:cloudRows.reduce((a,r)=>a+r.attempts,0)}};
        }catch{report();return null;}
      },
      get failures(){return failures;},
      clean,
      close(){if(closed)return;closed=true;try{db.close();}catch{report();}}
    };
  }catch{
    try{db?.close();}catch{}
    report();return null;
  }
}

// Opening the usage database took 1.6 s on a cold first start, so it opens at first use, not before the window.
function lazyUsageRecorder(open){
  let real,closed=false;
  const get=()=>closed?null:real===undefined?(real=open()):real;
  return {
    record:fields=>get()?.record(fields)??false,
    summary:options=>get()?.summary(options)??null,
    clean:()=>get()?.clean()??false,
    warm:()=>{get();},
    get failures(){return real?.failures??0;},
    close(){closed=true;real?.close();}
  };
}

function beginUsage(recorder,metadata){
  if(!recorder)return null;
  const requestId=randomUUID(),taskId=uuid(metadata.task_id)??requestId,started=Date.now();
  const common={...metadata,task_id:taskId,correlation_id:taskId,parent_request_id:requestId};
  const attempts=[];
  const write=event=>{try{recorder.record(event);}catch{}};
  return {
    common,
    attempt(details){
      const previous=attempts.at(-1);
      const fallback=Boolean(previous&&(previous.model!==details.model||previous.provider!==details.provider))||common.fallback_used===true;
      const record={...common,...details,record_type:'attempt',timestamp_end:Date.now(),
        attempt_number:attempts.length+1,is_retry:Boolean(previous),fallback_used:fallback,
        fallback_from_model:fallback?(previous?.model??common.fallback_from_model):null,
        fallback_to_model:fallback?details.model:null,retry_reason:previous?.error_code??common.retry_reason,
        context_reused:Boolean(previous),selected_model:details.model,requested_model:attempts[0]?.model??details.model};
      attempts.push(record);
      write(record);
    },
    finish(status,errorCode){
      const last=attempts.at(-1),first=attempts[0];
      const fallback=attempts.some(attempt=>attempt.fallback_used)||common.fallback_used===true;
      write({...common,record_type:'request',event_id:requestId,timestamp_start:started,timestamp_end:Date.now(),
        request_status:status,error_code:errorCode,error_category:status==='success'?null:status,
        provider:last?.provider,model:last?.model,model_version:last?.model_version,
        requested_model:first?.model,selected_model:last?.model,fallback_used:fallback,
        fallback_from_model:fallback?(common.fallback_from_model??(first!==last?first?.model:null)):null,
        fallback_to_model:fallback?last?.model:null,
        context_breakdown:common.context_breakdown,
        usage:Object.fromEntries(TOKEN_FIELDS.map(key=>[key,knownSum(attempts.map(a=>a.usage?.[key]))])),
        billing_currency:last?.billing_currency,estimated_cost:knownSum(attempts.map(a=>a.estimated_cost)),
        actual_charge:knownSum(attempts.map(a=>a.actual_charge)),
        pricing_model_version:attempts.every(a=>a.pricing_model_version===last?.pricing_model_version)?last?.pricing_model_version:null,
        price_lookup_status:attempts.length&&attempts.every(a=>integer(a.estimated_cost)!==null)?'estimated':'unavailable'
      });
    }
  };
}

module.exports={beginUsage,contextPart,countedUsage,lazyUsageRecorder,openUsageRecorder,responseUsage,statusFor,textContext,uuid};
