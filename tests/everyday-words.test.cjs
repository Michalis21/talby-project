'use strict';
const test=require('node:test'),assert=require('node:assert');
const {interpretRequest:r}=require('../src/core/request-routing.cjs');
const DONE={'take me to the bottom':'keys','rename this file':'keys','tile my windows':'clarify','write an email to mum':'clarify','how much juice is left':null,'silence the computer':null,'turn my pc off':'power','find me a flight to london':null};
test('everyday wordings are done on the PC',()=>{for(const [said,type] of Object.entries(DONE)){const a=r(said);assert.ok(!['ai','blocked','start-app'].includes(a.type),said+' became '+a.type);if(type)assert.equal(a.type,type,said);}});
test('a password said after “remember” is never turned into a note',()=>{assert.notEqual(r('remember that my wifi password is zebra').type,'note');});
