'use strict';
// Owner tool for signed automatic updates. It never uploads, publishes or deletes anything.
//
//   node scripts/release-update.cjs keygen --out D:\Talby-keys
//     Creates talby-update-private.pem (keep it offline and backed up; never commit or share it)
//     and prints the public key to paste into src/release-config.json -> updates.publicKey.
//
//   node scripts/release-update.cjs sign --key D:\Talby-keys\talby-update-private.pem --installer release\Talby-Setup-<version>.exe
//     Writes latest.json next to the installer. Upload both files to the updates.feedUrl folder.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {signedPayload,hashFile,FILE_RE}=require('../src/core/updater.cjs');
const ROOT=path.resolve(__dirname,'..');
function arg(name){const i=process.argv.indexOf(name);return i>0?process.argv[i+1]:undefined;}
function inside(child,parent){const rel=path.relative(parent,child);return rel===''||(!rel.startsWith('..')&&!path.isAbsolute(rel));}
function keygen(outDir){
  if(!outDir)throw new Error('Give a folder outside the Talby source with --out.');
  const dir=path.resolve(outDir);
  if(inside(dir,ROOT))throw new Error('Keep the private key outside the Talby source folder, so it can never be zipped or committed.');
  const file=path.join(dir,'talby-update-private.pem');
  if(fs.existsSync(file))throw new Error(`${file} already exists. Talby will not replace a signing key.`);
  fs.mkdirSync(dir,{recursive:true});
  const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519');
  fs.writeFileSync(file,privateKey.export({type:'pkcs8',format:'pem'}),{mode:0o600,flag:'wx'});
  const raw=publicKey.export({type:'spki',format:'der'}).subarray(-32).toString('base64');
  return {file,publicKey:raw};
}
async function sign({key,installer,version}){
  if(!key||!installer)throw new Error('Use: sign --key <private.pem> --installer <Talby-Setup-x.exe>');
  const exe=path.resolve(installer),name=path.basename(exe);
  if(!FILE_RE.test(name))throw new Error(`The installer name ${name} is not allowed in an update.`);
  version||=require('../package.json').version;
  const {sha512,size}=await hashFile(exe);
  const manifest={schema:1,version,file:name,size,sha512,releaseDate:new Date().toISOString()};
  const privateKey=crypto.createPrivateKey(fs.readFileSync(path.resolve(key)));
  manifest.signature=crypto.sign(null,Buffer.from(signedPayload(manifest)),privateKey).toString('base64');
  const out=path.join(path.dirname(exe),'latest.json');
  fs.writeFileSync(out,JSON.stringify(manifest,null,2)+'\n');
  return {out,manifest};
}
async function main(){
  const cmd=process.argv[2];
  if(cmd==='keygen'){const r=keygen(arg('--out'));console.log(`Private key: ${r.file} (keep it offline; never share it)\nPublic key for src/release-config.json updates.publicKey:\n${r.publicKey}`);return;}
  if(cmd==='sign'){const r=await sign({key:arg('--key'),installer:arg('--installer'),version:arg('--version')});console.log(`Wrote ${r.out} for ${r.manifest.version}. Upload it and ${r.manifest.file} to the update folder.`);return;}
  console.log('Use: keygen --out <folder> | sign --key <private.pem> --installer <Talby-Setup-x.exe>');process.exitCode=1;
}
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={keygen,sign};
