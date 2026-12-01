'use strict';
require('./link-guard.cjs').assertPackageClean(); // refuse to run if a link points outside the Talby folder

const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const dimensions=['source','environment','record_type','task_id','session_id','feature_or_workflow','call_site',
  'model','provider','request_status','attempt_number','is_retry','fallback_used','context_reused',
  'input_tokens','cached_input_tokens','uncached_input_tokens','output_tokens','reasoning_tokens','estimated_cost','actual_charge',
  'tool_name','tool_output_size_chars'];

function usageReport(files,{since=Date.now()-30*86400000}={}){
  if(!files.length||files.length>8||!Number.isSafeInteger(since))throw new Error('Choose one to eight local usage databases and a valid start time.');
  const db=new DatabaseSync(':memory:');
  try{
    const sources=[...new Set(files.map(file=>fs.realpathSync(file)))].map((file,index)=>{
      if(!fs.statSync(file).isFile())throw new Error('Choose a usage database file.');
      const alias='usage'+index,url=pathToFileURL(file);
      url.searchParams.set('mode','ro');
      db.prepare(`ATTACH DATABASE ? AS ${alias}`).run(url.href);
      return `SELECT event_id, ended, payload FROM ${alias}.ai_usage_events`;
    });
    const columns=dimensions.map(field=>`json_extract(payload,'$.${field}') AS ${field}`).join(',');
    db.exec(`PRAGMA trusted_schema=OFF;
      CREATE TEMP VIEW meter AS SELECT event_id,ended,payload,${columns} FROM (${sources.join(' UNION ')});
      PRAGMA query_only=ON;`);
    const read=sql=>db.prepare(sql).all(since);
    const metered="ended>=? AND record_type IN ('attempt','counter_delta')";
    const costs=`SUM(estimated_cost) AS estimated_micro_usd,SUM(actual_charge) AS actual_micro_usd,
      COUNT(*)-COUNT(COALESCE(actual_charge,estimated_cost)) AS unpriced_rows`;
    const totals=`SUM(input_tokens) AS known_input,SUM(cached_input_tokens) AS known_cached_input,
      SUM(uncached_input_tokens) AS known_uncached_input,SUM(output_tokens) AS known_output,SUM(reasoning_tokens) AS known_reasoning,
      COUNT(*)-COUNT(input_tokens) AS missing_input,COUNT(*)-COUNT(cached_input_tokens) AS missing_cached_input,
      COUNT(*)-COUNT(output_tokens) AS missing_output,
      1.0*SUM(CASE WHEN input_tokens IS NOT NULL THEN cached_input_tokens END)/
      NULLIF(SUM(CASE WHEN cached_input_tokens IS NOT NULL THEN input_tokens END),0) AS cache_hit_rate`;
    return {
      since,units:{cost:'micro-USD',context:'estimated tokens and measured characters',rates:'fraction'},
      daily:read(`SELECT date(ended/1000,'unixepoch') AS day,source,environment,feature_or_workflow,model,COUNT(*) AS observations,
        ${totals},${costs} FROM meter WHERE ${metered}
        GROUP BY day,source,environment,feature_or_workflow,model ORDER BY day,source,environment,feature_or_workflow,model`),
      summary:read(`SELECT source,environment,COUNT(*) AS observations,${totals},${costs} FROM meter
        WHERE ${metered} GROUP BY source,environment ORDER BY source,environment`),
      mostExpensiveTasks:read(`SELECT source,environment,task_id,${costs} FROM meter WHERE ${metered} AND task_id IS NOT NULL
        GROUP BY source,environment,task_id HAVING COUNT(COALESCE(actual_charge,estimated_cost))>0
        ORDER BY SUM(COALESCE(actual_charge,estimated_cost)) DESC LIMIT 20`),
      mostExpensiveCallSites:read(`SELECT source,environment,call_site,${costs} FROM meter WHERE ${metered}
        GROUP BY source,environment,call_site HAVING COUNT(COALESCE(actual_charge,estimated_cost))>0
        ORDER BY SUM(COALESCE(actual_charge,estimated_cost)) DESC LIMIT 20`),
      retryAndFallbackRates:read(`WITH tasks AS (
        SELECT source,environment,task_id,MAX(is_retry) AS retried,MAX(fallback_used) AS fell_back
        FROM meter WHERE ended>=? AND record_type='attempt' AND task_id IS NOT NULL GROUP BY source,environment,task_id
      ) SELECT source,environment,COUNT(*) AS tasks,AVG(retried) AS retry_rate,AVG(fell_back) AS fallback_rate
        FROM tasks GROUP BY source,environment`),
      averageContext:read(`SELECT m.source,m.environment,c.key AS component,
        AVG(json_extract(c.value,'$.token_count')) AS estimated_tokens,AVG(json_extract(c.value,'$.character_count')) AS characters,
        COUNT(*) AS observations FROM meter AS m,json_each(m.payload,'$.context_breakdown') AS c
        WHERE m.ended>=? AND m.record_type='attempt' AND c.type='object' GROUP BY m.source,m.environment,c.key`),
      largestToolOutputs:read(`SELECT source,environment,call_site,task_id,tool_name,tool_output_size_chars
        FROM meter WHERE ended>=? AND record_type='tool' AND tool_output_size_chars IS NOT NULL ORDER BY tool_output_size_chars DESC LIMIT 20`),
      lowCacheReuse:read(`SELECT source,environment,model,task_id,event_id,input_tokens,cached_input_tokens,
        1.0*cached_input_tokens/input_tokens AS cache_hit_rate FROM meter WHERE ${metered}
        AND input_tokens>0 AND cached_input_tokens IS NOT NULL AND 4.0*cached_input_tokens<input_tokens
        ORDER BY input_tokens DESC LIMIT 20`),
      repeatedContext:read(`SELECT source,environment,task_id,model,attempt_number,event_id FROM meter WHERE ended>=?
        AND record_type='attempt' AND context_reused=1 ORDER BY ended DESC LIMIT 20`)
    };
  }finally{db.close();}
}

if(require.main===module){
  try{
    const [option,...rest]=process.argv.slice(2);
    const match=/^--days=(\d+)$/.exec(option||'');
    const days=match?Number(match[1]):30;
    if(days<1||days>90)throw new Error('Use a period of one to ninety days.');
    const files=match?rest:[option,...rest].filter(Boolean);
    console.log(JSON.stringify(usageReport(files,{since:Date.now()-days*86400000}),null,2));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
module.exports={usageReport};
