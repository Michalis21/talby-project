'use strict';
// The addresses Talby itself contacted today, so “What left my PC?” can name them instead of asking to be believed.
// Only the server’s name and a count are kept, never the page or the words; today only; nothing on this PC is listed.

const LIMIT=60;
const day=now=>{const d=new Date(now);return `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`;};
const LOCAL=/^(?:localhost|127(?:\.\d+){3}|0\.0\.0\.0|\[::1?\]|::1?)$/i;
function hostOf(url){
  try{const u=new URL(String(url));return /^(?:https?|wss?):$/.test(u.protocol)&&!LOCAL.test(u.hostname)?u.hostname.toLowerCase().replace(/^www\./,''):null;}catch{return null;}
}
// Returns the log to keep, or the one passed in when there is nothing to add.
function record(log,url,now=Date.now()){
  const host=hostOf(url);if(!host)return log;
  const today=day(now),next=log?.day===today?log:{day:today,hosts:{}};
  if(next.hosts[host])next.hosts[host]++;else if(Object.keys(next.hosts).length<LIMIT)next.hosts[host]=1;
  return next;
}
function clean(saved,now=Date.now()){
  if(!saved||saved.day!==day(now)||!saved.hosts||typeof saved.hosts!=='object')return null;
  const hosts={};for(const [h,n] of Object.entries(saved.hosts).slice(0,LIMIT))if(/^[a-z0-9.\-:\[\]]{1,253}$/.test(h)&&Number.isInteger(n)&&n>0)hosts[h]=n;
  return {day:saved.day,hosts};
}
const PURPOSES=[
  [/(^|\.)open-meteo\.com$/,'weather'],[/(^|\.)news\.google\.com$|(^|\.)bing\.com$/,'news or search'],[/(^|\.)wikipedia\.org$|(^|\.)wikimedia\.org$/,'looking something up'],
  [/(^|\.)dictionaryapi\.dev$/,'word meanings'],[/(^|\.)(openrouter\.ai|groq\.com|googleapis\.com|mistral\.ai|cerebras\.ai|anthropic\.com|openai\.com)$/,'AI'],
  [/(^|\.)(github\.com|githubusercontent\.com)$/,'updates and downloads'],[/(^|\.)huggingface\.co$/,'model download'],[/(^|\.)msftconnecttest\.com$/,'checking the internet'],
  [/(^|\.)(supabase\.co|stripe\.com)$/,'your account'],[/(^|\.)(spotify\.com)$/,'Spotify']
];
const purpose=host=>PURPOSES.find(([re])=>re.test(host))?.[1]||'';
function lines(log,now=Date.now()){
  const hosts=log?.day===day(now)?Object.entries(log.hosts).sort((a,b)=>b[1]-a[1]):[];
  const note='Pages you open in your own browser are your browser’s, so they aren’t listed.';
  if(!hosts.length)return `Today Talby itself hasn’t contacted any server. ${note}`;
  const shown=hosts.slice(0,8).map(([h,n])=>`• ${h}${purpose(h)?` (${purpose(h)})`:''}${n>1?`, ${n} times`:''}`);
  if(hosts.length>8)shown.push(`• and ${hosts.length-8} more`);
  return `Today Talby contacted ${hosts.length===1?'one server':hosts.length+' servers'}:\n${shown.join('\n')}\n${note}`;
}

// Hears every request the main process makes: Node’s own fetch and http, and Chromium’s (net.fetch).
function watch(note,{diagnostics=require('node:diagnostics_channel'),session}={}){
  const safe=url=>{try{note(url);}catch{}};
  diagnostics.subscribe('undici:request:create',({request})=>safe(String(request?.origin||'')));
  diagnostics.subscribe('http.client.request.start',({request})=>safe(`${request?.protocol||'https:'}//${request?.getHeader?.('host')||request?.host||''}`));
  session?.webRequest?.onSendHeaders({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},details=>safe(details.url));
}
module.exports={record,clean,lines,hostOf,purpose,watch};
