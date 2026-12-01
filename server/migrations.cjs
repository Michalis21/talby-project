'use strict';
// Additive migrations preserve existing accounts, request reservations and billing events.
const MIGRATIONS=[{version:1,sql:`
  CREATE TABLE provider_attempts(
    user_id TEXT NOT NULL,request_id TEXT NOT NULL,attempt INTEGER NOT NULL CHECK(attempt BETWEEN 1 AND 3),
    route TEXT NOT NULL,model TEXT NOT NULL,provider TEXT NOT NULL,plan TEXT NOT NULL,
    category TEXT NOT NULL,policy_version TEXT NOT NULL,state TEXT NOT NULL,
    estimated_micro INTEGER NOT NULL CHECK(estimated_micro>=0),actual_micro INTEGER CHECK(actual_micro>=0),
    held_micro INTEGER NOT NULL CHECK(held_micro>=0),input_tokens INTEGER,output_tokens INTEGER,
    cached_tokens INTEGER,cache_write_tokens INTEGER,reasoning_tokens INTEGER,
    started INTEGER NOT NULL,ended INTEGER,error_kind TEXT,usage_json TEXT,
    PRIMARY KEY(user_id,request_id,attempt),
    FOREIGN KEY(user_id,request_id) REFERENCES requests(user_id,id) ON DELETE CASCADE
  );
  CREATE INDEX attempts_time_route ON provider_attempts(started,route);
  CREATE INDEX attempts_category_plan ON provider_attempts(category,plan,started);
  CREATE TABLE routing_policies(version TEXT PRIMARY KEY,definition TEXT NOT NULL,created INTEGER NOT NULL);
  CREATE TABLE routing_audit(id INTEGER PRIMARY KEY,version TEXT NOT NULL REFERENCES routing_policies(version),created INTEGER NOT NULL);
  CREATE TABLE cost_reconciliations(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,request_id TEXT NOT NULL,attempt INTEGER NOT NULL,actual_micro INTEGER NOT NULL CHECK(actual_micro>=0),created INTEGER NOT NULL,FOREIGN KEY(user_id,request_id,attempt) REFERENCES provider_attempts(user_id,request_id,attempt) ON DELETE CASCADE);
`},{version:2,sql:`
  ALTER TABLE provider_attempts ADD COLUMN price_json TEXT NOT NULL DEFAULT '{}';
  CREATE TABLE model_catalog(provider TEXT NOT NULL,model TEXT NOT NULL,revision TEXT NOT NULL,definition TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(provider,model,revision));
`},{version:3,sql:`
  CREATE INDEX requests_user_day_state ON requests(user_id,day,state);
  CREATE INDEX requests_created ON requests(created);
  CREATE INDEX sessions_expires ON sessions(expires);
  CREATE INDEX flows_expires ON flows(expires);
  CREATE INDEX events_received ON events(received);
  CREATE INDEX rate_limits_until ON rate_limits(until_at);
`}];
function migrate(db,now=Date.now()){
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY,applied INTEGER NOT NULL)');
  for(const migration of MIGRATIONS){db.exec('BEGIN IMMEDIATE');try{
    if(!db.prepare('SELECT 1 FROM schema_migrations WHERE version=?').get(migration.version)){
      db.exec(migration.sql);db.prepare('INSERT INTO schema_migrations VALUES(?,?)').run(migration.version,now);
    }db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}}
}
module.exports={migrate,MIGRATIONS};
