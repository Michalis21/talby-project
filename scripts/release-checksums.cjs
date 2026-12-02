'use strict';
// SHA-256 checksums for release downloads (PKG-007), in the format `sha256sum -c` and
// `Get-FileHash` users expect: "<64 hex>  <file name>" per line.
//   node scripts/release-checksums.cjs write <folder> [installer]  writes <folder>/SHA256SUMS.txt (installer: only Talby-Setup-*.exe)
//   node scripts/release-checksums.cjs verify <folder>            checks every line, exit 1 on any mismatch
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const NAME='SHA256SUMS.txt';
const LINE=/^([0-9a-f]{64}) [ *](.+)$/;
async function sha256(file){const h=crypto.createHash('sha256');for await(const c of fs.createReadStream(file))h.update(c);return h.digest('hex');}
function downloads(dir,pattern=/^Talby-.+\.(exe|zip|json)$/){
  return fs.readdirSync(dir).filter(n=>pattern.test(n)&&n!==NAME&&fs.statSync(path.join(dir,n)).isFile()).sort();
}
async function write(dir,pattern){
  const files=downloads(dir,pattern);
  if(!files.length)throw new Error(`No release files in ${dir}.`);
  const lines=[];for(const n of files)lines.push(`${await sha256(path.join(dir,n))}  ${n}`);
  fs.writeFileSync(path.join(dir,NAME),lines.join('\n')+'\n');
  return lines;
}
async function verify(dir){
  const text=fs.readFileSync(path.join(dir,NAME),'utf8'),results=[];
  for(const raw of text.split(/\r?\n/).filter(Boolean)){
    const m=raw.match(LINE);if(!m){results.push({file:raw,ok:false,reason:'unreadable line'});continue;}
    const name=m[2];
    if(path.basename(name)!==name){results.push({file:name,ok:false,reason:'not a plain file name'});continue;}
    const file=path.join(dir,name);
    if(!fs.existsSync(file)){results.push({file:name,ok:false,reason:'missing'});continue;}
    const ok=await sha256(file)===m[1];results.push({file:name,ok,...(ok?{}:{reason:'checksum differs'})});
  }
  if(!results.length)results.push({file:NAME,ok:false,reason:'empty'});
  return results;
}
async function main(){
  const [cmd,dir,only]=process.argv.slice(2);
  // Fixed file sets only: a pattern from the command line would be a regular expression from outside.
  if(cmd==='write'&&dir){const lines=await write(path.resolve(dir),only==='installer'?/^Talby-Setup-[0-9A-Za-z.-]+\.exe$/:undefined);console.log(lines.join('\n'));return;}
  if(cmd==='verify'&&dir){const r=await verify(path.resolve(dir));for(const x of r)console.log(`${x.ok?'OK  ':'FAIL'} ${x.file}${x.reason?' · '+x.reason:''}`);if(r.some(x=>!x.ok))process.exitCode=1;return;}
  console.error('Use: write <folder> [installer] | verify <folder>');process.exitCode=2;
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={write,verify,sha256,NAME};
