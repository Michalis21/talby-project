'use strict';
// Talks to the macOS helper (desktop/macos-host, Swift): one JSON request per line in, one JSON
// reply per line out. Mirrors the Windows desktop bridge's click/foreground/point calls so the
// rest of Talby can use either. Every call fails closed with a readable message.
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

class MacBridge {
  constructor({ helperPath, spawnProcess = spawn, timeout = 8000 } = {}) {
    this.helperPath = helperPath || path.join(__dirname, '..', '..', 'desktop', 'macos-host', 'TalbyMacHost');
    this.spawnProcess = spawnProcess;
    this.timeout = timeout;
    this.child = null;
    this.queue = Promise.resolve();
  }

  available() {
    return process.platform === 'darwin' && fs.existsSync(this.helperPath);
  }

  #start() {
    if (this.child && !this.child.killed) return this.child;
    const child = this.spawnProcess(this.helperPath, [], { stdio: ['pipe', 'pipe', 'ignore'] });
    child.buffer = '';
    child.waiters = [];
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      child.buffer += chunk;
      let index;
      while ((index = child.buffer.indexOf('\n')) >= 0) {
        const line = child.buffer.slice(0, index);
        child.buffer = child.buffer.slice(index + 1);
        child.waiters.shift()?.(line);
      }
    });
    const drop = () => { for (const w of child.waiters.splice(0)) w(null); if (this.child === child) this.child = null; };
    child.on('exit', drop);
    child.on('error', drop);
    this.child = child;
    return child;
  }

  call(request) {
    const run = () => new Promise((resolve, reject) => {
      let child;
      try { child = this.#start(); } catch { return reject(new Error('The Mac helper could not start.')); }
      const timer = setTimeout(() => {
        const i = child.waiters.indexOf(waiter);
        if (i >= 0) child.waiters.splice(i, 1);
        child.kill?.();
        reject(new Error('The Mac helper did not respond in time. The action was not retried.'));
      }, this.timeout);
      const waiter = line => {
        clearTimeout(timer);
        if (line === null) return reject(new Error('The Mac helper stopped.'));
        let value;
        try { value = JSON.parse(line); } catch { return reject(new Error('The Mac helper returned an invalid reply.')); }
        if (!value || value.ok !== true) return reject(new Error(String(value?.error || 'The Mac helper refused the action.').slice(0, 300)));
        resolve(value);
      };
      child.waiters.push(waiter);
      child.stdin.write(JSON.stringify(request) + '\n');
    });
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => {});
    return next;
  }

  version() { return this.call({ action: 'version' }); }
  foreground() { return this.call({ action: 'foreground' }).then(r => r.window); }
  clickFront(name, pick) { return this.call({ action: 'click-front', name, ...(pick ? { pick } : {}) }); }
  clickPoint(x, y) { return this.call({ action: 'click-point', x, y }); }
  type(text) { return this.call({ action: 'type', text }); }
  screenshot(file) { return this.call({ action: 'screenshot', path: file }); }
  ocr(file) { return this.call({ action: 'ocr', path: file }).then(r => r.words); }
  close() { this.child?.kill?.(); this.child = null; }
}

module.exports = { MacBridge };
