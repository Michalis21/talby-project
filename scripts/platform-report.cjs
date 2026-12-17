'use strict';
const platform = require('../src/core/platform.cjs');
console.log(JSON.stringify({ node: process.version, arch: process.arch, ...platform.describe() }, null, 2));
