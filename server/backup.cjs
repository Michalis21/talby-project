'use strict';
const {DatabaseSync,backup}=require('node:sqlite');
const {lstat,mkdir,link,rm,chmod,rmdir,rename,copyFile}=require('node:fs/promises');
const path=require('node:path');
const {randomUUID}=require('node:crypto');

async function verifyDatabase(file){
  const info=await lstat(file);
  if(!info.isFile()||!info.size)throw new Error('Choose a nonempty regular database file.');
  const db=new DatabaseSync(file,{readOnly:true});
  try{
    const integrity=db.prepare('PRAGMA integrity_check').all();
    if(integrity.length!==1||integrity[0].integrity_check!=='ok'||db.prepare('PRAGMA foreign_key_check').get()){
      throw new Error('Database integrity verification failed.');
    }
    const tables=new Set(db.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all().map(row=>row.name));
    for(const name of ['users','sessions','requests','events','schema_migrations']){
      if(!tables.has(name))throw new Error('This file is not a Talby gateway database.');
    }
  }finally{db.close();}
}

async function backupDatabase(source,destination){
  if(typeof source!=='string'||typeof destination!=='string')throw new Error('Supply a source and a new backup file.');
  source=path.resolve(source);destination=path.resolve(destination);
  if(source===destination)throw new Error('Choose a separate backup file.');
  const sourceInfo=await lstat(source);
  if(!sourceInfo.isFile()||!sourceInfo.size)throw new Error('Choose a nonempty regular source database.');
  const directory=path.dirname(destination);
  const temporary=path.join(directory,'.talby-backup-'+randomUUID());
  await mkdir(temporary,{mode:0o700});
  const snapshot=path.join(temporary,'talby.sqlite');
  try{
    const db=new DatabaseSync(source,{readOnly:true});
    try{await backup(db,snapshot);}
    finally{db.close();}
    // Finalize a self-contained snapshot. Opening a WAL database in a new
    // directory must not depend on the source's sidecar files.
    const copy=new DatabaseSync(snapshot);
    try{copy.exec('PRAGMA journal_mode=DELETE;');}
    finally{copy.close();}
    await verifyDatabase(snapshot);
    if(process.platform!=='win32')await chmod(snapshot,0o600);
    await link(snapshot,destination);
  }finally{
    for(const suffix of ['','-wal','-shm','-journal'])await rm(snapshot+suffix,{force:true});
    await rmdir(temporary);
  }
}

// Restores a verified backup to the live path. The current database is never overwritten or
// deleted: it is renamed to <name>.before-restore-<time> first (with its -wal/-shm files), so a
// wrong restore can itself be undone. Stop the gateway before restoring.
async function restoreDatabase(backupFile,target,now=new Date()){
  if(typeof backupFile!=='string'||typeof target!=='string')throw new Error('Supply a backup file and the database path to restore to.');
  backupFile=path.resolve(backupFile);target=path.resolve(target);
  if(backupFile===target)throw new Error('Choose a backup file that is not the live database.');
  await verifyDatabase(backupFile);
  // Prepare and verify the copy first, so a failure leaves the live database exactly where it was.
  const temporary=path.join(path.dirname(target),'.talby-restore-'+randomUUID());
  await copyFile(backupFile,temporary,require('node:fs').constants.COPYFILE_EXCL);
  try{await verifyDatabase(temporary);if(process.platform!=='win32')await chmod(temporary,0o600);}
  catch(error){await rm(temporary,{force:true});throw error;}
  const stamp=now.toISOString().replace(/[:.]/g,'-');
  const kept=[];
  for(const suffix of ['','-wal','-shm']){
    const file=target+suffix;
    try{const info=await lstat(file);if(!info.isFile()){await rm(temporary,{force:true});throw new Error('The live database path is not a regular file.');}}
    catch(error){if(error.code==='ENOENT')continue;throw error;}
    const aside=`${target}.before-restore-${stamp}${suffix}`;await rename(file,aside);kept.push(aside);
  }
  await rename(temporary,target);
  return {restored:target,keptPrevious:kept};
}

async function main(){
  const [operation,source,destination,...rest]=process.argv.slice(2);
  if(rest.length||!source||['backup','restore'].includes(operation)&&!destination||operation==='verify'&&destination||!['backup','verify','restore'].includes(operation)){
    throw new Error('Usage: node backup.cjs backup SOURCE NEW_FILE | verify FILE | restore BACKUP LIVE_DB (gateway stopped)');
  }
  if(operation==='backup'){await backupDatabase(source,destination);console.log('Verified Talby database backup created.');}
  else if(operation==='restore'){const r=await restoreDatabase(source,destination);console.log(`Restored. The previous database was kept as: ${r.keptPrevious.map(f=>path.basename(f)).join(', ')||'(none)'}`);}
  else{await verifyDatabase(path.resolve(source));console.log('Talby database passed integrity and foreign-key checks.');}
}
if(require.main===module)main().catch(error=>{
  console.error(error.code==='EEXIST'?'The backup destination already exists. Choose a new filename.':error.message);
  process.exitCode=1;
});
module.exports={backupDatabase,verifyDatabase,restoreDatabase};
