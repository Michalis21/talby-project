'use strict';
// Read-only email glance for Tolby (T7): unread count and the newest unread senders/subjects over IMAP.
// Safety: opens the mailbox with EXAMINE (read-only), fetches only FROM, SUBJECT and DATE with BODY.PEEK,
// never message bodies, never marks anything read, never sends. Needs an app password the owner creates;
// the caller stores it encrypted. Nothing leaves the PC except the IMAP conversation with the mail provider.
const tls=require('node:tls');
const HOSTS={'gmail.com':'imap.gmail.com','googlemail.com':'imap.gmail.com','outlook.com':'outlook.office365.com','hotmail.com':'outlook.office365.com','live.com':'outlook.office365.com','yahoo.com':'imap.mail.yahoo.com','icloud.com':'imap.mail.me.com','me.com':'imap.mail.me.com'};
const hostFor=address=>{const m=/^[^@\s"\\]{1,64}@([a-z0-9.-]{3,80})$/i.exec(String(address||'').trim());return m?HOSTS[m[1].toLowerCase()]||null:null;};
const quote=v=>'"'+String(v).replace(/[\\"]/g,'\\$&')+'"';
// RFC 2047 encoded words in subjects/senders: =?utf-8?B?...?= and =?utf-8?Q?...?=
function decodeWords(text){
  return String(text||'').replace(/=\?([\w-]+)\?([bq])\?([^?]*)\?=/gi,(_,cs,enc,body)=>{
    try{
      const bytes=enc.toLowerCase()==='b'?Buffer.from(body,'base64'):Buffer.from(body.replace(/_/g,' ').replace(/=([0-9a-f]{2})/gi,(__,h)=>String.fromCharCode(parseInt(h,16))),'latin1');
      return new TextDecoder(/^utf-?8$/i.test(cs)?'utf-8':'iso-8859-1').decode(bytes);
    }catch{return '';}
  }).replace(/\s*\r?\n\s+/g,' ').replace(/\?=\s+=\?/g,'');
}
function parseHeaders(block){
  const unfolded=String(block||'').replace(/\r?\n[ \t]+/g,' '),out={};
  for(const line of unfolded.split(/\r?\n/)){const m=/^(from|subject|date):\s*(.*)$/i.exec(line);if(m)out[m[1].toLowerCase()]=decodeWords(m[2]).trim();}
  const from=out.from||'';const name=/^\s*"?([^"<]+?)"?\s*<[^>]+>/.exec(from);
  return {from:(name?name[1]:from.replace(/<|>/g,'')).trim().slice(0,60),subject:(out.subject||'(no subject)').slice(0,100),date:Date.parse(out.date||'')||0};
}
// Splits "* n FETCH (... BODY[HEADER.FIELDS (...)] {len}\r\n<len bytes>)" literals out of a fetch response.
function parseFetch(raw){
  const items=[],re=/\* \d+ FETCH[^{]*\{(\d+)\}\r\n/g;let m;
  while((m=re.exec(raw))){const len=Number(m[1]),start=m.index+m[0].length;items.push(parseHeaders(raw.slice(start,start+len)));re.lastIndex=start+len;}
  return items;
}
class ImapSession{
  constructor(socket){this.socket=socket;this.buf='';this.n=0;this.waiting=null;socket.setEncoding('utf8');socket.on('data',d=>{this.buf+=d;this.check();});socket.on('error',e=>this.waiting?.reject(e));socket.on('close',()=>this.waiting?.reject(new Error('The mail server closed the connection.')));}
  check(){const w=this.waiting;if(!w)return;
    if(w.tag===null){if(/^\* (OK|PREAUTH)/.test(this.buf)&&/\r\n/.test(this.buf)){this.waiting=null;const r=this.buf;this.buf='';w.resolve(r);}return;}
    const m=new RegExp('(?:^|\\r\\n)'+w.tag+' (OK|NO|BAD)([^\\r\\n]*)\\r\\n').exec(this.buf);
    if(m){this.waiting=null;const r=this.buf;this.buf='';m[1]==='OK'?w.resolve(r):w.reject(new Error(m[1]==='NO'?'The mail server said no (check the address and app password).':'The mail server did not understand a request.'));}}
  greeting(){return new Promise((resolve,reject)=>{this.waiting={tag:null,resolve,reject};this.check();});}
  command(text){const tag='T'+(++this.n);return new Promise((resolve,reject)=>{this.waiting={tag,resolve,reject};this.socket.write(tag+' '+text+'\r\n');});}
  end(){try{this.socket.end();}catch{}}
}
// Reads unread mail. connect() defaults to TLS on port 993; tests pass a fake.
async function unread({address,password,limit=5,host=hostFor(address),connect=h=>tls.connect({host:h,port:993,servername:h}),timeoutMs=15000}={}){
  if(!host)throw new Error('Talby knows Gmail, Outlook, Yahoo and iCloud. Say which provider your address uses.');
  if(!password)throw new Error('Add your app password first.');
  const socket=connect(host),session=new ImapSession(socket),timer=setTimeout(()=>socket.destroy(new Error('The mail server took too long.')),timeoutMs);
  try{
    await session.greeting();
    await session.command('LOGIN '+quote(address)+' '+quote(password));
    await session.command('EXAMINE INBOX');
    const found=await session.command('UID SEARCH UNSEEN'),ids=((/\* SEARCH([\d ]*)/.exec(found)||[])[1]||'').trim().split(/\s+/).filter(Boolean).map(Number);
    const newest=ids.slice(-Math.max(1,Math.min(10,limit))).reverse();let items=[];
    if(newest.length)items=parseFetch(await session.command('UID FETCH '+newest.join(',')+' (BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE)])')).sort((a,b)=>b.date-a.date);
    await session.command('LOGOUT').catch(()=>{});
    return {count:ids.length,items};
  }finally{clearTimeout(timer);session.end();}
}
function describe({count,items},now=Date.now()){
  if(!count)return 'No unread email. Nothing was marked read or sent.';
  const lines=items.map(i=>'• '+i.from+': '+i.subject);
  return count+' unread email'+(count===1?'':'s')+(items.length<count?', newest '+items.length+':':':')+'\n'+lines.join('\n')+'\nTalby read only sender, subject and date, and marked nothing as read.';
}
// Voice/text: "Connect my email me@gmail.com" (app password from the clipboard), "Any unread email?", "Disconnect my email".
function parseMail(text){
  const t=String(text||'').normalize('NFKC').trim().replace(/[.!?]+$/,'').replace(/^(?:hey )?(?:talby|tolby)[, ]+/i,'');
  let m=/^(?:connect|link|set up|add) (?:my )?(?:e-?mail|gmail|inbox)(?: account| address)?(?: to talby)?(?: (?:as|for|with|at))? ?([^\s@"]{1,64}@[a-z0-9.-]{3,80})?$/i.exec(t);
  if(m)return {type:'help',topic:'mail-connect',address:m[1]||''};
  if(/^(?:disconnect|forget|remove|unlink) (?:my )?(?:e-?mail|gmail|inbox)(?: account)?$/i.test(t))return {type:'help',topic:'mail-disconnect'};
  if(/^(?:do i have |are there |is there )?(?:any |some )?(?:new|unread) (?:e-?mails?|mail|messages)(?: (?:today|now))?$|^(?:check|show|read) (?:my )?(?:e-?mail|inbox|mail|unread e-?mails?)$|^what(?:'s| is) in my inbox$|^(?:have i|did i) (?:got|get) (?:any )?(?:new )?(?:e-?mails?|mail)$|^(?:read|summari[sz]e|go through) (?:my )?(?:new |unread )?(?:e-?mails|inbox|mail)$|^who (?:e-?mailed|wrote to|messaged) me(?: today)?$/i.test(t.replace(/’/g,"'")))return {type:'help',topic:'mail-unread'};
  return null;
}
const CONNECT_HELP='To let Talby glance at your email: create an app password with your mail provider (for Gmail turn on 2-step verification, then open myaccount.google.com/apppasswords), copy it, then say “Connect my email” followed by your address, for example “Connect my email me@gmail.com”. Talby reads the password from your clipboard, stores it encrypted on this PC, clears the clipboard, and only ever reads the sender, subject and date of unread mail. It never sends, deletes or marks anything.';
module.exports={parseMail,CONNECT_HELP,hostFor,decodeWords,parseHeaders,parseFetch,unread,describe,HOSTS};
