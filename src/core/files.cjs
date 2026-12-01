'use strict';
const path=require('node:path');
const fs=require('node:fs/promises');
const {randomUUID}=require('node:crypto');
const escapeHTML=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function parseTable(text,{allowEmpty=false,requireNamedColumns=false}={}){
  if(typeof text!=='string'||Buffer.byteLength(text)>256000)throw new Error('Choose a text table smaller than 256 KB.');
  text=text.replace(/^\uFEFF/,'');let first='',quoted=false;for(let i=0;i<text.length;i++){if(text[i]==='"')quoted=!quoted;if(!quoted&&/[\r\n]/.test(text[i]))break;first+=text[i];}
  const score=delimiter=>{let count=0,inQuote=false;for(let i=0;i<first.length;i++){if(first[i]==='"')inQuote=!inQuote;else if(!inQuote&&first[i]===delimiter)count++;}return count;};
  const delimiter=[',',';','\t'].sort((a,b)=>score(b)-score(a))[0];if(!score(delimiter))throw new Error('This file needs a header and at least two columns separated by commas, semicolons or tabs.');
  const rows=[];let row=[],cell='',inside=false,closed=false;
  function field(){row.push(cell);cell='';closed=false;if(row.length>100)throw new Error('Tables support at most 100 columns.');}
  function record(){field();if(row.some(v=>v.trim()))rows.push(row);row=[];if(rows.length>5001)throw new Error('Tables support at most 5,000 data rows.');}
  for(let i=0;i<text.length;i++){
    const c=text[i];if(inside){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++;}else{inside=false;closed=true;}}else cell+=c;}
    else if(c==='"'){if(cell.trim()||closed)throw new Error('A quote appears outside a quoted field.');inside=true;cell='';}
    else if(c===delimiter)field();else if(c==='\r'||c==='\n'){if(c==='\r'&&text[i+1]==='\n')i++;record();}
    else if(closed&&!/\s/.test(c))throw new Error('Unexpected text after a closing quote.');else if(!closed)cell+=c;
  }
  if(inside)throw new Error('A quoted field is missing its closing quote.');if(cell||row.length||closed)record();
  if(!rows.length||!allowEmpty&&rows.length<2)throw new Error(allowEmpty?'The table needs a header.':'The table needs at least one data row.');
  const header=rows.shift().map(value=>value.trim());
  if(requireNamedColumns&&header.some(value=>!value))throw new Error('Give every column a header.');
  const headers=header.map((value,index)=>value||`Column ${index+1}`);
  for(let i=0;i<rows.length;i++)if(rows[i].length!==headers.length)throw new Error(`Row ${i+2} has ${rows[i].length} columns; expected ${headers.length}. No totals were calculated.`);
  return {headers,rows,delimiter};
}
function numeric(raw){
  let s=raw.trim().replace(/[\u00a0\u202f]/g,' ');if(!s)return null;let unit='';const found=s.match(/[$€£%]/g)||[];if(found.length>1)return null;if(found.length){unit=found[0];s=s.replace(unit,'').trim();}
  if(/^[-+]?\d{1,3}(?:,\d{3})+\.\d+$/.test(s))s=s.replaceAll(',','');
  else if(/^[-+]?\d{1,3}(?:\.\d{3})+,\d+$/.test(s))s=s.replaceAll('.','').replace(',','.');
  else if(/^[-+]?\d+,\d{1,2}$/.test(s))s=s.replace(',','.');
  // An isolated 1,234 or 1.234 is locale-ambiguous: omit it instead of guessing.
  else if(/^[-+]?\d{1,3}[.,]\d{3}$/.test(s))return null;
  if(!/^[-+]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(s))return null;const value=Number(s);return Number.isFinite(value)?{value,unit}:null;
}
function analyzeTable(text){
  const table=parseTable(text);const columns=table.headers.map((name,index)=>{
    const values=table.rows.map(r=>numeric(r[index])).filter(Boolean),units=new Set(values.map(v=>v.unit));
    if(!values.length)return {name,numeric:false};if(units.size>1)return {name,numeric:false,mixedUnits:true};
    let sum=0,correction=0;for(const {value} of values){const y=value-correction,t=sum+y;correction=(t-sum)-y;sum=t;}
    if(!Number.isFinite(sum))throw new Error(`The values in ${name} are too large to summarize safely.`);
    return {name,numeric:true,count:values.length,omitted:table.rows.length-values.length,unit:values[0].unit,sum,mean:sum/values.length,min:Math.min(...values.map(v=>v.value)),max:Math.max(...values.map(v=>v.value))};
  });return {...table,columns};
}
const number=value=>Number(value).toLocaleString('en',{maximumFractionDigits:4});
function tableSummary(analysis,{footnote=true}={}){return `${analysis.rows.length.toLocaleString()} data rows · ${analysis.headers.length} columns\n\n`+analysis.columns.map(c=>c.numeric?`${c.name}: total ${number(c.sum)}${c.unit}, average ${number(c.mean)}${c.unit}, min ${number(c.min)}${c.unit}, max ${number(c.max)}${c.unit}. ${c.count} numeric cells${c.omitted?`; ${c.omitted} empty, nonnumeric or ambiguous cells omitted`:''}.`:c.mixedUnits?`${c.name}: mixed units; totals omitted.`:`${c.name}: text column.`).join('\n')+(footnote?'\n\nCalculated locally from the selected file. Numbers such as 1,234 without a clear decimal convention are omitted; this is descriptive arithmetic, not an AI interpretation.':'');}
function reportHTML({name,text='',analysis,sections}){
  const title=`Talby report · ${name}`;
  const content=analysis?`<p>${analysis.rows.length} data rows · ${analysis.headers.length} columns. Calculated locally.</p><h2>Numeric summary</h2><table><thead><tr><th>Column</th><th>Count</th><th>Total</th><th>Average</th><th>Minimum</th><th>Maximum</th></tr></thead><tbody>${analysis.columns.filter(c=>c.numeric).map(c=>`<tr><td>${escapeHTML(c.name)}</td><td>${c.count}${c.omitted?` (${c.omitted} omitted)`:''}</td>${['sum','mean','min','max'].map(key=>`<td>${escapeHTML(number(c[key])+c.unit)}</td>`).join('')}</tr>`).join('')}</tbody></table><p class="small">Empty, nonnumeric and locale-ambiguous cells are omitted. Columns containing mixed currencies or units are not totaled. No causal conclusions are inferred.</p><h2>Data preview</h2><p class="small">First ${Math.min(50,analysis.rows.length)} rows; summaries above use all ${analysis.rows.length} rows.</p><table><thead><tr>${analysis.headers.map(h=>`<th>${escapeHTML(h)}</th>`).join('')}</tr></thead><tbody>${analysis.rows.slice(0,50).map(r=>'<tr>'+r.map(c=>`<td>${escapeHTML(c)}</td>`).join('')+'</tr>').join('')}</tbody></table>`:`<h2>Selected content</h2><pre>${escapeHTML(text.slice(0,60000))}</pre>${text.length>60000?'<p>Content limited to 60,000 characters.</p>':''}`;
  const structured=sections?.map(({heading,lines})=>`<section><h2>${escapeHTML(heading)}</h2>${lines.map(line=>`<p>${escapeHTML(line)}</p>`).join('')}</section>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'"><title>${escapeHTML(title)}</title><style>@page{size:A4;margin:20mm}body{font:10pt Arial,sans-serif;color:#242838;line-height:1.5}header{border-bottom:2px solid #939cc9;padding-bottom:14px;margin-bottom:22px}.brand{font-size:24pt;font-weight:bold;letter-spacing:-1px;color:#6672a6}h1{font-size:19pt;margin:12px 0 6px;overflow-wrap:anywhere}h2{font-size:13pt;margin:24px 0 8px;break-after:avoid}section p{margin:0 0 8px;overflow-wrap:anywhere;break-inside:avoid}table{border-collapse:collapse;width:100%;font-size:8pt;table-layout:fixed}th,td{padding:6px;border:1px solid #dce0ed;text-align:left;overflow-wrap:anywhere}th{background:#edf0fa}tr{break-inside:avoid}thead{display:table-header-group}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:10pt Arial}.small,footer{font-size:8pt;color:#626b81}footer{margin-top:28px;padding-top:12px;border-top:1px solid #dce0ed}</style></head><body><header><span class="brand">talby.</span><h1>${escapeHTML(name)}</h1><p class="small">Local report · ${escapeHTML(new Date().toISOString())}</p></header>${structured??content}<footer>Created on your device. Source content was not uploaded by this report tool.</footer></body></html>`;
}
async function atomicDocument(file,content,{exclusive=false,signal,beforePublish}={}){
  const temp=file+'.talby-'+randomUUID()+'.tmp';
  const expected=Buffer.isBuffer(content)?content:Buffer.from(content);
  let created=false,published=false;
  try{
    signal?.throwIfAborted();
    const handle=await fs.open(temp,'wx');
    created=true;
    try{await handle.writeFile(expected);await handle.sync();}
    finally{await handle.close();}
    await beforePublish?.();
    signal?.throwIfAborted();
    if(exclusive){
      try{await fs.link(temp,file);}
      catch(error){
        if(error.code==='EEXIST')throw new Error('That file already exists. Choose a new PDF filename.',{cause:error});
        throw new Error('Windows could not save a new PDF at that location. Choose a local folder you can write to.',{cause:error});
      }
    }else await fs.rename(temp,file);
    published=true;
    if(!(await fs.readFile(file)).equals(expected))throw new Error('Saved bytes differ from the generated document.');
  }catch(error){
    if(!published)throw Object.assign(error,{notStarted:true});
    throw Object.assign(new Error('The file was written, but Talby could not verify it. Inspect the chosen location before retrying.',{cause:error}),
      {mayHaveRun:true,code:'not_verified'});
  }finally{if(created)await fs.rm(temp,{force:true}).catch(()=>{});}
}
module.exports={parseTable,numeric,analyzeTable,tableSummary,reportHTML,escapeHTML,atomicDocument};
