'use strict';
// Compiles the Swift helper for macOS (universal when the toolchain allows). Run on a Mac.
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
if (process.platform !== 'darwin') { console.log('The macOS helper is built on a Mac (swiftc). Skipping.'); process.exit(0); }
const src = path.join(__dirname, '..', 'desktop', 'macos-host', 'main.swift');
const out = path.join(__dirname, '..', 'desktop', 'macos-host', 'TalbyMacHost');
const r = spawnSync('swiftc', ['-O', '-o', out, src], { stdio: 'inherit' });
if (r.status !== 0) process.exit(r.status || 1);
fs.chmodSync(out, 0o755);
console.log('Built ' + out);
