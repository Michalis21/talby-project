'use strict';
const form=document.querySelector('#access'),status=document.querySelector('#status'),report=document.querySelector('#report');
const money=n=>n===null||n===undefined?'Unknown':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:6}).format(n/1000000);
const node=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e;};
function table(title,rows){
  const fragment=document.createDocumentFragment();fragment.append(node('h2',title));const wrap=node('div','');wrap.className='table-scroll';
  if(!rows.length){wrap.append(node('p','No recorded attempts in this period.'));fragment.append(wrap);return fragment;}
  const t=document.createElement('table'),head=document.createElement('thead'),hr=document.createElement('tr');
  for(const s of ['Dimension','Attempts','Completed responses','Fallbacks','Avg latency','Estimates','Measured','Held estimates','Unpriced'])hr.append(node('th',s));head.append(hr);t.append(head);
  const body=document.createElement('tbody');for(const r of rows){const tr=document.createElement('tr');for(const value of [r.dimension,r.attempts,r.completed,r.fallbacks,r.latency_ms===null?'Unknown':`${Math.round(r.latency_ms)} ms`,money(r.estimated_micro),money(r.measured_micro),money(r.held_micro),r.unpriced_attempts])tr.append(node('td',String(value)));body.append(tr);}t.append(body);wrap.append(t);fragment.append(wrap);return fragment;
}
form.addEventListener('submit',async e=>{
  e.preventDefault();const token=document.querySelector('#token'),button=form.querySelector('button');const access=token.value;token.value='';button.disabled=true;report.hidden=true;status.textContent='Reading ledger…';
  try{const response=await fetch('/admin/api/financials',{headers:{Authorization:`Bearer ${access}`},cache:'no-store',signal:AbortSignal.timeout(15000)});if(!response.ok)throw new Error(response.status===403?'Operator access was not accepted.':'The ledger could not be loaded.');const data=await response.json();
    const summary=document.querySelector('#summary');summary.replaceChildren();for(const [label,value] of [['Imported revenue',data.revenue],['Payment fees',data.paymentFees],['Contribution margin',data.contributionMargin]]){const p=node('p',label);p.append(node('strong',money(value)));summary.append(p);}
    document.querySelector('#tables').replaceChildren(table('Provider and model',data.byModel),table('Task category',data.byCategory),table('Plan',data.byPlan));document.querySelector('#note').textContent=data.note;report.hidden=false;status.textContent=`Updated ${new Date(data.generatedAt).toLocaleString()}. USD amounts; provider completion does not verify answer quality.`;
  }catch(error){status.textContent=error.name==='TimeoutError'?'The ledger request timed out.':error.message;}finally{button.disabled=false;}
});
