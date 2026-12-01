'use strict';
// WEB-005: backups are only useful if a restore works. This drill backs up a live gateway database,
// changes it, restores the backup, and checks the restored data and that nothing was destroyed.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
const {Store}=require('../server/store.cjs');
const {backupDatabase,restoreDatabase,verifyDatabase}=require('../server/backup.cjs');
test('restore drill: backup, damage, restore, and the previous file is kept',async t=>{
  const dir=makeTempDir('restore');t.after(()=>removeTempDir(dir));
  const live=path.join(dir,'gateway.sqlite'),backup=path.join(dir,'backup-1.sqlite');
  let store=new Store(live);const before=store.identity('google:1','a@example.invalid');store.close();
  await backupDatabase(live,backup);await verifyDatabase(backup);
  store=new Store(live);store.identity('google:2','b@example.invalid');store.close();
  const r=await restoreDatabase(backup,live,new Date('2026-11-29T18:00:00Z'));
  assert.ok(r.keptPrevious.some(f=>f.endsWith('.before-restore-2026-11-29T18-00-00-000Z')));
  store=new Store(live);
  assert.equal(store.db.prepare('SELECT COUNT(*) n FROM users').get().n,1);
  assert.equal(store.db.prepare('SELECT subject FROM users').get().subject,'google:1');
  store.close();
  const kept=new Store(r.keptPrevious.find(f=>!/-(wal|shm)$/.test(f)));assert.equal(kept.db.prepare('SELECT COUNT(*) n FROM users').get().n,2,'the replaced database is intact');kept.close();
  assert.ok(before);
});
test('a file that is not a Talby database is refused and the live database is untouched',async t=>{
  const dir=makeTempDir('restore-bad');t.after(()=>removeTempDir(dir));
  const live=path.join(dir,'gateway.sqlite');new Store(live).close();
  const junk=path.join(dir,'junk.sqlite');fs.writeFileSync(junk,'not sqlite at all');
  const size=fs.statSync(live).size;
  await assert.rejects(restoreDatabase(junk,live));
  assert.equal(fs.statSync(live).size,size);
  assert.deepEqual(fs.readdirSync(dir).filter(n=>n.includes('before-restore')),[]);
  await assert.rejects(restoreDatabase(live,live),/not the live database/);
});
