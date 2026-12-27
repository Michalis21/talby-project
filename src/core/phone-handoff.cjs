'use strict';
// "Scan to set up": a one-time page served by this PC to a phone on the same Wi-Fi, so a key made on the phone lands here.
// It accepts one key and closes. It listens only on this PC's home-network address, behind an unguessable path.
// The hop is plain HTTP inside the home network; the page says so.
const http=require('node:http');
const os=require('node:os');
const crypto=require('node:crypto');

const LIFE_MS=10*60*1000,MAX_TRIES=8;
const PRIVATE=/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/;
const VIRTUAL=/vethernet|virtual|vmware|vbox|wsl|hyper-v|docker|tailscale|zerotier|vpn|loopback|bluetooth/i;
// The address a phone can reach: Wi-Fi first, then wired, never a virtual adapter.
function homeAddress(all=os.networkInterfaces()){
  const found=[];
  for(const [name,list] of Object.entries(all))for(const a of list||[])if((a.family==='IPv4'||a.family===4)&&!a.internal&&PRIVATE.test(a.address)&&!VIRTUAL.test(name))found.push({address:a.address,rank:/wi-?fi|wlan|wireless/i.test(name)?0:1});
  return found.sort((x,y)=>x.rank-y.rank)[0]?.address||null;
}
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function page(nonce,note=''){
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Talby setup</title><style nonce="${nonce}">
:root{color-scheme:light dark}body{margin:0;font:17px/1.45 system-ui,sans-serif;background:#0c1614;color:#eef6f3;display:grid;place-items:center;min-height:100vh}
main{width:min(420px,92vw);padding:24px 0}h1{font-size:28px;margin:0 0 4px}p{margin:6px 0;color:#a9c1ba}ol{list-style:none;padding:0;margin:20px 0}li{background:#152320;border:1px solid #26403a;border-radius:18px;padding:16px;margin:10px 0}
b{color:#fff}a,button,input{font:inherit;box-sizing:border-box;width:100%;border-radius:14px;min-height:50px;margin-top:10px}a,button{display:flex;align-items:center;justify-content:center;background:#2fbf8f;color:#04120d;border:0;font-weight:600;text-decoration:none}
input{background:#0c1614;color:#fff;border:1px solid #335249;padding:0 14px}.note{color:#ffb4ab}small{color:#7f9b93}</style></head><body><main>
<h1>Talby setup</h1><p>Three taps. Keep this tab open.</p>${note?`<p class="note" role="alert">${esc(note)}</p>`:''}<ol>
<li><b>1. Open Groq</b> and sign in. It is free, needs no card, and you must be 18 or older.<a href="https://console.groq.com/keys" target="_blank" rel="noopener noreferrer">Open Groq</a></li>
<li><b>2. Tap “Create API Key”</b>, then tap <b>Copy</b>. Groq shows the key only once.</li>
<li><b>3. Come back and paste it.</b><form method="post" autocomplete="off"><input name="key" type="password" required placeholder="Paste the key (starts with gsk_)" aria-label="Groq key"><button type="submit">Send to my PC</button></form></li></ol>
<small>The key goes straight to your PC over your own Wi-Fi, without encryption on that hop. Use a network you trust.</small></main></body></html>`;
}
const done=nonce=>`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Done</title><style nonce="${nonce}">body{margin:0;font:18px system-ui,sans-serif;background:#0c1614;color:#eef6f3;display:grid;place-items:center;min-height:100vh;text-align:center}h1{font-size:30px}</style></head><body><main><h1>Done ✓</h1><p>Look at your PC. You can close this tab.</p></main></body></html>`;

function createHandoff({accept,address=homeAddress,life=LIFE_MS}){
  let server=null,timer=null,state={phase:'off'};
  function stop(phase='off'){clearTimeout(timer);if(server){const s=server;server=null;s.close();s.closeIdleConnections?.();}state={phase};}
  async function start(){
    stop();
    const host=address();if(!host){state={phase:'no-network'};return {...state};}
    const path='/'+crypto.randomBytes(16).toString('base64url');let tries=0,busy=false;
    const own=http.createServer((req,res)=>{
      const nonce=crypto.randomBytes(12).toString('base64');
      const send=(code,html)=>{res.writeHead(code,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':`default-src 'none'; style-src 'nonce-${nonce}'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,Connection:'close'});res.end(html);};
      // Only this exact address and path: a web page elsewhere cannot guess them or point a name at them.
      if(req.headers.host!==`${host}:${own.address().port}`||req.url!==path){res.writeHead(404,{Connection:'close'});return res.end();}
      if(req.method==='GET'){if(state.phase==='waiting')state={...state,phase:'phone'};return send(200,page(nonce));}
      if(req.method!=='POST'||busy||++tries>MAX_TRIES){res.writeHead(429,{Connection:'close'});return res.end();}
      let body='';
      req.on('data',chunk=>{body+=chunk;if(body.length>2048)req.destroy();});
      req.on('end',async()=>{
        busy=true;state={...state,phase:'checking'};
        try{await accept(new URLSearchParams(body).get('key')||'');send(200,done(nonce));stop('connected');}
        catch(error){state={...state,phase:'phone'};send(200,page(nonce,error.message));}
        finally{busy=false;}
      });
    });
    try{await new Promise((resolve,reject)=>{own.once('error',reject);own.listen(0,host,resolve);});}catch{state={phase:'no-network'};return {...state};}
    server=own;timer=setTimeout(()=>stop('expired'),life);timer.unref?.();
    state={phase:'waiting',url:`http://${host}:${own.address().port}${path}`};
    return {...state};
  }
  return {start,stop:()=>{stop();return {...state};},status:()=>({...state})};
}
module.exports={createHandoff,homeAddress};
