'use strict';
// Go day, one step: fills the download manifest from the real installer, so no size,
// version or checksum is ever typed by hand. It only writes the file; it publishes nothing.
//   node scripts/release-manifest.cjs <Talby-Setup-x.exe> <https download URL> [--signed "Publisher"]
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const OUT=path.join(__dirname,'..','website','release','manifest.json');

function manifest(file,url,{publisher=null,date=new Date().toISOString().slice(0,10),current=JSON.parse(fs.readFileSync(OUT,'utf8'))}={}){
  const name=path.basename(file||''),version=/^Talby-Setup-(\d+\.\d+\.\d+[0-9A-Za-z.-]*?)\.exe$/.exec(name)?.[1];
  if(!version)throw new Error(`Give the installer file, named Talby-Setup-<version>.exe (got “${name}”).`);
  if(!/^https:\/\//.test(url||'')||!url.includes(version))throw new Error(`Give the https download address, with ${version} in it.`);
  const data=fs.readFileSync(file);
  if(data.length<1e6||data.toString('latin1',0,2)!=='MZ')throw new Error(`${name} isn’t a Windows installer.`);
  // What the page already says (notes, requirements) stays; the notes are stamped with this version.
  return {...current,status:'available',pending:null,notes:{...current.notes,label:'What’s in this version',version,date},
    release:{version,date,signed:!!publisher,...(publisher?{publisher}:{}),artifacts:[{kind:'installer',arch:'x64',file:name,url,bytes:data.length,sha256:crypto.createHash('sha256').update(data).digest('hex')}]}};
}

if(require.main===module){
  const args=process.argv.slice(2),flag=args.indexOf('--signed');
  const publisher=flag>=0?args.splice(flag,2)[1]:null;
  try{
    fs.writeFileSync(OUT,JSON.stringify(manifest(args[0],args[1],{publisher}),null,2)+'\n');
    console.log(`Wrote ${OUT}. Next: cd website, npm test, npm run check, then deploy when you say go.`);
  }catch(error){console.error(error.message);process.exitCode=1;}
}
module.exports={manifest};
