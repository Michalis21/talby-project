const test=require('node:test'),assert=require('node:assert/strict'),{PassThrough}=require('node:stream');
const imap=require('../src/core/imap-mail.cjs');
test('providers are recognised and unknown ones are refused',()=>{assert.equal(imap.hostFor('me@gmail.com'),'imap.gmail.com');assert.equal(imap.hostFor('me@Outlook.com'),'outlook.office365.com');assert.equal(imap.hostFor('me@example.org'),null);assert.equal(imap.hostFor('bad'),null);});
test('headers decode names, encoded subjects and folded lines',()=>{
  const h=imap.parseHeaders('From: =?utf-8?B?SsO8cmdlbg==?= <j@x.com>\r\nSubject: =?utf-8?Q?Caf=C3=A9_invoice?=\r\n and more\r\nDate: Tue, 15 Dec 2026 10:00:00 +0000\r\n');
  assert.equal(h.from,'Jürgen');assert.match(h.subject,/^Café invoice/);assert.equal(h.date,Date.parse('2026-12-15T10:00:00Z'));
});
// A fake server that speaks just enough IMAP and records what Talby sent.
function fake(unreadIds,headers){
  const socket=new PassThrough(),sent=[];socket.setEncoding=()=>{};socket.destroy=()=>{};
  const origWrite=socket.write.bind(socket);
  const server={write:t=>origWrite(t)};
  setImmediate(()=>server.write('* OK ready\r\n'));
  const writes=[];socket.write=chunk=>{const line=String(chunk).trim();sent.push(line);const [tag,...rest]=line.split(' '),cmd=rest.join(' ');
    setImmediate(()=>{
      if(cmd.startsWith('UID SEARCH'))server.write('* SEARCH '+unreadIds.join(' ')+'\r\n');
      if(cmd.startsWith('UID FETCH'))for(const [i,h] of headers.entries())server.write('* '+(i+1)+' FETCH (UID '+(i+1)+' BODY[HEADER.FIELDS (FROM SUBJECT DATE)] {'+Buffer.byteLength(h)+'}\r\n'+h+')\r\n');
      server.write(tag+' OK done\r\n');});return true;};
  return {socket,sent};
}
test('reads unread mail read-only: EXAMINE, BODY.PEEK, headers only, never a body or a flag change',async()=>{
  const f=fake([5,7,9],['From: A <a@x.com>\r\nSubject: One\r\nDate: Tue, 15 Dec 2026 09:00:00 +0000\r\n\r\n','From: B <b@x.com>\r\nSubject: Two\r\nDate: Tue, 15 Dec 2026 11:00:00 +0000\r\n\r\n']);
  const r=await imap.unread({address:'me@gmail.com',password:'app pass',limit:2,connect:()=>f.socket});
  assert.equal(r.count,3);assert.deepEqual(r.items.map(i=>i.subject),['Two','One']);
  const all=f.sent.join('\n');assert.match(all,/EXAMINE INBOX/);assert.match(all,/BODY\.PEEK\[HEADER\.FIELDS \(FROM SUBJECT DATE\)\]/);
  assert.ok(!/SELECT|STORE|\\Seen|APPEND|BODY\[\]|RFC822|SEND/i.test(all.replace(/BODY\.PEEK/,'')),'no write or body command: '+all);
  assert.match(imap.describe(r),/3 unread emails, newest 2:[\s\S]*• B: Two[\s\S]*marked nothing as read/);
});
test('a wrong password gives a plain message and an empty inbox says so',async()=>{
  const s=new PassThrough();s.setEncoding=()=>{};s.destroy=()=>{};setImmediate(()=>s.emit('data','* OK hi\r\n'));
  s.write=c=>{const tag=String(c).split(' ')[0];setImmediate(()=>s.emit('data',tag+' NO bad\r\n'));return true;};
  await assert.rejects(imap.unread({address:'me@gmail.com',password:'x',connect:()=>s}),/said no/);
  assert.match(imap.describe({count:0,items:[]}),/No unread email/);
});
test('email phrases route to the glance and never to the generic mail gap',()=>{
  const {parseIntent}=require('../src/core/intent.cjs'),{previewRoute}=require('../src/core/request-routing.cjs');
  assert.deepEqual(parseIntent('Connect my email me@gmail.com'),{type:'help',topic:'mail-connect',address:'me@gmail.com'});
  assert.equal(parseIntent('Connect my email').topic,'mail-connect');
  for(const t of ['Any unread email?','Check my email','What’s in my inbox','Do I have new mail'])assert.equal(parseIntent(t).topic,'mail-unread',t);
  assert.equal(parseIntent('Disconnect my email').topic,'mail-disconnect');
  assert.equal(parseIntent('Write an email to my boss').topic,undefined);
  assert.ok(['local','deterministic','control','workflow'].includes(previewRoute('Any unread email?',{messages:[],now:200000}).route));
});
test('the morning brief mentions unread email only when there is some, and says what it read',()=>{
  const {composeBrief}=require('../src/core/tolby-agent.cjs'),now=new Date(2026,11,16,7,30);
  const withMail=composeBrief({kind:'brief',now,mail:{count:4,items:[{from:'Ana'},{from:'Bo'},{from:'Ana'}]}});
  assert.match(withMail,/• Email: 4 unread emails, newest from Ana, Bo\./);assert.match(withMail,/the senders of your unread email/);
  assert.ok(!/Email:/.test(composeBrief({kind:'brief',now,mail:{count:0,items:[]}})));assert.ok(!/Email:/.test(composeBrief({kind:'brief',now})));
});
