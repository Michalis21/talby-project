'use strict';
// Bar charts from a table, drawn as SVG in Talby's colours. The app turns the SVG into a PNG
// in an offscreen window; tests check the SVG itself.
const {numberLike}=require('./office-files.cjs');

const PALETTE=['#2F5D50','#7FA6C9','#C9A66B','#6E9A8B'];
const esc=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const fmt=n=>Math.abs(n)>=1e6?(n/1e6).toFixed(1).replace(/\.0$/,'')+'M':Math.abs(n)>=1e4?(n/1e3).toFixed(1).replace(/\.0$/,'')+'k':String(Math.round(n*100)/100);

// rows: header + body. Picks the first text column for labels and up to 3 numeric columns.
function chartData(rows,{maxBars=24}={}){
  if(!Array.isArray(rows)||rows.length<2)throw Object.assign(new Error('The table needs a header and at least one row.'),{notStarted:true});
  const header=rows[0].map(h=>String(h||'').trim()),body=rows.slice(1).filter(r=>r.some(c=>String(c||'').trim()));
  const numeric=header.map((_,c)=>body.filter(r=>numberLike(r[c])!==null).length>=Math.max(1,Math.ceil(body.length*0.7)));
  const labelCol=header.findIndex((_,c)=>!numeric[c]);
  const valueCols=header.map((_,c)=>c).filter(c=>numeric[c]&&c!==labelCol).slice(0,3);
  if(!valueCols.length)throw Object.assign(new Error('There are no number columns to chart.'),{notStarted:true});
  const used=body.slice(0,maxBars);
  return {labels:used.map((r,i)=>labelCol>=0?String(r[labelCol]||'').slice(0,24):String(i+1)),series:valueCols.map(c=>({name:header[c]||`Column ${c+1}`,values:used.map(r=>numberLike(r[c])??0)})),truncated:body.length>used.length,rows:body.length};
}
function buildChartSvg({title,labels,series},{width=1200,height=720}={}){
  const pad={l:90,r:40,t:90,b:120},W=width-pad.l-pad.r,H=height-pad.t-pad.b;
  const all=series.flatMap(s=>s.values);const max=Math.max(0,...all),min=Math.min(0,...all);const span=max-min||1;
  const step=10**Math.floor(Math.log10(span/5)),nice=[1,2,2.5,5,10].map(m=>m*step).find(v=>span/v<=6)||step*10;
  const top=Math.ceil(max/nice)*nice,bottom=Math.floor(min/nice)*nice,range=top-bottom||1;
  const y=v=>pad.t+H-(v-bottom)/range*H;
  const group=W/labels.length,bar=Math.min(60,group*0.8/series.length);
  let svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Segoe UI, Inter, Arial, sans-serif"><rect width="100%" height="100%" fill="#F6F4EE"/>`;
  svg+=`<text x="${pad.l}" y="52" font-size="30" font-family="Georgia, serif" fill="#1E3A34">${esc(title)}</text>`;
  for(let v=bottom;v<=top+1e-9;v+=nice){svg+=`<line x1="${pad.l}" x2="${width-pad.r}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="${v===0?'#9FB3A8':'#DCE3DE'}" stroke-width="${v===0?2:1}"/><text x="${pad.l-12}" y="${(y(v)+5).toFixed(1)}" font-size="15" text-anchor="end" fill="#5A6B62">${fmt(v)}</text>`;}
  labels.forEach((label,i)=>{
    const x0=pad.l+group*i+(group-bar*series.length)/2;
    series.forEach((s,si)=>{const v=s.values[i],yy=y(Math.max(0,v)),h=Math.abs(y(v)-y(0));svg+=`<rect x="${(x0+si*bar).toFixed(1)}" y="${yy.toFixed(1)}" width="${(bar-4).toFixed(1)}" height="${Math.max(1,h).toFixed(1)}" rx="3" fill="${PALETTE[si%PALETTE.length]}"><title>${esc(label)}: ${esc(s.name)} ${v}</title></rect>`;});
    const lx=pad.l+group*i+group/2,tilt=labels.length>8;svg+=`<text x="${lx.toFixed(1)}" y="${height-pad.b+26}" font-size="15" fill="#1F2A24" text-anchor="${tilt?'end':'middle'}"${tilt?` transform="rotate(-35 ${lx.toFixed(1)} ${height-pad.b+26})"`:''}>${esc(label)}</text>`;
  });
  series.forEach((s,si)=>{const x=pad.l+si*220;svg+=`<rect x="${x}" y="${height-34}" width="16" height="16" rx="3" fill="${PALETTE[si%PALETTE.length]}"/><text x="${x+24}" y="${height-20}" font-size="16" fill="#1F2A24">${esc(s.name)}</text>`;});
  return svg+'</svg>';
}
module.exports={chartData,buildChartSvg,PALETTE};
