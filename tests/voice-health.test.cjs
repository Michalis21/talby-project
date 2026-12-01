'use strict';
const test=require('node:test'),assert=require('node:assert/strict');const {VoiceHealth}=require('../src/core/voice-health.cjs');
test('diagnostics retain useful stage outcomes without retaining content or credentials',()=>{
  let now=10;const health=new VoiceHealth({now:()=>now++});
  for(const type of ['wake','capture-started','processing','transcript','review','error'])health.observe({type,text:'PRIVATE WORDS',message:'Bearer SECRET',id:'private-id',path:'C:\\private',language:'private',audio:Buffer.from('raw audio'),reason:'secret reason',audio_seconds:5});
  const report=health.snapshot(),wire=JSON.stringify(report);for(const privateValue of ['PRIVATE WORDS','SECRET','private-id','private','raw audio','secret reason'])assert.equal(wire.includes(privateValue),false);
  assert.equal(report.counts.transcript,1);assert.equal(report.recent.find(e=>e.type==='processing').audioSeconds,5);
});
test('diagnostic rings and numeric inputs are bounded; driver hints never claim verified effects',()=>{
  const health=new VoiceHealth({limit:4});for(let i=0;i<100;i++)health.observe({type:'empty',reason:'followup-timeout'});
  health.observe({type:'input',host_api:'wasapi',category:'speech',sample_rate:16000,effects_verified:true});health.observe({type:'inference',device:'cpu',quality:'enhanced'});
  const report=health.snapshot();assert.equal(report.recent.length,4);assert.equal(report.counts.empty,100);assert.equal(report.input.effectsVerified,false);assert.equal(report.engine.quality,'standard');
  health.observe({type:'arbitrary-private-event',text:'secret'});assert.equal(JSON.stringify(health.snapshot()).includes('secret'),false);
  report.recent[0].reason='mutation';assert.notEqual(health.snapshot().recent[0].reason,'mutation');
});
