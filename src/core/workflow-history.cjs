'use strict';

const {createHash} = require('node:crypto');
const {validateAction, describeActions} = require('./action-registry.cjs');

const retention = 30 * 86400000;
// These steps have literal inputs or ask for a new native selection. Tab/window
// numbers, previous selections, and media sessions cannot be rebound on resume.
const repeatableContext = new Set(['timer', 'timer-list', 'app', 'website', 'note', 'search', 'spotify-find', 'desktop-windows']);
const titles = new Map(describeActions().map(action => [action.type, action.title]));
const canResume = record => record?.status === 'checkpoint' &&
  record.completed.length < record.steps.length &&
  record.steps.slice(record.completed.length).every(step => repeatableContext.has(step.type));

class WorkflowHistory {
  constructor(vault, now = Date.now) {
    this.vault = vault;
    this.now = now;
    this.writes = new Map();
  }

  key(scope) {
    if (typeof scope !== 'string' || !scope || scope.length > 512) throw new Error('Open a verified Talby profile first.');
    return createHash('sha256').update('talby-workflows-v1\0' + scope).digest('hex');
  }

  async read(key) {
    const saved = await this.vault.load(key);
    if (saved === null) return [];
    if (saved.version !== 1 || !Array.isArray(saved.records)) throw new Error('Talby could not read workflow history.');
    return saved.records.filter(record => record.updatedAt > this.now() - retention);
  }

  async edit(scope, mutate) {
    const key = this.key(scope);
    const pending = this.writes.get(key);
    const work = (pending || Promise.resolve()).catch(() => {}).then(async () => {
      const records = await this.read(key);
      mutate(records);
      await this.vault.save(key, {version: 1, records: records.slice(0, 12)});
    });
    this.writes.set(key, work);
    try { await work; }
    finally { if (this.writes.get(key) === work) this.writes.delete(key); }
  }

  begin(scope, conversation, {id, request, steps}) {
    return this.edit(scope, records => {
      const normalized = steps.map(validateAction);
      records.unshift({id, conversation, request: request.slice(0, 8000), steps: normalized,
        completed: [], status: 'checkpoint', active: null, updatedAt: this.now()});
    });
  }

  change(scope, conversation, id, mutate) {
    return this.edit(scope, records => {
      const record = records.find(item => item.id === id && item.conversation === conversation);
      if (!record) throw new Error('This workflow checkpoint is unavailable.');
      mutate(record);
      record.updatedAt = this.now();
    });
  }

  startStep(scope, conversation, id, index) {
    return this.change(scope, conversation, id, record => {
      if (record.status !== 'checkpoint' || index !== record.completed.length || index >= record.steps.length) {
        throw new Error('This workflow already advanced. Reopen its history before continuing.');
      }
      record.status = 'unconfirmed';
      record.active = index + 1;
    });
  }

  finishStep(scope, conversation, id, index, result) {
    return this.change(scope, conversation, id, record => {
      if (record.status !== 'unconfirmed' || record.active !== index + 1) throw new Error('Could not confirm this workflow checkpoint.');
      const message = result.message.length > 900 ? result.message.slice(0, 897) + '…' : result.message;
      record.completed.push({step: index + 1, result: {message, kind: result.kind,...(result.evidence?{evidence:result.evidence}:{})}});
      record.active = null;
      record.status = record.completed.length === record.steps.length ? 'completed' : 'checkpoint';
    });
  }

  releaseStep(scope,conversation,id,index){
    return this.change(scope,conversation,id,record=>{
      if(record.status!=='unconfirmed'||record.active!==index+1)throw new Error('The unstarted workflow step changed.');
      record.active=null;
      record.status='checkpoint';
    });
  }

  async latest(scope, conversation) {
    return (await this.read(this.key(scope))).find(item => item.conversation === conversation) ?? null;
  }

  async resume(scope, conversation) {
    const record = await this.latest(scope, conversation);
    if (!record) throw new Error('There is no saved workflow in this conversation.');
    if (record.status === 'unconfirmed') throw new Error('Check the last attempted action first. Talby cannot confirm whether it ran.');
    if (record.status === 'completed') throw new Error('The last workflow is already complete.');
    if (!canResume(record)) throw new Error('This workflow uses a selection or connection that can change. Run the remaining steps with fresh targets.');
    return record;
  }

  async view(scope, conversation) {
    const records = (await this.read(this.key(scope))).filter(item => item.conversation === conversation);
    return records.map((item, index) => ({
      id: item.id, updatedAt: item.updatedAt, status: item.status, active: item.active,
      completed: item.completed.length, total: item.steps.length,
      steps: item.steps.map(step => titles.get(step.type) || step.type),
      canResume: index === 0 && canResume(item)
    }));
  }

  forget(scope, conversation) {
    return this.edit(scope, records => {
      for (let index = records.length - 1; index >= 0; index--) {
        if (records[index].conversation === conversation) records.splice(index, 1);
      }
    });
  }
}

module.exports = {WorkflowHistory, canResume};
